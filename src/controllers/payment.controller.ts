import { Request, Response } from 'express';
import Stripe from 'stripe';
import { AppDataSource } from '../config/database.js';
import { ENV } from '../config/env.js';
import { AuthRequest } from '../middlewares/auth.middleware.js';
import { ApplicationStatus, WorkVisaApplication } from '../models/application.entity.js';
import { PaymentWebhookEvent } from '../models/payment-webhook-event.entity.js';
import { GlobalSettings } from '../models/global-settings.entity.js';
import { Payment, PaymentStatus } from '../models/payment.entity.js';
import { stripeClient, validateStripeSession } from '../services/stripe-payment.js';
import { sendPaymentReportEmail } from '../services/payment-report-email.js';
import { notifyPaymentRefunded } from '../services/notification-email.service.js';
import { User } from '../models/user.entity.js';

function paymentIntentId(session: Stripe.Checkout.Session): string | null {
  return typeof session.payment_intent === 'string'
    ? session.payment_intent
    : session.payment_intent?.id || null;
}

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error
    && error.code === 'ER_DUP_ENTRY';
}

async function markPaid(
  paymentId: string,
  provider: 'stripe' | 'mock',
  intentId: string | null = null,
  allowLatePayment = false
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
    if (payment.status !== PaymentStatus.PENDING) return false;
    if (![ApplicationStatus.PENDING_PAYMENT, ApplicationStatus.CANCELLED].includes(application.status)) {
      return false;
    }
    if (!allowLatePayment && application.paymentExpiresAt && application.paymentExpiresAt <= new Date()) {
      return false;
    }

    payment.status = PaymentStatus.PAID;
    payment.paidAt = new Date();
    payment.stripePaymentIntentId = intentId;
    await paymentRepository.save(payment);
    application.status = ApplicationStatus.PENDING;
    await applicationRepository.save(application);
    return true;
  });
}

async function markFailed(paymentId: string, provider: 'stripe' | 'mock'): Promise<void> {
  await AppDataSource.getRepository(Payment).update(
    { id: paymentId, provider, status: PaymentStatus.PENDING },
    { status: PaymentStatus.FAILED }
  );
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
      const environment = 'live' as const;
      if (provider === 'stripe' && !ENV.stripeSecretKey) {
        return res.status(503).json({ error: 'Payments are not currently available' });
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
          environment,
          status: PaymentStatus.PENDING,
          stripeSessionId: null,
          stripePaymentIntentId: null,
          providerReference: null,
          amount: settings.applicationPriceCents,
          refundedAmount: 0,
          currency: settings.currency,
          reportEmailStatus: 'pending',
          reportEmailSentAt: null,
          paidAt: null
        }));
        return { kind: 'ready' as const, application, payment };
      });

      if (paymentResult.kind === 'settings-missing') {
        return res.status(503).json({ error: 'Global payment settings have not been initialized' });
      }
      if (paymentResult.kind === 'invalid-price') {
        return res.status(500).json({ error: 'The configured payment price is invalid' });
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
        if (!payment.providerReference) {
          payment.providerReference = `mock_${payment.id}`;
          await AppDataSource.getRepository(Payment).save(payment);
        }
        return res.json({ url, amount: payment.amount, currency: payment.currency, provider: 'stripe' });
      }

      const stripe = stripeClient();
      if (payment.stripeSessionId) {
        const currentSession = await stripe.checkout.sessions.retrieve(payment.stripeSessionId);
        await validateStripeSession(currentSession, payment);
        if (currentSession.status === 'open' && currentSession.url) {
          return res.json({ url: currentSession.url, amount: payment.amount, currency: payment.currency, provider: 'stripe' });
        }
        if (currentSession.payment_status === 'paid') {
          await markPaid(payment.id, 'stripe', paymentIntentId(currentSession), true);
          return res.json({
            url: `${ENV.frontendUrl}/payment/success?application=${encodeURIComponent(application.id)}&session_id=${encodeURIComponent(currentSession.id)}`,
            amount: payment.amount,
            currency: payment.currency,
            provider: 'stripe'
          });
        }
        await markFailed(payment.id, 'stripe');
        return res.status(409).json({ error: 'The previous checkout session expired. Start checkout again.' });
      }

      const session = await stripe.checkout.sessions.create({
        mode: 'payment',
        success_url: `${ENV.frontendUrl}/payment/success?application=${encodeURIComponent(application.id)}&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${ENV.frontendUrl}/payment/cancelled?application=${encodeURIComponent(application.id)}`,
        line_items: [{
          quantity: 1,
          price_data: {
            currency: payment.currency,
            unit_amount: payment.amount,
            product_data: {
              name: `Work visa application ${application.applicationNumber}`,
              description: `${application.destination || 'Work visa'} · ${application.program || 'Visa assessment'}`
            }
          }
        }],
        metadata: {
          paymentId: payment.id,
          applicationId: application.id,
          userId: req.auth!.sub
        },
        payment_intent_data: {
          metadata: {
            paymentId: payment.id,
            applicationId: application.id,
            userId: req.auth!.sub
          }
        }
      }, { idempotencyKey: `checkout_${payment.id}` });
      if (!session.url) throw new Error('Stripe did not return a checkout URL');
      const persisted = await AppDataSource.transaction(async manager => {
        const currentApplication = await manager.getRepository(WorkVisaApplication).findOne({
          where: { id: application.id, userId: req.auth!.sub },
          lock: { mode: 'pessimistic_write' }
        });
        if (!currentApplication || currentApplication.status !== ApplicationStatus.PENDING_PAYMENT) return false;
        const currentPayment = await manager.getRepository(Payment).findOne({
          where: {
            id: payment.id,
            applicationId: application.id,
            userId: req.auth!.sub,
            status: PaymentStatus.PENDING
          },
          lock: { mode: 'pessimistic_write' }
        });
        if (!currentPayment) return false;
        currentPayment.stripeSessionId = session.id;
        currentPayment.providerReference = session.id;
        await manager.getRepository(Payment).save(currentPayment);
        return true;
      });
      if (!persisted) {
        try {
          const orphanedSession = await stripe.checkout.sessions.retrieve(session.id);
          validateStripeSession(orphanedSession, payment);
          if (orphanedSession.status === 'open') await stripe.checkout.sessions.expire(session.id);
        } catch (error) {
          console.error('[PAYMENT CHECKOUT CLEANUP]', error);
          return res.status(502).json({ error: 'The application is no longer payable and the payment session could not be closed' });
        }
        return res.status(409).json({ error: 'This application is no longer payable' });
      }
      return res.json({ url: session.url, amount: payment.amount, currency: payment.currency, provider: 'stripe' });
    } catch (error) {
      console.error('[PAYMENT CHECKOUT]', error);
      const message = error instanceof Error ? error.message : 'Payment checkout failed';
      const unavailable = message.includes('not configured');
      return res.status(unavailable ? 503 : 500).json({
        error: unavailable ? 'Payments are not currently available' : 'Could not start the payment. Please try again.'
      });
    }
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

  async webhook(req: Request, res: Response) {
    if (ENV.paymentMode !== 'stripe') return res.status(404).send('Stripe webhooks are disabled');
    if (!ENV.stripeWebhookSecret) return res.status(503).send('Webhook secret is not configured');
    const signature = req.headers['stripe-signature'];
    if (typeof signature !== 'string' || !Buffer.isBuffer(req.body)) {
      return res.status(400).send('Invalid Stripe webhook request');
    }

    let event: Stripe.Event;
    try {
      const stripe = new Stripe(ENV.stripeSecretKey || 'sk_test_webhook_signature_verification');
      event = stripe.webhooks.constructEvent(req.body, signature, ENV.stripeWebhookSecret);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Invalid signature';
      return res.status(400).send(`Webhook Error: ${message}`);
    }

    try {
      let paidPaymentId: string | null = null;
      let refundedNotification: {
        userId: string;
        applicationNumber: string;
        refundedAmount: number;
        currency: string;
      } | null = null;
      const result = await AppDataSource.transaction(async manager => {
        const events = manager.getRepository(PaymentWebhookEvent);
        const storedEvent = await events.findOne({ where: { eventId: event.id } });
        if (storedEvent?.processedAt) return 'duplicate' as const;
        if (!storedEvent) {
          await events.insert(events.create({
            eventId: event.id,
            eventType: event.type,
            processedAt: null
          }));
        }

        if (
          event.type === 'checkout.session.completed'
          || event.type === 'checkout.session.async_payment_succeeded'
          || event.type === 'checkout.session.async_payment_failed'
          || event.type === 'checkout.session.expired'
        ) {
          const session = event.data.object as Stripe.Checkout.Session;
          const payments = manager.getRepository(Payment);
          const paymentSnapshot = await payments.findOneBy({ stripeSessionId: session.id, provider: 'stripe' });
          if (!paymentSnapshot) {
            if (event.type !== 'checkout.session.expired') {
              throw new Error(`No payment found for Stripe session ${session.id}`);
            }
          } else {
            const applicationRepository = manager.getRepository(WorkVisaApplication);
            const application = await applicationRepository.findOne({
              where: { id: paymentSnapshot.applicationId, userId: paymentSnapshot.userId },
              lock: { mode: 'pessimistic_write' }
            });
            if (!application) throw new Error(`No application found for Stripe payment ${paymentSnapshot.id}`);
            const payment = await payments.findOne({
              where: { id: paymentSnapshot.id, provider: 'stripe' },
              lock: { mode: 'pessimistic_write' }
            });
            if (!payment) {
              if (event.type !== 'checkout.session.expired') {
                throw new Error(`No payment found for Stripe session ${session.id}`);
              }
            } else {
              await validateStripeSession(session, payment);

          if (
            (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded')
            && session.payment_status === 'paid'
          ) {
            if (payment.status === PaymentStatus.PENDING || payment.status === PaymentStatus.FAILED) {
              payment.status = PaymentStatus.PAID;
              payment.paidAt = new Date();
              payment.stripePaymentIntentId = paymentIntentId(session);
              await payments.save(payment);
              if (
                application.status === ApplicationStatus.PENDING_PAYMENT
                || application.status === ApplicationStatus.CANCELLED
              ) {
                application.status = ApplicationStatus.PENDING;
                await applicationRepository.save(application);
              }
            }
          } else if (
            event.type === 'checkout.session.async_payment_failed'
            || event.type === 'checkout.session.expired'
          ) {
            if (payment.status === PaymentStatus.PENDING) {
              payment.status = PaymentStatus.FAILED;
              await payments.save(payment);
            }
          }
              if (payment.status === PaymentStatus.PAID) {
                paidPaymentId = payment.id;
              }
            }
          }
        } else if (event.type === 'charge.refunded') {
          const charge = event.data.object as Stripe.Charge;
          const intentId = typeof charge.payment_intent === 'string'
            ? charge.payment_intent
            : charge.payment_intent?.id;
          if (intentId) {
            const payment = await manager.getRepository(Payment).findOne({
              where: { stripePaymentIntentId: intentId, provider: 'stripe' },
              lock: { mode: 'pessimistic_write' }
            });
              let resolvedPayment = payment;
              if (!resolvedPayment && ENV.stripeSecretKey) {
                const intent = await stripeClient().paymentIntents.retrieve(intentId);
                const paymentId = intent.metadata.paymentId;
                if (paymentId) {
                  resolvedPayment = await manager.getRepository(Payment).findOne({
                    where: { id: paymentId, provider: 'stripe' },
                    lock: { mode: 'pessimistic_write' }
                  });
                }
              }
              if (resolvedPayment) {
                if (charge.currency.toLowerCase() !== resolvedPayment.currency.toLowerCase() || charge.amount !== resolvedPayment.amount) {
                  throw new Error(`Refund does not match Stripe payment ${resolvedPayment.id}`);
              }
                resolvedPayment.stripePaymentIntentId = intentId;
                resolvedPayment.refundedAmount = Math.min(charge.amount_refunded, resolvedPayment.amount);
                if (resolvedPayment.refundedAmount === resolvedPayment.amount) resolvedPayment.status = PaymentStatus.REFUNDED;
                await manager.getRepository(Payment).save(resolvedPayment);
                const appForRefund = await manager.getRepository(WorkVisaApplication).findOne({
                  where: { id: resolvedPayment.applicationId },
                  select: { applicationNumber: true }
                });
                if (appForRefund) {
                  refundedNotification = {
                    userId: resolvedPayment.userId,
                    applicationNumber: appForRefund.applicationNumber,
                    refundedAmount: resolvedPayment.refundedAmount,
                    currency: resolvedPayment.currency
                  };
                }
            }
          }
        }

        await events.update(
          { eventId: event.id },
          { processedAt: new Date() }
        );
        return 'processed' as const;
      });
      if (result !== 'duplicate' && paidPaymentId) {
        try {
          await sendPaymentReportEmail(paidPaymentId);
        } catch (error) {
          console.error('[PAYMENT REPORT EMAIL DELIVERY]', error instanceof Error ? error.message : error);
        }
      }
      if (result !== 'duplicate' && refundedNotification) {
        notifyPaymentRefunded(refundedNotification);
      }
      return res.json({ received: true, duplicate: result === 'duplicate' });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        const storedEvent = await AppDataSource.getRepository(PaymentWebhookEvent).findOne({
          where: { eventId: event.id }
        });
        if (storedEvent?.processedAt) return res.json({ received: true, duplicate: true });
      }
      console.error('[STRIPE WEBHOOK PROCESSING]', error);
      return res.status(500).json({ error: 'Webhook processing failed; Stripe may retry this event' });
    }
  }

  async status(req: AuthRequest, res: Response) {
    const application = await AppDataSource.getRepository(WorkVisaApplication).findOne({
      where: { id: String(req.params.applicationId), userId: req.auth!.sub }
    });
    if (!application) return res.status(404).json({ error: 'Application not found' });
    const paymentRepository = AppDataSource.getRepository(Payment);
    const payment = await paymentRepository.findOne({
      where: { applicationId: application.id, userId: req.auth!.sub },
      order: { createdAt: 'DESC' }
    });
    if (payment && req.query.session_id && payment.stripeSessionId !== req.query.session_id) {
      return res.status(404).json({ error: 'Payment session not found' });
    }

    if (payment?.status === PaymentStatus.PENDING && payment.provider === 'stripe' && payment.stripeSessionId && ENV.stripeSecretKey) {
      const session = await stripeClient().checkout.sessions.retrieve(payment.stripeSessionId);
      await validateStripeSession(session, payment);
      if (session.payment_status === 'paid') {
        await markPaid(payment.id, 'stripe', paymentIntentId(session));
      }
    }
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

    return res.json({
      applicationNumber: currentApplication!.applicationNumber,
      applicationStatus: currentApplication!.status,
      paymentStatus: currentPayment?.status || PaymentStatus.PENDING,
      environment: 'live',
      amount: currentPayment?.amount ?? settings!.applicationPriceCents,
      currency: currentPayment?.currency ?? settings!.currency,
      provider: 'stripe',
      reportEmailStatus: currentPayment?.reportEmailStatus ?? 'not_required',
      reportEmail,
      paidAt: currentPayment?.paidAt ?? null
    });
  }
}
