import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddUserAccessBlocking1798800000000 implements MigrationInterface {
  name = 'AddUserAccessBlocking1798800000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE users ADD accessBlocked tinyint NOT NULL DEFAULT 0');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE users DROP COLUMN accessBlocked');
  }
}
