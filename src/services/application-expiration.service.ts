import { LessThanOrEqual } from 'typeorm';
import { AppDataSource } from '../config/database.js';
import { ApplicationStatus, WorkVisaApplication } from '../models/application.entity.js';
import { Payment, PaymentStatus } from '../models/payment.entity.js';
import { notifyApplicationExpired } from './notification-email.service.js';

export async function expirePendingPaymentApplications(now = new Date()): Promise<number> {
  const candidates = await AppDataSource.getRepository(WorkVisaApplication).find({
    where: {
      status: ApplicationStatus.PENDING_PAYMENT,
      paymentExpiresAt: LessThanOrEqual(now)
    },
    select: { id: true },
    order: { paymentExpiresAt: 'ASC' }
  });
  let expiredCount = 0;

  for (const { id } of candidates) {
    const expired = await expirePendingPaymentApplication(id, now);
    if (expired) expiredCount += 1;
  }

  return expiredCount;
}

export async function expirePendingPaymentApplication(applicationId: string, now = new Date()): Promise<boolean> {
  const result = await AppDataSource.transaction(async manager => {
    const payments = await manager.getRepository(Payment).find({
      where: { applicationId },
      order: { id: 'ASC' },
      lock: { mode: 'pessimistic_write' }
    });
    const applications = manager.getRepository(WorkVisaApplication);
    const application = await applications.findOne({
      where: { id: applicationId },
      lock: { mode: 'pessimistic_write' }
    });
    if (
      !application
      || application.status !== ApplicationStatus.PENDING_PAYMENT
      || !application.paymentExpiresAt
      || application.paymentExpiresAt > now
    ) {
      return null;
    }

    if (payments.some(payment =>
      payment.status === PaymentStatus.PAID || payment.status === PaymentStatus.REFUNDED
    )) {
      application.status = ApplicationStatus.PENDING;
      await applications.save(application);
      return null;
    }

    for (const payment of payments) {
      if (payment.status === PaymentStatus.PENDING) payment.status = PaymentStatus.FAILED;
    }
    if (payments.some(payment => payment.status === PaymentStatus.FAILED)) {
      await manager.getRepository(Payment).save(payments);
    }
    application.status = ApplicationStatus.CANCELLED;
    await applications.save(application);
    return {
      userId: application.userId,
      applicationNumber: application.applicationNumber,
      destination: application.destination,
      program: application.program
    };
  });
  if (!result) return false;
  if (result.userId) {
    notifyApplicationExpired({
      userId: result.userId,
      applicationNumber: result.applicationNumber,
      destination: result.destination,
      program: result.program
    });
  }
  return true;
}
