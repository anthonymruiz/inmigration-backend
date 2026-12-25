import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Index('IDX_audit_application_created', ['applicationId', 'createdAt'])
@Index('IDX_audit_created', ['createdAt'])
@Entity('application_audit_events')
export class ApplicationAuditEvent {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 36, nullable: true })
  applicationId!: string | null;

  @Column({ type: 'varchar', length: 36, nullable: true })
  actorId!: string | null;

  @Column({ type: 'varchar', length: 64 })
  action!: string;

  @Column({ type: 'varchar', length: 64 })
  entityType!: string;

  @Column({ type: 'varchar', length: 36, nullable: true })
  entityId!: string | null;

  @Column({ type: 'json', nullable: true })
  details!: Record<string, unknown> | null;

  @Column({ type: 'boolean', default: false })
  visibleToApplicant!: boolean;

  @CreateDateColumn({ type: 'datetime' })
  createdAt!: Date;
}
