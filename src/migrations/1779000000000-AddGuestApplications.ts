import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddGuestApplications1779000000000 implements MigrationInterface {
  name = 'AddGuestApplications1779000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE applications MODIFY userId varchar(36) NULL');
    await queryRunner.query('ALTER TABLE applications ADD guestTokenHash varchar(64) NULL');
    await queryRunner.query(
      'CREATE UNIQUE INDEX UQ_applications_guest_token ON applications (guestTokenHash)'
    );
    await queryRunner.query('ALTER TABLE application_documents MODIFY userId varchar(36) NULL');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    const guestApplications: unknown[] = await queryRunner.query(
      'SELECT id FROM applications WHERE userId IS NULL LIMIT 1'
    );
    if (guestApplications.length) {
      throw new Error('Cannot remove guest application support while anonymous drafts still exist');
    }
    await queryRunner.query('ALTER TABLE application_documents MODIFY userId varchar(36) NOT NULL');
    await queryRunner.query('DROP INDEX UQ_applications_guest_token ON applications');
    await queryRunner.query('ALTER TABLE applications DROP COLUMN guestTokenHash');
    await queryRunner.query('ALTER TABLE applications MODIFY userId varchar(36) NOT NULL');
  }
}
