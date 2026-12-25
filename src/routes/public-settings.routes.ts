import { Router } from 'express';
import { AppDataSource } from '../config/database.js';
import { GlobalSettings } from '../models/global-settings.entity.js';

const router = Router();

router.get('/', async (_req, res) => {
  const settings = await AppDataSource.getRepository(GlobalSettings).findOneBy({ id: 'global' });
  if (!settings) return res.status(503).json({ error: 'Global settings have not been initialized' });
  return res.json({
    projectName: settings.projectName,
    address: settings.address,
    phone: settings.phone
  });
});

export default router;
