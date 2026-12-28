import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPaymentEnvironmentAndReportEmail1799000000000 implements MigrationInterface {
  name = 'AddPaymentEnvironmentAndReportEmail1799000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      "ALTER TABLE payments ADD environment varchar(8) NOT NULL DEFAULT 'test', ADD reportEmailStatus varchar(16) NOT NULL DEFAULT 'pending', ADD reportEmailSentAt datetime(6) NULL"
    );
    await queryRunner.query(
      "UPDATE payments SET environment = 'mock', reportEmailStatus = 'not_required' WHERE provider = 'mock'"
    );
    await queryRunner.query(
      "UPDATE payments SET environment = CASE WHEN LEFT(stripeSessionId, 8) = 'cs_live_' THEN 'live' ELSE 'test' END, reportEmailStatus = CASE WHEN LEFT(stripeSessionId, 8) = 'cs_live_' THEN 'pending' ELSE 'not_required' END WHERE provider = 'stripe'"
    );
    await queryRunner.query(
      'CREATE INDEX IDX_payments_environment_status_paid_at ON payments (environment, status, paidAt)'
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX IDX_payments_environment_status_paid_at ON payments');
    await queryRunner.query(
      'ALTER TABLE payments DROP COLUMN environment, DROP COLUMN reportEmailStatus, DROP COLUMN reportEmailSentAt'
    );
  }
}
