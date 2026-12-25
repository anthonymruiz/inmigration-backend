import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Index('UQ_payment_webhook_events_event_id', ['eventId'], { unique: true })
@Entity('payment_webhook_events')
export class PaymentWebhookEvent {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 255 })
  eventId!: string;

  @Column({ type: 'varchar', length: 128 })
  eventType!: string;

  @Column({ type: 'datetime', nullable: true })
  processedAt!: Date | null;

  @CreateDateColumn({ type: 'datetime' })
  receivedAt!: Date;
}
