import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1777000000000 implements MigrationInterface {
  name = 'InitialSchema1777000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS users (
      id varchar(36) NOT NULL,
      username varchar(255) NOT NULL,
      email varchar(255) NOT NULL,
      password varchar(255) NOT NULL,
      languagePreference varchar(8) NOT NULL DEFAULT 'en',
      role varchar(32) NOT NULL DEFAULT 'user',
      emailVerified tinyint NOT NULL DEFAULT 0,
      createdAt datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      updatedAt datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
      UNIQUE KEY UQ_users_username (username),
      UNIQUE KEY UQ_users_email (email),
      PRIMARY KEY (id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS email_otps (
      id varchar(36) NOT NULL,
      email varchar(255) NOT NULL,
      codeHash varchar(255) NOT NULL,
      expiresAt datetime NOT NULL,
      used tinyint NOT NULL DEFAULT 0,
      createdAt datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      PRIMARY KEY (id),
      KEY IDX_email_otps_email_created (email, createdAt)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS applications (
      id varchar(36) NOT NULL,
      applicationNumber varchar(32) NOT NULL,
      userId varchar(36) NOT NULL,
      status varchar(32) NOT NULL DEFAULT 'draft',
      type varchar(32) NOT NULL DEFAULT 'work',
      destination varchar(255) NOT NULL DEFAULT '',
      program varchar(255) NOT NULL DEFAULT '',
      assignedLawyer varchar(255) NULL,
      formData json NULL,
      createdAt datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      updatedAt datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
      UNIQUE KEY UQ_applications_number (applicationNumber),
      KEY IDX_applications_user_created (userId, createdAt),
      KEY IDX_applications_status (status),
      PRIMARY KEY (id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS payments (
      id varchar(36) NOT NULL,
      applicationId varchar(36) NOT NULL,
      userId varchar(36) NOT NULL,
      status varchar(32) NOT NULL DEFAULT 'pending',
      stripeSessionId varchar(255) NULL,
      stripePaymentIntentId varchar(255) NULL,
      amount int NOT NULL,
      currency varchar(8) NOT NULL DEFAULT 'usd',
      createdAt datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      KEY IDX_payments_app_created (applicationId, createdAt),
      UNIQUE KEY UQ_payments_session (stripeSessionId),
      PRIMARY KEY (id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS application_documents (
      id varchar(36) NOT NULL,
      applicationId varchar(36) NOT NULL,
      userId varchar(36) NOT NULL,
      originalName varchar(255) NOT NULL,
      storedName varchar(255) NOT NULL,
      mimeType varchar(128) NOT NULL,
      documentType varchar(64) NOT NULL DEFAULT 'other',
      size int NOT NULL,
      status varchar(32) NOT NULL DEFAULT 'pending_review',
      createdAt datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      KEY IDX_documents_application (applicationId),
      PRIMARY KEY (id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS application_messages (
      id varchar(36) NOT NULL,
      applicationId varchar(36) NOT NULL,
      senderId varchar(36) NOT NULL,
      message text NOT NULL,
      createdAt datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      KEY IDX_messages_application_created (applicationId, createdAt),
      PRIMARY KEY (id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS application_appointments (
      id varchar(36) NOT NULL,
      applicationId varchar(36) NOT NULL,
      scheduledAt datetime NOT NULL,
      status varchar(32) NOT NULL DEFAULT 'scheduled',
      notes varchar(500) NULL,
      createdAt datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      updatedAt datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
      KEY IDX_appointments_application_date (applicationId, scheduledAt),
      PRIMARY KEY (id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS application_appointments');
    await queryRunner.query('DROP TABLE IF EXISTS application_messages');
    await queryRunner.query('DROP TABLE IF EXISTS application_documents');
    await queryRunner.query('DROP TABLE IF EXISTS payments');
    await queryRunner.query('DROP TABLE IF EXISTS applications');
    await queryRunner.query('DROP TABLE IF EXISTS email_otps');
    await queryRunner.query('DROP TABLE IF EXISTS users');
  }
}
