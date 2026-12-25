import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

@Entity('application_appointments')
export class ApplicationAppointment {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar' })
  applicationId!: string;

  @Column({ type: 'datetime' })
  scheduledAt!: Date;

  @Column({ type: 'varchar', default: 'scheduled' })
  status!: string;

  @Column({ type: 'varchar', nullable: true })
  notes!: string | null;

  @CreateDateColumn({ type: 'datetime' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'datetime' })
  updatedAt!: Date;
}
