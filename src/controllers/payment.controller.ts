import { randomBytes } from 'node:crypto';
import { Request, Response } from 'express';
import { Repository } from 'typeorm';
import { AppDataSource } from '../config/database.js';
import { ENV } from '../config/env.js';
import { AuthRequest } from '../middlewares/auth.middleware.js';
import { ApplicationStatus, WorkVisaApplication } from '../models/application.entity.js';
import { GlobalSettings } from '../models/global-settings.entity.js';
import { Payment, PaymentProvider, PaymentStatus } from '../models/payment.entity.js';
import { User } from '../models/user.entity.js';
import { buildAzulPaymentPage, isAzulConfigured, verifyAzulPaymentPageResponse } from '../services/azul-payment.js';
import { sendPaymentReportEmail } from '../services/payment-report-email.js';

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error
    && error.code === 'ER_DUP_ENTRY';
}

async function newAzulOrderNumber(payments: Repository<Payment>): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const orderNumber = randomBytes(8).toString('hex').slice(0, 15).toUpperCase();
    if (!await payments.findOneBy({ provider: 'azul', providerReference: orderNumber })) return orderNumber;
  }
  throw new Error('Could not allocate a unique AZUL order number');
}

async function markPaid(
  paymentId: string,
  provider: 'azul' | 'mock',
  allowLatePayment = false,
  providerTransactionId: string | null = null
): Promise<boolean> {
  return AppDataSource.transaction(async manager => {
    const paymentRepository = manager.getRepository(Payment);
    const snapshot = await paymentRepository.findOneBy({ id: paymentId, provider });
    if (!snapshot) return false;
    const applicationRepository = manager.getRepository(WorkVisaApplication);
    const application = await applicationRepository.findOne({
      where: { id: snapshot.applicationId, userId: snapshot.userId },
      lock: { mode: 'pessimistic_write' }
    });
    if (!application) return false;

    const payment = await paymentRepository.findOne({
      where: { id: paymentId, provider },
      lock: { mode: 'pessimistic_write' }
    });
    if (!payment || payment.applicationId !== application.id || payment.userId !== application.userId) return false;
    if (payment.status === PaymentStatus.PAID || payment.status === PaymentStatus.REFUNDED) return true;
    if (
      payment.status !== PaymentStatus.PENDING
      && !(provider === 'azul' && allowLatePayment && payment.status === PaymentStatus.FAILED)
    ) return false;
    if (![ApplicationStatus.PENDING_PAYMENT, ApplicationStatus.CANCELLED].includes(application.status)) {
      return false;
    }
    if (!allowLatePayment && application.paymentExpiresAt && application.paymentExpiresAt <= new Date()) {
      return false;
    }

    payment.status = PaymentStatus.PAID;
    payment.paidAt = new Date();
    payment.providerTransactionId = providerTransactionId;
    await paymentRepository.save(payment);
    application.status = ApplicationStatus.PENDING;
    await applicationRepository.save(application);
    return true;
  });
}

async function markFailed(paymentId: string, provider: 'azul' | 'mock'): Promise<void> {
  await AppDataSource.getRepository(Payment).update(
    { id: paymentId, provider, status: PaymentStatus.PENDING },
    { status: PaymentStatus.FAILED }
  );
}

function callbackParams(req: Request): Record<string, string | undefined> {
  const source = (req.method === 'GET' ? req.query : req.body) as Record<string, unknown>;
  const params: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(source || {})) {
    if (typeof value === 'string') params[key] = value;
  }
  return params;
}

function paymentReturnUrl(outcome: 'success' | 'cancelled', applicationId: string): string {
  return `${ENV.frontendUrl}/payment/${outcome}?application=${encodeURIComponent(applicationId)}`;
}

export class PaymentController {
  async price(_req: Request, res: Response) {
    const settings = await AppDataSource.getRepository(GlobalSettings).findOneBy({ id: 'global' });
    if (!settings) return res.status(503).json({ error: 'Global payment settings have not been initialized' });
    return res.json({
      applicationPriceCents: settings.applicationPriceCents,
      currency: settings.currency
    });
  }

  async checkout(req: AuthRequest, res: Response) {
    try {
      const provider = ENV.paymentMode;
      if (provider === 'azul' && !isAzulConfigured()) {
        return res.status(503).json({ error: 'AZUL payments are not configured yet' });
      }

      const paymentResult = await AppDataSource.transaction(async manager => {
        const settings = await manager.getRepository(GlobalSettings).findOne({
          where: { id: 'global' },
          lock: { mode: 'pessimistic_write' }
        });
        if (!settings) return { kind: 'settings-missing' as const };
        if (!Number.isSafeInteger(settings.applicationPriceCents) || settings.applicationPriceCents <= 0) {
          return { kind: 'invalid-price' as const };
        }
        if (provider === 'azul' && settings.currency.toLowerCase() !== ENV.azulApplicationCurrency) {
          return { kind: 'currency-mismatch' as const };
        }
        const applications = manager.getRepository(WorkVisaApplication);
        const application = await applications.findOne({
          where: { id: String(req.params.applicationId), userId: req.auth!.sub },
          lock: { mode: 'pessimistic_write' }
        });
        if (!application) return { kind: 'not-found' as const };
        if (application.status !== ApplicationStatus.PENDING_PAYMENT) {
          return { kind: 'not-payable' as const };
        }
        if (application.paymentExpiresAt && application.paymentExpiresAt <= new Date()) {
          return { kind: 'expired' as const };
        }

        const payments = manager.getRepository(Payment);
        const existing = await payments.findOne({
          where: {
            applicationId: application.id,
            userId: req.auth!.sub,
            provider,
            status: PaymentStatus.PENDING
          },
          order: { createdAt: 'DESC' }
        });
        const payment = existing || await payments.save(payments.create({
          applicationId: application.id,
          userId: req.auth!.sub,
          provider,
          environment: provider === 'mock' ? 'mock' : ENV.azulEnvironment,
          status: PaymentStatus.PENDING,
          providerReference: null,
          providerTransactionId: null,
          amount: settings.applicationPriceCents,
          refundedAmount: 0,
          currency: settings.currency,
          reportEmailStatus: 'pending',
          reportEmailSentAt: null,
          paidAt: null
        }));

        if (provider === 'azul' && !payment.providerReference) {
          payment.providerReference = await newAzulOrderNumber(payments);
          await payments.save(payment);
        }
        if (provider === 'mock' && !payment.providerReference) {
          payment.providerReference = `mock_${payment.id}`;
          await payments.save(payment);
        }
        return { kind: 'ready' as const, application, payment };
      });

      if (paymentResult.kind === 'settings-missing') {
        return res.status(503).json({ error: 'Global payment settings have not been initialized' });
      }
      if (paymentResult.kind === 'invalid-price') {
        return res.status(500).json({ error: 'The configured payment price is invalid' });
      }
      if (paymentResult.kind === 'currency-mismatch') {
        return res.status(503).json({ error: 'The configured application currency does not match the AZUL merchant currency' });
      }
      if (paymentResult.kind === 'not-found') return res.status(404).json({ error: 'Application not found' });
      if (paymentResult.kind === 'not-payable') {
        return res.status(409).json({ error: 'Submit the application before starting payment' });
      }
      if (paymentResult.kind === 'expired') {
        return res.status(409).json({ error: 'The payment deadline has passed for this application' });
      }
      const { application, payment } = paymentResult;

      if (provider === 'mock') {
        const url = `${ENV.frontendUrl}/payment/mock?application=${encodeURIComponent(application.id)}&payment=${encodeURIComponent(payment.id)}`;
        return res.json({ url, amount: payment.amount, currency: payment.currency, provider });
      }

      const page = buildAzulPaymentPage(payment);
      return res.json({
        url: page.url,
        fields: page.fields,
        amount: payment.amount,
        currency: payment.currency,
        provider
      });
    } catch (error) {
      console.error('[PAYMENT CHECKOUT]', error);
      const message = error instanceof Error ? error.message : 'Payment checkout failed';
      const unavailable = message.includes('configuration') || message.includes('currency');
      return res.status(unavailable ? 503 : 500).json({
        error: unavailable
          ? 'AZUL payments are not configured for the current application currency'
          : 'Could not start the payment. Please try again.'
      });
    }
  }

  async azulReturn(req: Request, res: Response) {
    try {
      const params = callbackParams(req);
      const orderNumber = params.OrderNumber;
      const amount = params.Amount;
      if (!orderNumber || !amount) return res.status(400).send('Invalid AZUL payment response');

      const payment = await AppDataSource.getRepository(Payment).findOne({
        where: { provider: 'azul', providerReference: orderNumber }
      });
      if (!payment) return res.status(404).send('Payment not found');
      if (!verifyAzulPaymentPageResponse(params)) {
        return res.status(400).send('Invalid AZUL payment signature');
      }
      if (amount !== String(payment.amount)) {
        return res.status(400).send('AZUL payment amount does not match');
      }
      if (params.ResponseCode !== 'ISO8583') {
        return res.status(502).send('AZUL could not confirm the payment result');
      }

      if (params.IsoCode === '00') {
        const confirmed = await markPaid(payment.id, 'azul', true, params.RRN || null);
        if (!confirmed) return res.status(409).send('This application can no longer be paid');
        try {
          await sendPaymentReportEmail(payment.id);
        } catch (error) {
          console.error('[PAYMENT REPORT EMAIL DELIVERY]', error instanceof Error ? error.message : error);
        }
        return res.redirect(paymentReturnUrl('success', payment.applicationId));
      }

      await markFailed(payment.id, 'azul');
      return res.redirect(paymentReturnUrl('cancelled', payment.applicationId));
    } catch (error) {
      console.error('[AZUL PAYMENT RETURN]', error);
      return res.status(500).send('Could not process the AZUL payment response');
    }
  }

  async azulCancelReturn(req: Request, res: Response) {
    const payment = await AppDataSource.getRepository(Payment).findOne({
      where: {
        id: String(req.params.paymentId),
        provider: 'azul'
      },
      select: { id: true, applicationId: true }
    });
    if (!payment) return res.status(404).send('Payment not found');
    return res.redirect(paymentReturnUrl('cancelled', payment.applicationId));
  }

  async mockConfirm(req: AuthRequest, res: Response) {
    if (ENV.paymentMode !== 'mock' || ENV.nodeEnv === 'production') {
      return res.status(404).json({ error: 'Not found' });
    }
    const payment = await AppDataSource.getRepository(Payment).findOne({
      where: {
        id: String(req.params.paymentId),
        applicationId: String(req.params.applicationId),
        userId: req.auth!.sub,
        provider: 'mock'
      }
    });
    if (!payment) return res.status(404).json({ error: 'Payment not found' });
    if (payment.status !== PaymentStatus.PENDING) {
      return res.status(409).json({ error: 'This payment is no longer pending' });
    }
    const confirmed = await markPaid(payment.id, 'mock');
    if (!confirmed) return res.status(409).json({ error: 'The application can no longer be paid' });
    try {
      await sendPaymentReportEmail(payment.id);
    } catch (error) {
      console.error('[PAYMENT REPORT EMAIL DELIVERY]', error instanceof Error ? error.message : error);
    }
    return res.json({ received: true, paymentStatus: PaymentStatus.PAID });
  }

  async mockFail(req: AuthRequest, res: Response) {
    if (ENV.paymentMode !== 'mock' || ENV.nodeEnv === 'production') {
      return res.status(404).json({ error: 'Not found' });
    }
    const payment = await AppDataSource.getRepository(Payment).findOne({
      where: {
        id: String(req.params.paymentId),
        applicationId: String(req.params.applicationId),
        userId: req.auth!.sub,
        provider: 'mock'
      }
    });
    if (!payment) return res.status(404).json({ error: 'Payment not found' });
    if (payment.status !== PaymentStatus.PENDING) {
      return res.status(409).json({ error: 'This payment is no longer pending' });
    }
    await markFailed(payment.id, 'mock');
    return res.json({ received: true, paymentStatus: PaymentStatus.FAILED });
  }

  async status(req: AuthRequest, res: Response) {
    const application = await AppDataSource.getRepository(WorkVisaApplication).findOne({
      where: { id: String(req.params.applicationId), userId: req.auth!.sub }
    });
    if (!application) return res.status(404).json({ error: 'Application not found' });
    const paymentRepository = AppDataSource.getRepository(Payment);
    const currentApplication = await AppDataSource.getRepository(WorkVisaApplication).findOne({
      where: { id: application.id, userId: req.auth!.sub }
    });
    let currentPayment = await paymentRepository.findOne({
      where: { applicationId: application.id, userId: req.auth!.sub },
      order: { createdAt: 'DESC' }
    });
    if (currentPayment?.status === PaymentStatus.PAID) {
      await sendPaymentReportEmail(currentPayment.id);
      currentPayment = await paymentRepository.findOne({
        where: { applicationId: application.id, userId: req.auth!.sub },
        order: { createdAt: 'DESC' }
      });
    }
    const settings = currentPayment ? null : await AppDataSource.getRepository(GlobalSettings).findOneBy({ id: 'global' });
    if (!currentPayment && !settings) {
      return res.status(503).json({ error: 'Global payment settings have not been initialized' });
    }
    const reportEmail = currentPayment?.reportEmailStatus === 'sent'
      ? (await AppDataSource.getRepository(User).findOne({
        where: { id: req.auth!.sub },
        select: { email: true }
      }))?.email ?? null
      : null;
    const environment = currentPayment?.environment
      ?? (ENV.paymentMode === 'azul' ? ENV.azulEnvironment : 'mock');
    const provider: PaymentProvider = currentPayment?.provider ?? ENV.paymentMode;

    return res.json({
      applicationNumber: currentApplication!.applicationNumber,
      applicationStatus: currentApplication!.status,
      paymentStatus: currentPayment?.status || PaymentStatus.PENDING,
      environment,
      amount: currentPayment?.amount ?? settings!.applicationPriceCents,
      currency: currentPayment?.currency ?? settings!.currency,
      provider,
      reportEmailStatus: currentPayment?.reportEmailStatus ?? 'not_required',
      reportEmail,
      paidAt: currentPayment?.paidAt ?? null
    });
  }
}
