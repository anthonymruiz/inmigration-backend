import { CreateDateColumn, Entity, PrimaryGeneratedColumn, Column, Index } from 'typeorm';

@Index('IDX_global_settings_changes_created', ['createdAt'])
@Entity('global_settings_changes')
export class GlobalSettingsChange {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 36 })
  changedBy!: string;

  @Column({ type: 'int' })
  previousPriceCents!: number;

  @Column({ type: 'int' })
  newPriceCents!: number;

  @CreateDateColumn({ type: 'datetime' })
  createdAt!: Date;
}
