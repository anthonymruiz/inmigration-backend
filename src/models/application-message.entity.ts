import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('application_messages')
export class ApplicationMessage {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar' })
  applicationId!: string;

  @Column({ type: 'varchar' })
  senderId!: string;

  @Column({ type: 'text' })
  message!: string;

  @CreateDateColumn({ type: 'datetime' })
  createdAt!: Date;
}
