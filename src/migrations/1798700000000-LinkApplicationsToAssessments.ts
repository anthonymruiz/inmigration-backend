import { MigrationInterface, QueryRunner } from 'typeorm';

export class LinkApplicationsToAssessments1798700000000 implements MigrationInterface {
  name = 'LinkApplicationsToAssessments1798700000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE applications ADD sourceAssessmentId varchar(36) NULL');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE applications DROP COLUMN sourceAssessmentId');
  }
}
