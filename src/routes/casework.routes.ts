import { Router } from 'express';
import { AppDataSource } from '../config/database.js';
import { AuthRequest, adminMiddleware, authMiddleware } from '../middlewares/auth.middleware.js';
import { ApplicationAppointment } from '../models/application-appointment.entity.js';
import { ApplicationMessage } from '../models/application-message.entity.js';
import { WorkVisaApplication } from '../models/application.entity.js';

const router = Router();
router.use(authMiddleware);

async function canAccess(applicationId: string, req: AuthRequest) {
  const application = await AppDataSource.getRepository(WorkVisaApplication).findOne({
    where: { id: applicationId }
  });
  return application?.userId
    && (application.userId === req.auth!.sub || ['admin', 'superadmin'].includes(req.auth!.role))
    ? application
    : null;
}

router.get('/:applicationId/messages', async (req: AuthRequest, res) => {
  const applicationId = String(req.params.applicationId);
  if (!await canAccess(applicationId, req)) return res.status(404).json({ error: 'Application not found' });
  const messages = await AppDataSource.getRepository(ApplicationMessage).find({
    where: { applicationId },
    order: { createdAt: 'ASC' }
  });
  return res.json(messages);
});

router.post('/:applicationId/messages', async (req: AuthRequest, res) => {
  const applicationId = String(req.params.applicationId);
  if (!await canAccess(applicationId, req)) return res.status(404).json({ error: 'Application not found' });
  const message = typeof req.body.message === 'string' ? req.body.message.trim() : '';
  if (!message || message.length > 5000) return res.status(400).json({ error: 'Message must contain 1 to 5000 characters' });
  const repository = AppDataSource.getRepository(ApplicationMessage);
  const saved = await repository.save(repository.create({ applicationId, senderId: req.auth!.sub, message }));
  return res.status(201).json(saved);
});

router.get('/:applicationId/appointments', async (req: AuthRequest, res) => {
  const applicationId = String(req.params.applicationId);
  if (!await canAccess(applicationId, req)) return res.status(404).json({ error: 'Application not found' });
  const appointments = await AppDataSource.getRepository(ApplicationAppointment).find({
    where: { applicationId },
    order: { scheduledAt: 'ASC' }
  });
  return res.json(appointments);
});

router.post('/:applicationId/appointments', adminMiddleware, async (req: AuthRequest, res) => {
  const applicationId = String(req.params.applicationId);
  if (!await canAccess(applicationId, req)) return res.status(404).json({ error: 'Application not found' });
  const scheduledAt = new Date(req.body.scheduledAt);
  if (!req.body.scheduledAt || Number.isNaN(scheduledAt.getTime()) || scheduledAt <= new Date()) {
    return res.status(400).json({ error: 'Appointment date must be in the future' });
  }
  const repository = AppDataSource.getRepository(ApplicationAppointment);
  const appointment = await repository.save(repository.create({
    applicationId,
    scheduledAt,
    notes: typeof req.body.notes === 'string' ? req.body.notes.slice(0, 500) : null
  }));
  return res.status(201).json(appointment);
});

export default router;
