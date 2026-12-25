import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAssessmentsCaseworkAndRecovery1798600000000 implements MigrationInterface {
  name = 'AddAssessmentsCaseworkAndRecovery1798600000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE users ADD tokenVersion int NOT NULL DEFAULT 0');
    await queryRunner.query(`CREATE TABLE profile_assessments (
      id varchar(36) NOT NULL,
      userId varchar(36) NOT NULL,
      destination varchar(100) NULL,
      region varchar(2) NULL,
      program varchar(100) NULL,
      profession varchar(100) NULL,
      education varchar(32) NULL,
      experience int NULL,
      offer varchar(8) NULL,
      language varchar(20) NULL,
      score int NOT NULL DEFAULT 0,
      completed tinyint NOT NULL DEFAULT 0,
      createdAt datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      updatedAt datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
      PRIMARY KEY (id),
      KEY IDX_profile_assessments_user_updated (userId, updatedAt)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await queryRunner.query(`CREATE TABLE application_audit_events (
      id varchar(36) NOT NULL,
      applicationId varchar(36) NULL,
      actorId varchar(36) NULL,
      action varchar(64) NOT NULL,
      entityType varchar(64) NOT NULL,
      entityId varchar(36) NULL,
      details json NULL,
      visibleToApplicant tinyint NOT NULL DEFAULT 0,
      createdAt datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      PRIMARY KEY (id),
      KEY IDX_audit_application_created (applicationId, createdAt),
      KEY IDX_audit_created (createdAt)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await queryRunner.query(`CREATE TABLE application_requirements (
      id varchar(36) NOT NULL,
      applicationId varchar(36) NOT NULL,
      title varchar(150) NOT NULL,
      description text NULL,
      status varchar(16) NOT NULL DEFAULT 'pending',
      archived tinyint NOT NULL DEFAULT 0,
      createdBy varchar(36) NOT NULL,
      updatedBy varchar(36) NOT NULL,
      createdAt datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      updatedAt datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
      PRIMARY KEY (id),
      KEY IDX_requirements_application_active (applicationId, archived)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await queryRunner.query(`CREATE TABLE application_internal_notes (
      id varchar(36) NOT NULL,
      applicationId varchar(36) NOT NULL,
      authorId varchar(36) NOT NULL,
      note text NOT NULL,
      createdAt datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      PRIMARY KEY (id),
      KEY IDX_internal_notes_application_created (applicationId, createdAt)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await queryRunner.query(`CREATE TABLE password_reset_tokens (
      id varchar(36) NOT NULL,
      userId varchar(36) NOT NULL,
      tokenHash varchar(64) NOT NULL,
      expiresAt datetime NOT NULL,
      usedAt datetime NULL,
      createdAt datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      PRIMARY KEY (id),
      UNIQUE KEY UQ_password_reset_token_hash (tokenHash),
      KEY IDX_password_reset_user_created (userId, createdAt)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE password_reset_tokens');
    await queryRunner.query('DROP TABLE application_internal_notes');
    await queryRunner.query('DROP TABLE application_requirements');
    await queryRunner.query('DROP TABLE application_audit_events');
    await queryRunner.query('DROP TABLE profile_assessments');
    await queryRunner.query('ALTER TABLE users DROP COLUMN tokenVersion');
  }
}
