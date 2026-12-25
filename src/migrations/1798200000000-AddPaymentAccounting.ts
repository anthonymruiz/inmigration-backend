import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPaymentAccounting1798200000000 implements MigrationInterface {
  name = 'AddPaymentAccounting1798200000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      "UPDATE applications SET status = 'pending_payment' WHERE status = 'pending'"
    );
    await queryRunner.query(
      "ALTER TABLE payments ADD provider varchar(16) NOT NULL DEFAULT 'stripe', ADD providerReference varchar(255) NULL, ADD refundedAmount int NOT NULL DEFAULT 0, ADD paidAt datetime(6) NULL"
    );
    await queryRunner.query(
      'CREATE INDEX IDX_payments_provider_status_paid_at ON payments (provider, status, paidAt)'
    );
    await queryRunner.query(`CREATE TABLE payment_webhook_events (
      id varchar(36) NOT NULL,
      eventId varchar(255) NOT NULL,
      eventType varchar(128) NOT NULL,
      processedAt datetime(6) NULL,
      receivedAt datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      UNIQUE KEY UQ_payment_webhook_events_event_id (eventId),
      PRIMARY KEY (id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    const paidPendingApplications: unknown[] = await queryRunner.query(
      "SELECT id FROM applications WHERE status = 'pending' LIMIT 1"
    );
    if (paidPendingApplications.length) {
      throw new Error('Cannot roll back distinct paid-pending application statuses while such records exist');
    }
    await queryRunner.query(
      "UPDATE applications SET status = 'pending' WHERE status = 'pending_payment'"
    );
    await queryRunner.query('DROP TABLE payment_webhook_events');
    await queryRunner.query('DROP INDEX IDX_payments_provider_status_paid_at ON payments');
    await queryRunner.query(
      'ALTER TABLE payments DROP COLUMN provider, DROP COLUMN providerReference, DROP COLUMN refundedAmount, DROP COLUMN paidAt'
    );
  }
}
