import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

export enum ApplicationStatus {
  DRAFT = 'draft',
  PENDING_PAYMENT = 'pending_payment',
  PENDING = 'pending',
  PROCESSED = 'processed',
  IN_REVIEW = 'in_review',
  NEEDS_ATTENTION = 'needs_attention',
  APPROVED = 'approved',
  REJECTED = 'rejected',
  CANCELLED = 'cancelled'
}

@Index('IDX_applications_user_destination_status', ['userId', 'destination', 'status'])
@Index('IDX_applications_status_payment_expiry', ['status', 'paymentExpiresAt'])
@Index('UQ_applications_guest_token', ['guestTokenHash'], { unique: true })
@Entity('applications')
export class WorkVisaApplication {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index({ unique: true })
  @Column({ type: 'varchar' })
  applicationNumber!: string;

  @Column({ type: 'varchar', nullable: true })
  userId!: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  guestTokenHash!: string | null;

  @Column({ type: 'varchar', default: ApplicationStatus.DRAFT })
  status!: ApplicationStatus;

  @Column({ type: 'varchar', default: 'work' })
  type!: string;

  @Column({ type: 'varchar', default: '' })
  destination!: string;

  @Column({ type: 'varchar', default: '' })
  program!: string;

  @Column({ type: 'varchar', nullable: true })
  assignedLawyer!: string | null;

  @Column({ type: 'varchar', length: 36, nullable: true })
  sourceAssessmentId!: string | null;

  @Column({ type: 'datetime', nullable: true })
  paymentExpiresAt!: Date | null;

  @Column({ type: 'json', nullable: true })
  formData!: Record<string, any>;

  @CreateDateColumn({ type: 'datetime' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'datetime' })
  updatedAt!: Date;
}
