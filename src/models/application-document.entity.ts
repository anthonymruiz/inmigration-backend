import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('application_documents')
export class ApplicationDocument {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar' })
  applicationId!: string;

  @Column({ type: 'varchar', nullable: true })
  userId!: string | null;

  @Column({ type: 'varchar' })
  originalName!: string;

  @Column({ type: 'varchar' })
  storedName!: string;

  @Column({ type: 'varchar' })
  mimeType!: string;

  @Column({ type: 'varchar', default: 'other' })
  documentType!: string;

  @Column({ type: 'int' })
  size!: number;

  @Column({ type: 'varchar', default: 'pending_review' })
  status!: string;

  @CreateDateColumn({ type: 'datetime' })
  createdAt!: Date;
}
