import 'reflect-metadata';
import { AppDataSource } from './config/database.js';
import { ENV } from './config/env.js';
import { createApp } from './app.js';
import { seedAdmin, seedGlobalSettings } from './scripts/seed.js';
import mysql from 'mysql2/promise';
import { seedDemoApplications } from './seeds/demo-applications.seed.js';
import { expirePendingPaymentApplications } from './services/application-expiration.service.js';

async function bootstrap() {
  const connection = await mysql.createConnection({
    host: ENV.db.host,
    port: ENV.db.port,
    user: ENV.db.user,
    password: ENV.db.pass
  });
  await connection.query(
    `CREATE DATABASE IF NOT EXISTS \`${ENV.db.name.replace(/`/g, '``')}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );
  await connection.end();
  await AppDataSource.initialize();
  await seedAdmin();
  await seedGlobalSettings();
  await seedDemoApplications();
  createApp().listen(ENV.port, () => console.log(`Work Visa Connect API running on port ${ENV.port}`));
  const runExpirationJob = () => {
    void expirePendingPaymentApplications().catch(error => {
      console.error('[APPLICATION EXPIRATION JOB]', error);
    });
  };
  runExpirationJob();
  const expirationTimer = setInterval(runExpirationJob, 60_000);
  expirationTimer.unref();
}

bootstrap().catch(error => { console.error(error); process.exit(1); });
