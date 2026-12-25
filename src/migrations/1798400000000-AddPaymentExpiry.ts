import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPaymentExpiry1798400000000 implements MigrationInterface {
  name = 'AddPaymentExpiry1798400000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE applications ADD paymentExpiresAt datetime NULL');
    await queryRunner.query(
      'UPDATE applications SET paymentExpiresAt = DATE_ADD(updatedAt, INTERVAL 14 DAY) WHERE status = ?',
      ['pending_payment']
    );
    await queryRunner.query(
      'CREATE INDEX IDX_applications_status_payment_expiry ON applications (status, paymentExpiresAt)'
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX IDX_applications_status_payment_expiry ON applications');
    await queryRunner.query('ALTER TABLE applications DROP COLUMN paymentExpiresAt');
  }
}
