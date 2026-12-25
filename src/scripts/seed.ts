import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'url';
import 'reflect-metadata';
import { AppDataSource } from '../config/database.js';
import { User, UserRole } from '../models/user.entity.js';
import { GlobalSettings } from '../models/global-settings.entity.js';
import { seedDemoApplications } from '../seeds/demo-applications.seed.js';

export async function seedAdmin() {
  const repository = AppDataSource.getRepository(User);
  const seededAdmin = await repository.findOne({ where: { username: 'admin' } });
  if (seededAdmin) {
    if (seededAdmin.role !== UserRole.SUPERADMIN) {
      seededAdmin.role = UserRole.SUPERADMIN;
      seededAdmin.tokenVersion += 1;
      await repository.save(seededAdmin);
    }
    return seededAdmin;
  }
  const existing = await repository.findOne({ where: { role: UserRole.SUPERADMIN } });
  if (existing) return existing;
  return repository.save(repository.create({
    username: 'admin',
    email: 'admin@inmigration.local',
    password: await bcrypt.hash('admin', 10),
    role: UserRole.SUPERADMIN,
    languagePreference: 'en',
    emailVerified: true
  }));
}

export async function seedGlobalSettings() {
  await AppDataSource.getRepository(GlobalSettings)
    .createQueryBuilder()
    .insert()
    .values({
      id: 'global',
      applicationPriceCents: 500,
      currency: 'usd',
      projectName: 'Inmigration',
      address: '',
      phone: '',
      updatedBy: null
    })
    .orIgnore()
    .execute();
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
