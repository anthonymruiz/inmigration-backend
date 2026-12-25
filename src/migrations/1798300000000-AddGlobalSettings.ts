import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddGlobalSettings1798300000000 implements MigrationInterface {
  name = 'AddGlobalSettings1798300000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE global_settings (
      id varchar(36) NOT NULL,
      applicationPriceCents int NOT NULL DEFAULT 500,
      currency varchar(3) NOT NULL DEFAULT 'usd',
      updatedBy varchar(36) NULL,
      createdAt datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      updatedAt datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
      PRIMARY KEY (id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await queryRunner.query(`CREATE TABLE global_settings_changes (
      id varchar(36) NOT NULL,
      changedBy varchar(36) NOT NULL,
      previousPriceCents int NOT NULL,
      newPriceCents int NOT NULL,
      createdAt datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      KEY IDX_global_settings_changes_created (createdAt),
      PRIMARY KEY (id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE global_settings_changes');
    await queryRunner.query('DROP TABLE global_settings');
  }
}
