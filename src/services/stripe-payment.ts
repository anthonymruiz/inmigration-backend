import Stripe from 'stripe';
import { ENV } from '../config/env.js';
import { Payment } from '../models/payment.entity.js';

export function stripeClient(): Stripe {
  if (!ENV.stripeSecretKey) throw new Error('STRIPE_SECRET_KEY is not configured');
  return new Stripe(ENV.stripeSecretKey);
}

export function validateStripeSession(session: Stripe.Checkout.Session, payment: Payment): void {
  if (
    session.metadata?.paymentId !== payment.id
    || session.metadata?.applicationId !== payment.applicationId
    || session.metadata?.userId !== payment.userId
    || session.amount_total !== payment.amount
    || session.currency?.toLowerCase() !== payment.currency.toLowerCase()
  ) {
    throw new Error('Stripe session does not match the stored payment');
  }
}
