import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

export enum PaymentStatus {
  PENDING = 'pending',
  PAID = 'paid',
  FAILED = 'failed',
  REFUNDED = 'refunded'
}

export type PaymentEnvironment = 'test' | 'live' | 'mock';
export type PaymentReportEmailStatus = 'pending' | 'sent' | 'failed' | 'not_required';

@Index('IDX_payments_provider_status_paid_at', ['provider', 'status', 'paidAt'])
@Entity('payments')
export class Payment {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar' })
  applicationId!: string;

  @Column({ type: 'varchar' })
  userId!: string;

  @Column({ type: 'varchar', length: 16, default: 'stripe' })
  provider!: 'stripe' | 'mock';

  @Column({ type: 'varchar', length: 8, default: 'test' })
  environment!: PaymentEnvironment;

  @Column({ type: 'varchar', default: PaymentStatus.PENDING })
  status!: PaymentStatus;

  @Column({ type: 'varchar', nullable: true })
  stripeSessionId!: string | null;

  @Column({ type: 'varchar', nullable: true })
  stripePaymentIntentId!: string | null;

  @Column({ type: 'varchar', nullable: true })
  providerReference!: string | null;

  @Column({ type: 'int' })
  amount!: number;

  @Column({ type: 'int', default: 0 })
  refundedAmount!: number;

  @Column({ type: 'varchar', default: 'usd' })
  currency!: string;

  @Column({ type: 'datetime', nullable: true })
  paidAt!: Date | null;

  @Column({ type: 'varchar', length: 16, default: 'pending' })
  reportEmailStatus!: PaymentReportEmailStatus;

  @Column({ type: 'datetime', nullable: true })
  reportEmailSentAt!: Date | null;

  @CreateDateColumn({ type: 'datetime' })
  createdAt!: Date;
}
