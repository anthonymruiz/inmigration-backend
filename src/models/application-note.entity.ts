import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Index('IDX_internal_notes_application_created', ['applicationId', 'createdAt'])
@Entity('application_internal_notes')
export class ApplicationNote {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 36 })
  applicationId!: string;

  @Column({ type: 'varchar', length: 36 })
  authorId!: string;

  @Column({ type: 'text' })
  note!: string;

  @CreateDateColumn({ type: 'datetime' })
  createdAt!: Date;
}
