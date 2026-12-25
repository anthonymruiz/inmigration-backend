import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

@Index('IDX_profile_assessments_user_updated', ['userId', 'updatedAt'])
@Entity('profile_assessments')
export class ProfileAssessment {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 36 })
  userId!: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  destination!: string | null;

  @Column({ type: 'varchar', length: 2, nullable: true })
  region!: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  program!: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  profession!: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  education!: string | null;

  @Column({ type: 'int', nullable: true })
  experience!: number | null;

  @Column({ type: 'varchar', length: 8, nullable: true })
  offer!: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  language!: string | null;

  @Column({ type: 'int', default: 0 })
  score!: number;

  @Column({ type: 'boolean', default: false })
  completed!: boolean;

  @CreateDateColumn({ type: 'datetime' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'datetime' })
  updatedAt!: Date;
}
