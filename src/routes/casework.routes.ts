import { Router } from 'express';
import { AppDataSource } from '../config/database.js';
import { AuthRequest, adminMiddleware, authMiddleware } from '../middlewares/auth.middleware.js';
import { ApplicationAppointment } from '../models/application-appointment.entity.js';
import { ApplicationMessage } from '../models/application-message.entity.js';
import { WorkVisaApplication } from '../models/application.entity.js';
import { ApplicationAuditEvent } from '../models/application-audit-event.entity.js';
import { ApplicationRequirement } from '../models/application-requirement.entity.js';
import { recordAudit } from '../services/audit.service.js';
import {
  notifyAppointmentScheduled,
  notifyNewCaseMessage,
  notifyRequirementAdded
} from '../services/notification-email.service.js';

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
  const application = await canAccess(applicationId, req);
  if (!application) return res.status(404).json({ error: 'Application not found' });
  const message = typeof req.body.message === 'string' ? req.body.message.trim() : '';
  if (!message || message.length > 5000) return res.status(400).json({ error: 'Message must contain 1 to 5000 characters' });
  const repository = AppDataSource.getRepository(ApplicationMessage);
  const saved = await repository.save(repository.create({ applicationId, senderId: req.auth!.sub, message }));
  if (['admin', 'superadmin'].includes(req.auth!.role) && application.userId) {
    notifyNewCaseMessage({
      userId: application.userId,
      applicationNumber: application.applicationNumber,
      message
    });
  }
  return res.status(201).json(saved);
});

router.get('/:applicationId/appointments', async (req: AuthRequest, res) => {
  const applicationId = String(req.params.applicationId);
  if (!await canAccess(applicationId, req)) return res.status(404).json({ error: 'Application not found' });
  const appointments = await AppDataSource.getRepository(ApplicationAppointment).find({
    where: { applicationId },
    order: { updatedAt: 'DESC' },
    take: 1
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
  const result = await AppDataSource.transaction(async manager => {
    const application = await manager.getRepository(WorkVisaApplication).findOne({
      where: { id: applicationId },
      lock: { mode: 'pessimistic_write' }
    });
    if (!application) return null;

    const repository = manager.getRepository(ApplicationAppointment);
    const existing = await repository.find({
      where: { applicationId },
      order: { updatedAt: 'DESC', createdAt: 'DESC', id: 'DESC' }
    });
    const appointment = existing[0] ?? repository.create({ applicationId });
    appointment.scheduledAt = scheduledAt;
    appointment.status = 'scheduled';
    appointment.notes = typeof req.body.notes === 'string' ? req.body.notes.slice(0, 500) : null;
    const saved = await repository.save(appointment);
    if (existing.length > 1) await repository.remove(existing.slice(1));

    await recordAudit(manager, {
      applicationId,
      actorId: req.auth!.sub,
      action: 'appointment_scheduled',
      entityType: 'appointment',
      entityId: saved.id,
      details: { scheduledAt: saved.scheduledAt.toISOString(), replaced: existing.length > 0 },
      visibleToApplicant: true
    });
    return {
      appointment: saved,
      replaced: existing.length > 0,
      userId: application.userId,
      applicationNumber: application.applicationNumber
    };
  });
  if (!result) return res.status(404).json({ error: 'Application not found' });
  if (result.userId) {
    notifyAppointmentScheduled({
      userId: result.userId,
      applicationNumber: result.applicationNumber,
      scheduledAt: result.appointment.scheduledAt,
      notes: result.appointment.notes,
      rescheduled: result.replaced
    });
  }
  return res.status(result.replaced ? 200 : 201).json(result.appointment);
});

router.get('/:applicationId/requirements', async (req: AuthRequest, res) => {
  const applicationId = String(req.params.applicationId);
  if (!await canAccess(applicationId, req)) return res.status(404).json({ error: 'Application not found' });
  const requirements = await AppDataSource.getRepository(ApplicationRequirement).find({
    where: { applicationId, archived: false },
    order: { createdAt: 'ASC' }
  });
  return res.json(requirements);
});

router.post('/:applicationId/requirements', adminMiddleware, async (req: AuthRequest, res) => {
  const applicationId = String(req.params.applicationId);
  const application = await canAccess(applicationId, req);
  if (!application) return res.status(404).json({ error: 'Application not found' });
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
  if (!title || title.length > 150 || description.length > 2000) {
    return res.status(400).json({ error: 'Requirement title must contain 1 to 150 characters and description no more than 2000' });
  }
  const requirement = await AppDataSource.transaction(async manager => {
    const repository = manager.getRepository(ApplicationRequirement);
    const saved = await repository.save(repository.create({
      applicationId,
      title,
      description: description || null,
      status: 'pending',
      archived: false,
      createdBy: req.auth!.sub,
      updatedBy: req.auth!.sub
    }));
    await recordAudit(manager, {
      applicationId,
      actorId: req.auth!.sub,
      action: 'requirement_created',
      entityType: 'requirement',
      entityId: saved.id,
      details: { title: saved.title }
    });
    return saved;
  });
  if (application.userId) {
    notifyRequirementAdded({
      userId: application.userId,
      applicationNumber: application.applicationNumber,
      title: requirement.title,
      description: requirement.description
    });
  }
  return res.status(201).json(requirement);
});

router.patch('/:applicationId/requirements/:requirementId', adminMiddleware, async (req: AuthRequest, res) => {
  const applicationId = String(req.params.applicationId);
  if (!await canAccess(applicationId, req)) return res.status(404).json({ error: 'Application not found' });
  const repository = AppDataSource.getRepository(ApplicationRequirement);
  const requirement = await repository.findOne({
    where: { id: String(req.params.requirementId), applicationId, archived: false }
  });
  if (!requirement) return res.status(404).json({ error: 'Requirement not found' });
  const { title, description, status } = req.body ?? {};
  if (title !== undefined && (typeof title !== 'string' || !title.trim() || title.trim().length > 150)) {
    return res.status(400).json({ error: 'Requirement title must contain 1 to 150 characters' });
  }
  if (description !== undefined && (typeof description !== 'string' || description.trim().length > 2000)) {
    return res.status(400).json({ error: 'Requirement description must not exceed 2000 characters' });
  }
  if (status !== undefined && status !== 'pending' && status !== 'completed') {
    return res.status(400).json({ error: 'Requirement status must be pending or completed' });
  }
  if (req.body?.archived !== undefined && typeof req.body.archived !== 'boolean') {
    return res.status(400).json({ error: 'Archived must be a boolean' });
  }
  if (title !== undefined) requirement.title = title.trim();
  if (description !== undefined) requirement.description = description.trim() || null;
  if (status !== undefined) requirement.status = status;
  if (req.body?.archived !== undefined) requirement.archived = req.body.archived;
  requirement.updatedBy = req.auth!.sub;
  const saved = await AppDataSource.transaction(async manager => {
    const updated = await manager.getRepository(ApplicationRequirement).save(requirement);
    await recordAudit(manager, {
      applicationId,
      actorId: req.auth!.sub,
      action: 'requirement_updated',
      entityType: 'requirement',
      entityId: updated.id,
      details: { title: updated.title, status: updated.status }
    });
    return updated;
  });
  return res.json(saved);
});

router.get('/:applicationId/events', async (req: AuthRequest, res) => {
  const applicationId = String(req.params.applicationId);
  if (!await canAccess(applicationId, req)) return res.status(404).json({ error: 'Application not found' });
  const events = await AppDataSource.getRepository(ApplicationAuditEvent).find({
    where: { applicationId, visibleToApplicant: true },
    order: { createdAt: 'ASC' },
    select: { id: true, action: true, details: true, createdAt: true }
  });
  return res.json(events);
});

export default router;
