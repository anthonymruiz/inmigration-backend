import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPublicSiteSettings1798500000000 implements MigrationInterface {
  name = 'AddPublicSiteSettings1798500000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE global_settings
      ADD projectName varchar(100) NOT NULL DEFAULT 'Work Visa Connect',
      ADD address varchar(255) NOT NULL DEFAULT '',
      ADD phone varchar(32) NOT NULL DEFAULT ''`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE global_settings
      DROP COLUMN phone,
      DROP COLUMN address,
      DROP COLUMN projectName`);
  }
}
