import { MigrationInterface, QueryRunner, TableColumn, TableIndex } from 'typeorm';

async function hasIndex(queryRunner: QueryRunner, name: string): Promise<boolean> {
  const table = await queryRunner.getTable('payments');
  return Boolean(table?.indices.some(index => index.name === name));
}

export class ReplaceLegacyPaymentsWithAzul1799100000000 implements MigrationInterface {
  name = 'ReplaceLegacyPaymentsWithAzul1799100000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query("UPDATE payments SET provider = 'legacy' WHERE provider = 'stripe'");
    if (await hasIndex(queryRunner, 'UQ_payments_session')) {
      await queryRunner.dropIndex('payments', 'UQ_payments_session');
    }
    if (await queryRunner.hasColumn('payments', 'stripeSessionId')) {
      await queryRunner.dropColumn('payments', 'stripeSessionId');
    }
    if (await queryRunner.hasColumn('payments', 'stripePaymentIntentId')) {
      await queryRunner.dropColumn('payments', 'stripePaymentIntentId');
    }
    if (!await queryRunner.hasColumn('payments', 'providerTransactionId')) {
      await queryRunner.addColumn('payments', new TableColumn({
        name: 'providerTransactionId',
        type: 'varchar',
        length: '255',
        isNullable: true
      }));
    }
    await queryRunner.query("ALTER TABLE payments MODIFY provider varchar(16) NOT NULL DEFAULT 'azul'");
    if (!await hasIndex(queryRunner, 'UQ_payments_provider_reference')) {
      await queryRunner.createIndex('payments', new TableIndex({
        name: 'UQ_payments_provider_reference',
        columnNames: ['provider', 'providerReference'],
        isUnique: true
      }));
    }
    await queryRunner.query('DROP TABLE IF EXISTS payment_webhook_events');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    const azulPayments: unknown[] = await queryRunner.query(
      "SELECT id FROM payments WHERE provider = 'azul' LIMIT 1"
    );
    if (azulPayments.length) {
      throw new Error('Cannot restore the prior payment schema while AZUL payments exist');
    }

    if (await hasIndex(queryRunner, 'UQ_payments_provider_reference')) {
      await queryRunner.dropIndex('payments', 'UQ_payments_provider_reference');
    }
    if (!await queryRunner.hasColumn('payments', 'stripeSessionId')) {
      await queryRunner.addColumn('payments', new TableColumn({
        name: 'stripeSessionId',
        type: 'varchar',
        length: '255',
        isNullable: true
      }));
    }
    if (!await queryRunner.hasColumn('payments', 'stripePaymentIntentId')) {
      await queryRunner.addColumn('payments', new TableColumn({
        name: 'stripePaymentIntentId',
        type: 'varchar',
        length: '255',
        isNullable: true
      }));
    }
    await queryRunner.query(
      "UPDATE payments SET stripeSessionId = providerReference, provider = 'stripe' WHERE provider = 'legacy'"
    );
    if (await queryRunner.hasColumn('payments', 'providerTransactionId')) {
      await queryRunner.dropColumn('payments', 'providerTransactionId');
    }
    await queryRunner.query("ALTER TABLE payments MODIFY provider varchar(16) NOT NULL DEFAULT 'stripe'");
    if (!await hasIndex(queryRunner, 'UQ_payments_session')) {
      await queryRunner.createIndex('payments', new TableIndex({
        name: 'UQ_payments_session',
        columnNames: ['stripeSessionId'],
        isUnique: true
      }));
    }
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
}
