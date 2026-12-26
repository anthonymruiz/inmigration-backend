import { MigrationInterface, QueryRunner } from 'typeorm';

export class EnforceSingleAppointmentPerApplication1798900000000 implements MigrationInterface {
  name = 'EnforceSingleAppointmentPerApplication1798900000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE older
      FROM application_appointments AS older
      INNER JOIN application_appointments AS newer
        ON older.applicationId = newer.applicationId
        AND (
          older.updatedAt < newer.updatedAt
          OR (older.updatedAt = newer.updatedAt AND older.createdAt < newer.createdAt)
          OR (older.updatedAt = newer.updatedAt AND older.createdAt = newer.createdAt AND older.id < newer.id)
        )`);
    await queryRunner.query(
      'ALTER TABLE application_appointments ADD UNIQUE KEY UQ_appointments_application (applicationId)'
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE application_appointments DROP INDEX UQ_appointments_application');
  }
}
