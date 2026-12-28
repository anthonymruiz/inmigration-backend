import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'url';
import 'reflect-metadata';
import { AppDataSource } from '../config/database.js';
import { ENV } from '../config/env.js';
import { User, UserRole } from '../models/user.entity.js';
import { GlobalSettings } from '../models/global-settings.entity.js';
import { seedDemoApplications } from '../seeds/demo-applications.seed.js';
import { validatePassword } from '../services/password-validation.js';

export function ensureStrongProductionAdminPassword(password: unknown): asserts password is string {
  if (typeof password !== 'string' || password.length < 12 || password.toLowerCase() === 'admin') {
    throw new Error('Production requires an ADMIN_PASSWORD with at least 12 characters');
  }
  validatePassword(password);
}

export async function seedAdmin() {
  const repository = AppDataSource.getRepository(User);
  const seededAdmin = await repository.findOne({ where: { username: 'admin' } });
  if (seededAdmin) {
    if (ENV.nodeEnv === 'production' && await bcrypt.compare('admin', seededAdmin.password)) {
      throw new Error('The seeded administrator still uses the default password; change it before production startup');
    }
    if (seededAdmin.role !== UserRole.SUPERADMIN) {
      throw new Error('The username admin belongs to a non-superadmin account; grant administrator access explicitly');
    }
    return seededAdmin;
  }
  const existing = await repository.findOne({ where: { role: UserRole.SUPERADMIN } });
  if (existing) {
    if (ENV.nodeEnv === 'production' && await bcrypt.compare('admin', existing.password)) {
      throw new Error('The super administrator still uses the default password; change it before production startup');
    }
    return existing;
  }
  let password: string;
  if (ENV.nodeEnv === 'production') {
    const configuredPassword = process.env.ADMIN_PASSWORD;
    ensureStrongProductionAdminPassword(configuredPassword);
    password = configuredPassword;
  } else {
    password = process.env.ADMIN_PASSWORD || 'admin';
  }
  return repository.save(repository.create({
    username: 'admin',
    email: 'admin@workvisaconnect.local',
    password: await bcrypt.hash(password, 10),
    role: UserRole.SUPERADMIN,
    languagePreference: 'en',
    emailVerified: true
  }));
}

export async function seedGlobalSettings() {
  const repository = AppDataSource.getRepository(GlobalSettings);
  await repository
    .createQueryBuilder()
    .insert()
    .values({
      id: 'global',
      applicationPriceCents: 500,
      currency: 'usd',
      projectName: 'Work Visa Connect',
      address: '',
      phone: '',
      updatedBy: null
    })
    .orIgnore()
    .execute();
  const settings = await repository.findOneBy({ id: 'global' });
  if (settings?.projectName === 'Inmigration') {
    settings.projectName = 'Work Visa Connect';
    await repository.save(settings);
  }
}

async function run() {
  await AppDataSource.initialize();
  await seedAdmin();
  await seedGlobalSettings();
  await seedDemoApplications();
  await AppDataSource.destroy();
  console.log('Seed completed');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  run().catch(error => { console.error(error); process.exit(1); });
}
