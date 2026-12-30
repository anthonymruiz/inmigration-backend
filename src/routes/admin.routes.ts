import { Router } from 'express';
import { IsNull, Not, SelectQueryBuilder } from 'typeorm';
import { AppDataSource } from '../config/database.js';
import { User } from '../models/user.entity.js';
import { ApplicationStatus, WorkVisaApplication } from '../models/application.entity.js';
import { Payment, PaymentStatus } from '../models/payment.entity.js';
import { AuthRequest, adminMiddleware, authMiddleware, superAdminMiddleware } from '../middlewares/auth.middleware.js';
import { lockApplicant } from '../services/application-rules.js';
import { GlobalSettings } from '../models/global-settings.entity.js';
import { GlobalSettingsChange } from '../models/global-settings-change.entity.js';
import { UserRole } from '../models/user.entity.js';
import { ApplicationAuditEvent } from '../models/application-audit-event.entity.js';
import { ApplicationNote } from '../models/application-note.entity.js';
import { ProfileAssessment } from '../models/profile-assessment.entity.js';
import { recordAudit } from '../services/audit.service.js';
import {
  notifyAccountAccessChanged,
  notifyApplicationStatusChanged
} from '../services/notification-email.service.js';

const router = Router();
const adminApplicationPageSize = 10;
const adminUserPageSize = 10;
const adminAuditPageSize = 50;
const adminAccountingPageSize = 10;
const auditActions = new Set([
  'user_role_changed',
  'user_access_blocked',
  'user_access_unblocked',
  'application_status_changed',
  'application_assignee_changed',
  'internal_note_added',
  'site_settings_updated',
  'application_price_changed',
  'appointment_scheduled',
  'requirement_created',
  'requirement_updated'
]);
router.use(authMiddleware, adminMiddleware);

router.use('/settings', superAdminMiddleware);
router.use('/audit', superAdminMiddleware);

router.get('/users', superAdminMiddleware, async (req, res) => {
  const rawPage = req.query.page;
  const page = rawPage === undefined ? 1 : typeof rawPage === 'string' ? Number(rawPage) : Number.NaN;
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const role = typeof req.query.role === 'string' ? req.query.role : '';
  if (!Number.isSafeInteger(page) || page < 1) {
    return res.status(400).json({ error: 'Page must be a positive integer' });
  }
  if (search.length > 100) return res.status(400).json({ error: 'Search must not exceed 100 characters' });
  if (role && role !== 'administrators') return res.status(400).json({ error: 'Unsupported user filter' });
  const query = AppDataSource.getRepository(User).createQueryBuilder('user')
    .select([
      'user.id', 'user.username', 'user.email', 'user.role',
      'user.languagePreference', 'user.emailVerified', 'user.accessBlocked', 'user.createdAt'
    ])
    .orderBy('user.createdAt', 'DESC')
    .addOrderBy('user.id', 'DESC');
  if (search) query.where('(user.username LIKE :search OR user.email LIKE :search)', { search: `%${search}%` });
  if (role === 'administrators') {
    query.andWhere('user.role IN (:...roles)', { roles: [UserRole.ADMIN, UserRole.SUPERADMIN] });
  }
  const total = await query.clone().getCount();
  const users = await query.skip((page - 1) * adminUserPageSize).take(adminUserPageSize).getMany();
  return res.json({
    items: users.map(({ password, ...user }) => user),
    total,
    page,
    pageSize: adminUserPageSize,
    totalPages: Math.ceil(total / adminUserPageSize)
  });
});

router.get('/users/:id', async (req, res) => {
  const user = await AppDataSource.getRepository(User).findOne({
    where: { id: String(req.params.id) },
    select: {
      id: true,
      username: true,
      email: true,
      role: true,
      languagePreference: true,
      emailVerified: true,
      accessBlocked: true,
      createdAt: true,
      updatedAt: true
    }
  });
  if (!user) return res.status(404).json({ error: 'User not found' });

  const [applications, payments, assessments] = await Promise.all([
    AppDataSource.getRepository(WorkVisaApplication).createQueryBuilder('application')
      .select([
        'application.id', 'application.applicationNumber', 'application.status', 'application.type',
        'application.destination', 'application.program', 'application.assignedLawyer',
        'application.formData', 'application.createdAt', 'application.updatedAt'
      ])
      .where('BINARY application.userId = BINARY :userId', { userId: user.id })
      .orderBy('application.createdAt', 'DESC')
      .getMany(),
    AppDataSource.getRepository(Payment).createQueryBuilder('payment')
      .select([
        'payment.id', 'payment.applicationId', 'payment.provider', 'payment.status', 'payment.amount',
        'payment.refundedAmount', 'payment.currency', 'payment.providerReference',
        'payment.createdAt', 'payment.paidAt'
      ])
      .where('BINARY payment.userId = BINARY :userId', { userId: user.id })
      .orderBy('payment.createdAt', 'DESC')
      .getMany(),
    AppDataSource.getRepository(ProfileAssessment).find({
      where: { userId: user.id },
      order: { updatedAt: 'DESC' }
    })
  ]);
  return res.json({
    ...user,
    applications,
    payments,
    assessments
  });
});

router.patch('/users/:id/role', superAdminMiddleware, async (req: AuthRequest, res) => {
  const role = req.body?.role;
  if (role !== UserRole.USER && role !== UserRole.ADMIN) {
    return res.status(400).json({ error: 'Role must be user or admin' });
  }
  const result = await AppDataSource.transaction(async manager => {
    const repository = manager.getRepository(User);
    const user = await repository.findOne({
      where: { id: String(req.params.id) },
      lock: { mode: 'pessimistic_write' }
    });
    if (!user) return { kind: 'not-found' as const };
    if (user.role === UserRole.SUPERADMIN) return { kind: 'protected' as const };
    if (user.accessBlocked && role === UserRole.ADMIN) return { kind: 'blocked' as const };
    const previousRole = user.role;
    if (previousRole === role) return { kind: 'unchanged' as const, user };
    user.role = role;
    user.tokenVersion += 1;
    await repository.save(user);
    await recordAudit(manager, {
      actorId: req.auth!.sub,
      action: 'user_role_changed',
      entityType: 'user',
      entityId: user.id,
      details: { previousRole, newRole: role }
    });
    return { kind: 'updated' as const, user };
  });
  if (result.kind === 'not-found') return res.status(404).json({ error: 'User not found' });
  if (result.kind === 'protected') return res.status(409).json({ error: 'Super administrator roles cannot be changed here' });
  if (result.kind === 'blocked') return res.status(409).json({ error: 'Unblock the account before granting administrator access' });
  const { password, ...user } = result.user;
  return res.json(user);
});

router.patch('/users/:id/access', superAdminMiddleware, async (req: AuthRequest, res) => {
  if (typeof req.body?.blocked !== 'boolean') {
    return res.status(400).json({ error: 'Blocked must be a boolean' });
  }
  const result = await AppDataSource.transaction(async manager => {
    const repository = manager.getRepository(User);
    const user = await repository.findOne({
      where: { id: String(req.params.id) },
      lock: { mode: 'pessimistic_write' }
    });
    if (!user) return { kind: 'not-found' as const };
    if (user.role !== UserRole.USER) return { kind: 'protected' as const };
    if (user.accessBlocked === req.body.blocked) return { kind: 'unchanged' as const, user };
    user.accessBlocked = req.body.blocked;
    user.tokenVersion += 1;
    await repository.save(user);
    await recordAudit(manager, {
      actorId: req.auth!.sub,
      action: user.accessBlocked ? 'user_access_blocked' : 'user_access_unblocked',
      entityType: 'user',
      entityId: user.id,
      details: { accessBlocked: user.accessBlocked }
    });
    return { kind: 'updated' as const, user };
  });
  if (result.kind === 'not-found') return res.status(404).json({ error: 'User not found' });
  if (result.kind === 'protected') return res.status(409).json({ error: 'Administrator accounts cannot be blocked here' });
  if (result.kind === 'updated') {
    notifyAccountAccessChanged({
      email: result.user.email,
      languagePreference: result.user.languagePreference,
      blocked: result.user.accessBlocked
    });
  }
  const { password, ...user } = result.user;
  return res.json(user);
});

router.get('/audit', async (req, res) => {
  const page = req.query.page === undefined ? 1 : Number(req.query.page);
  const readFilter = (value: unknown): string | null =>
    value === undefined ? '' : typeof value === 'string' ? value.trim() : null;
  const applicationId = readFilter(req.query.applicationId);
  const action = readFilter(req.query.action);
  const actorUsername = readFilter(req.query.actorUsername);
  const dateFrom = readFilter(req.query.dateFrom);
  const dateTo = readFilter(req.query.dateTo);
  const isValidDate = (value: string): boolean => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
  };
  if (
    !Number.isSafeInteger(page) || page < 1 ||
    applicationId === null || applicationId.length > 36 ||
    action === null || (action !== '' && !auditActions.has(action)) ||
    actorUsername === null || actorUsername.length > 100 ||
    dateFrom === null || (dateFrom !== '' && !isValidDate(dateFrom)) ||
    dateTo === null || (dateTo !== '' && !isValidDate(dateTo)) ||
    (dateFrom !== '' && dateTo !== '' && dateFrom > dateTo)
  ) {
    return res.status(400).json({ error: 'Invalid audit query' });
  }
  const query = AppDataSource.getRepository(ApplicationAuditEvent).createQueryBuilder('event')
    .leftJoin(User, 'actor', 'BINARY actor.id = BINARY event.actorId')
    .select([
      'event.id AS id', 'event.applicationId AS applicationId', 'event.actorId AS actorId',
      'event.action AS action', 'event.entityType AS entityType', 'event.entityId AS entityId',
      'event.details AS details', 'event.visibleToApplicant AS visibleToApplicant',
      'event.createdAt AS createdAt', 'actor.username AS actorUsername'
    ])
    .where('1 = 1')
    .orderBy('event.createdAt', 'DESC')
    .addOrderBy('event.id', 'DESC');
  if (applicationId) query.andWhere('event.applicationId = :applicationId', { applicationId });
  if (action) query.andWhere('event.action = :action', { action });
  if (actorUsername) {
    query.andWhere('actor.username LIKE :actorUsername', { actorUsername: `%${actorUsername}%` });
  }
  if (dateFrom) query.andWhere('event.createdAt >= :dateFrom', { dateFrom: `${dateFrom} 00:00:00` });
  if (dateTo) query.andWhere('event.createdAt < DATE_ADD(:dateTo, INTERVAL 1 DAY)', { dateTo });
  const total = await query.clone().getCount();
  const items = await query.offset((page - 1) * adminAuditPageSize).limit(adminAuditPageSize).getRawMany();
  return res.json({
    items,
    page,
    pageSize: adminAuditPageSize,
    total,
    totalPages: Math.ceil(total / adminAuditPageSize)
  });
});

router.get('/applications', async (_req, res) => {
  const rawPage = _req.query.page;
  if (rawPage !== undefined && typeof rawPage !== 'string') {
    return res.status(400).json({ error: 'Page must be a positive integer' });
  }
  const page = rawPage === undefined ? 1 : Number(rawPage);
  if (!Number.isSafeInteger(page) || page < 1) {
    return res.status(400).json({ error: 'Page must be a positive integer' });
  }
  const status = typeof _req.query.status === 'string' ? _req.query.status : undefined;
  if (_req.query.paymentStatus !== undefined && typeof _req.query.paymentStatus !== 'string') {
    return res.status(400).json({ error: 'Invalid payment status filter' });
  }
  const paymentStatus = typeof _req.query.paymentStatus === 'string' ? _req.query.paymentStatus : undefined;
  const paymentStatuses = new Set<string>([...Object.values(PaymentStatus), 'none']);
  if (paymentStatus !== undefined && paymentStatus !== 'all' && !paymentStatuses.has(paymentStatus)) {
    return res.status(400).json({ error: 'Invalid payment status filter' });
  }
  const search = typeof _req.query.search === 'string' ? _req.query.search.trim() : '';
  const query = AppDataSource.getRepository(WorkVisaApplication)
    .createQueryBuilder('application')
    .leftJoin(User, 'user', 'BINARY user.id = BINARY application.userId')
    .where('application.userId IS NOT NULL')
    .select('application')
    .addSelect('user.username', 'username')
    .addSelect('user.email', 'email')
    .addSelect(subQuery => subQuery.select('payment.status').from(Payment, 'payment')
      .where('BINARY payment.applicationId = BINARY application.id')
      .orderBy('payment.createdAt', 'DESC').addOrderBy('payment.id', 'DESC').limit(1), 'paymentStatus')
    .addSelect(subQuery => subQuery.select('payment.amount').from(Payment, 'payment')
      .where('BINARY payment.applicationId = BINARY application.id')
      .orderBy('payment.createdAt', 'DESC').addOrderBy('payment.id', 'DESC').limit(1), 'paymentAmount')
    .addSelect(subQuery => subQuery.select('payment.currency').from(Payment, 'payment')
      .where('BINARY payment.applicationId = BINARY application.id')
      .orderBy('payment.createdAt', 'DESC').addOrderBy('payment.id', 'DESC').limit(1), 'paymentCurrency')
    .addSelect(subQuery => subQuery.select('payment.createdAt').from(Payment, 'payment')
      .where('BINARY payment.applicationId = BINARY application.id')
      .orderBy('payment.createdAt', 'DESC').addOrderBy('payment.id', 'DESC').limit(1), 'paymentCreatedAt')
    .orderBy('application.createdAt', 'DESC')
    .addOrderBy('application.id', 'DESC');
  if (status) query.andWhere('application.status = :status', { status });
  if (paymentStatus && paymentStatus !== 'all') {
    const latestPaymentStatus = `(SELECT payment.status FROM payments payment
      WHERE BINARY payment.applicationId = BINARY application.id
      ORDER BY payment.createdAt DESC, payment.id DESC LIMIT 1)`;
    if (paymentStatus === 'none') {
      query.andWhere(`${latestPaymentStatus} IS NULL`);
    } else if (paymentStatus === PaymentStatus.PENDING) {
      query.andWhere(`(${latestPaymentStatus} = :paymentStatus OR
        (${latestPaymentStatus} IS NULL AND application.status = :pendingPaymentApplicationStatus))`, {
        paymentStatus,
        pendingPaymentApplicationStatus: ApplicationStatus.PENDING_PAYMENT
      });
    } else {
      query.andWhere(`${latestPaymentStatus} = :paymentStatus`, { paymentStatus });
    }
  }
  if (search) {
    query.andWhere('(application.applicationNumber LIKE :search OR user.username LIKE :search OR user.email LIKE :search)', {
      search: `%${search}%`
    });
  }
  const total = await query.clone().getCount();
  const totalPages = Math.ceil(total / adminApplicationPageSize);
  if (page > totalPages && totalPages > 0) {
    return res.json({ items: [], total, page, pageSize: adminApplicationPageSize, totalPages });
  }
  const { entities, raw } = await query
    .skip((page - 1) * adminApplicationPageSize)
    .take(adminApplicationPageSize)
    .getRawAndEntities()
  const items = entities.map((application, index) => ({
      ...application,
      applicant: { username: raw[index]?.username, email: raw[index]?.email },
      paymentStatus: raw[index]?.paymentStatus ?? null,
      paymentAmount: raw[index]?.paymentAmount === null || raw[index]?.paymentAmount === undefined
        ? null : Number(raw[index].paymentAmount),
      paymentCurrency: raw[index]?.paymentCurrency ?? null,
      paymentCreatedAt: raw[index]?.paymentCreatedAt ?? null
    }));
  return res.json({ items, total, page, pageSize: adminApplicationPageSize, totalPages });
});

router.get('/applications/:id/data', async (req, res) => {
  const application = await AppDataSource.getRepository(WorkVisaApplication).findOne({
    where: { id: String(req.params.id) }
  });
  if (!application) return res.status(404).json({ error: 'Application not found' });

  const sourceAssessment = application.sourceAssessmentId && application.userId
    ? await AppDataSource.getRepository(ProfileAssessment).findOne({
      where: { id: application.sourceAssessmentId, userId: application.userId }
    })
    : null;
  return res.json({
    formData: application.formData || {},
    sourceAssessment: sourceAssessment ? {
      destination: sourceAssessment.destination,
      region: sourceAssessment.region,
      program: sourceAssessment.program,
      profession: sourceAssessment.profession,
      education: sourceAssessment.education,
      experience: sourceAssessment.experience,
      offer: sourceAssessment.offer,
      language: sourceAssessment.language
    } : null
  });
});

router.patch('/applications/:id/status', async (req: AuthRequest, res) => {
  const allowedStatuses = [
    ApplicationStatus.IN_REVIEW,
    ApplicationStatus.NEEDS_ATTENTION,
    ApplicationStatus.APPROVED,
    ApplicationStatus.REJECTED
  ];
  if (!allowedStatuses.includes(req.body.status)) {
    return res.status(400).json({ error: 'Invalid administrative status' });
  }
  const result = await AppDataSource.transaction(async manager => {
    const repository = manager.getRepository(WorkVisaApplication);
    const target = await repository.findOne({ where: { id: String(req.params.id) } });
    if (!target?.userId || !await lockApplicant(manager, target.userId)) return { kind: 'not-found' as const };
    const application = await repository.findOne({
      where: { id: String(req.params.id) },
      lock: { mode: 'pessimistic_write' }
    });
    if (!application?.userId || application.userId !== target.userId) return { kind: 'not-found' as const };
    if (![ApplicationStatus.PENDING, ApplicationStatus.PROCESSED, ApplicationStatus.IN_REVIEW,
      ApplicationStatus.NEEDS_ATTENTION,
      ApplicationStatus.APPROVED, ApplicationStatus.REJECTED].includes(application.status)) {
      return { kind: 'awaiting-payment' as const };
    }
    const previousStatus = application.status;
    application.status = req.body.status;
    const saved = await repository.save(application);
    if (previousStatus !== saved.status) {
      await recordAudit(manager, {
        applicationId: saved.id,
        actorId: req.auth!.sub,
        action: 'application_status_changed',
        entityType: 'application',
        entityId: saved.id,
        details: { previousStatus, newStatus: saved.status },
        visibleToApplicant: true
      });
    }
    return { kind: 'updated' as const, application: saved, statusChanged: previousStatus !== saved.status };
  });
  if (result.kind === 'not-found') return res.status(404).json({ error: 'Application not found' });
  if (result.kind === 'awaiting-payment') {
    return res.status(409).json({ error: 'The application must be paid before administrative review' });
  }
  if (result.statusChanged && result.application.userId) {
    notifyApplicationStatusChanged({
      userId: result.application.userId,
      applicationNumber: result.application.applicationNumber,
      status: result.application.status
    });
  }
  return res.json(result.application);
});

router.patch('/applications/:id/assignee', async (req: AuthRequest, res) => {
  const assignedLawyer = typeof req.body.assignedLawyer === 'string' ? req.body.assignedLawyer.trim() : '';
  if (assignedLawyer.length > 255) return res.status(400).json({ error: 'Assignee name is too long' });
  const application = await AppDataSource.transaction(async manager => {
    const repository = manager.getRepository(WorkVisaApplication);
    const target = await repository.findOne({ where: { id: String(req.params.id) } });
    if (!target?.userId) return null;
    const previousAssignee = target.assignedLawyer;
    target.assignedLawyer = assignedLawyer || null;
    const saved = await repository.save(target);
    if (previousAssignee !== saved.assignedLawyer) {
      await recordAudit(manager, {
        applicationId: saved.id,
        actorId: req.auth!.sub,
        action: 'application_assignee_changed',
        entityType: 'application',
        entityId: saved.id,
        details: { previousAssignee, newAssignee: saved.assignedLawyer }
      });
    }
    return saved;
  });
  if (!application) return res.status(404).json({ error: 'Application not found' });
  return res.json(application);
});

router.get('/applications/:id/internal-notes', async (_req, res) => {
  const applicationId = String(_req.params.id);
  if (!await AppDataSource.getRepository(WorkVisaApplication).exist({ where: { id: applicationId } })) {
    return res.status(404).json({ error: 'Application not found' });
  }
  const notes = await AppDataSource.getRepository(ApplicationNote).find({
    where: { applicationId },
    order: { createdAt: 'ASC' }
  });
  return res.json(notes);
});

router.post('/applications/:id/internal-notes', async (req: AuthRequest, res) => {
  const applicationId = String(req.params.id);
  const note = typeof req.body?.note === 'string' ? req.body.note.trim() : '';
  if (!note || note.length > 5000) {
    return res.status(400).json({ error: 'Internal note must contain 1 to 5000 characters' });
  }
  const saved = await AppDataSource.transaction(async manager => {
    const applicationExists = await manager.getRepository(WorkVisaApplication).exist({ where: { id: applicationId } });
    if (!applicationExists) return null;
    const repository = manager.getRepository(ApplicationNote);
    const internalNote = await repository.save(repository.create({
      applicationId,
      authorId: req.auth!.sub,
      note
    }));
    await recordAudit(manager, {
      applicationId,
      actorId: req.auth!.sub,
      action: 'internal_note_added',
      entityType: 'internal_note',
      entityId: internalNote.id
    });
    return internalNote;
  });
  if (!saved) return res.status(404).json({ error: 'Application not found' });
  return res.status(201).json(saved);
});

router.get('/settings', async (_req, res) => {
  const settings = await AppDataSource.getRepository(GlobalSettings).findOneBy({ id: 'global' });
  if (!settings) return res.status(503).json({ error: 'Global settings have not been initialized' });
  const changes = await AppDataSource.getRepository(GlobalSettingsChange).createQueryBuilder('change')
    .leftJoin(User, 'user', 'BINARY user.id = BINARY change.changedBy')
    .select('change.id', 'id')
    .addSelect('change.previousPriceCents', 'previousPriceCents')
    .addSelect('change.newPriceCents', 'newPriceCents')
    .addSelect('change.createdAt', 'createdAt')
    .addSelect('user.username', 'username')
    .orderBy('change.createdAt', 'DESC')
    .limit(20)
    .getRawMany();
  return res.json({
    applicationPriceCents: settings.applicationPriceCents,
    currency: settings.currency,
    projectName: settings.projectName,
    address: settings.address,
    phone: settings.phone,
    updatedAt: settings.updatedAt,
    changes
  });
});

router.patch('/settings/site', async (req: AuthRequest, res) => {
  const { projectName, address, phone } = req.body ?? {};
  if (typeof projectName !== 'string' || !projectName.trim() || projectName.trim().length > 100) {
    return res.status(400).json({ error: 'Project name must contain 1 to 100 characters' });
  }
  if (typeof address !== 'string' || address.trim().length > 255) {
    return res.status(400).json({ error: 'Address must contain no more than 255 characters' });
  }
  if (typeof phone !== 'string' || phone.trim().length > 32) {
    return res.status(400).json({ error: 'Phone must contain no more than 32 characters' });
  }
  const updated = await AppDataSource.transaction(async manager => {
    const repository = manager.getRepository(GlobalSettings);
    const settings = await repository.findOne({
      where: { id: 'global' },
      lock: { mode: 'pessimistic_write' }
    });
    if (!settings) return null;
    const changedFields = [
      settings.projectName !== projectName.trim() ? 'projectName' : null,
      settings.address !== address.trim() ? 'address' : null,
      settings.phone !== phone.trim() ? 'phone' : null
    ].filter((field): field is string => !!field);
    settings.projectName = projectName.trim();
    settings.address = address.trim();
    settings.phone = phone.trim();
    settings.updatedBy = req.auth!.sub;
    const saved = await repository.save(settings);
    if (changedFields.length) {
      await recordAudit(manager, {
        actorId: req.auth!.sub,
        action: 'site_settings_updated',
        entityType: 'global_settings',
        entityId: 'global',
        details: { changedFields }
      });
    }
    return {
      projectName: saved.projectName,
      address: saved.address,
      phone: saved.phone,
      updatedAt: saved.updatedAt
    };
  });
  if (!updated) return res.status(503).json({ error: 'Global settings have not been initialized' });
  return res.json(updated);
});

router.patch('/settings/payment', async (req: AuthRequest, res) => {
  const amountCents = req.body?.applicationPriceCents;
  if (!Number.isSafeInteger(amountCents) || amountCents < 1 || amountCents > 99_999_999) {
    return res.status(400).json({ error: 'Price must be a positive amount no greater than USD 999,999.99' });
  }
  const result = await AppDataSource.transaction(async manager => {
    const settingsRepository = manager.getRepository(GlobalSettings);
    const settings = await settingsRepository.findOne({
      where: { id: 'global' },
      lock: { mode: 'pessimistic_write' }
    });
    if (!settings) return { kind: 'missing' as const };
    let changeId: string | null = null;
    if (settings.applicationPriceCents !== amountCents) {
      const previousPriceCents = settings.applicationPriceCents;
      settings.applicationPriceCents = amountCents;
      settings.updatedBy = req.auth!.sub;
      await settingsRepository.save(settings);
      const change = await manager.getRepository(GlobalSettingsChange).save({
        changedBy: req.auth!.sub,
        previousPriceCents,
        newPriceCents: amountCents
      });
      changeId = change.id;
      await recordAudit(manager, {
        actorId: req.auth!.sub,
        action: 'application_price_changed',
        entityType: 'global_settings',
        entityId: 'global',
        details: { previousPriceCents, newPriceCents: amountCents }
      });
    }
    return { kind: 'updated' as const, settings, changeId };
  });
  if (result.kind === 'missing') return res.status(503).json({ error: 'Global settings have not been initialized' });
  return res.json({
    applicationPriceCents: result.settings.applicationPriceCents,
    currency: result.settings.currency,
    updatedAt: result.settings.updatedAt,
    changeId: result.changeId
  });
});

router.get('/dashboard', async (_req, res) => {
  const repository = AppDataSource.getRepository(WorkVisaApplication);
  const distribution = (expression: string, useSourceAssessment = false) => {
    const query = repository.createQueryBuilder('application');
    if (useSourceAssessment) {
      query.leftJoin(ProfileAssessment, 'assessment',
        'BINARY assessment.id = BINARY application.sourceAssessmentId AND BINARY assessment.userId = BINARY application.userId');
    }
    return query
    .select(expression, 'label')
    .addSelect('COUNT(application.id)', 'value')
    .where('application.userId IS NOT NULL')
    .andWhere(`${expression} IS NOT NULL`)
    .groupBy('label')
    .orderBy('value', 'DESC')
    .addOrderBy('label', 'ASC')
    .limit(6)
    .getRawMany<{ label: string; value: string | number }>()
    .then(rows => rows.map(row => ({ label: row.label, value: Number(row.value) })));
  };
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  monthStart.setMonth(monthStart.getMonth() - 5);
  const [
    total, draft, pending, processed, inReview, approved, rejected, cancelled,
    applicationsByDestination, applicationsByProgram, applicantsByProfession,
    applicantsByNationality, applicantsByEducation, applicantsByEmploymentType,
    monthlyRows, experienceRows, paymentStatusRows, monthlyPaymentRows,
    totalAssessments, completedAssessments
  ] = await Promise.all([
    repository.createQueryBuilder('application').where('application.userId IS NOT NULL').getCount(),
    repository.count({ where: { userId: Not(IsNull()), status: ApplicationStatus.DRAFT } }),
    repository.count({ where: { userId: Not(IsNull()), status: ApplicationStatus.PENDING_PAYMENT } }),
    repository.createQueryBuilder('application')
      .where('application.userId IS NOT NULL')
      .andWhere('application.status IN (:...statuses)', {
        statuses: [ApplicationStatus.PENDING, ApplicationStatus.PROCESSED]
      })
      .getCount(),
    repository.createQueryBuilder('application')
      .where('application.userId IS NOT NULL')
      .andWhere('application.status IN (:...statuses)', {
        statuses: [ApplicationStatus.IN_REVIEW, ApplicationStatus.NEEDS_ATTENTION]
      })
      .getCount(),
    repository.count({ where: { userId: Not(IsNull()), status: ApplicationStatus.APPROVED } }),
    repository.count({ where: { userId: Not(IsNull()), status: ApplicationStatus.REJECTED } }),
    repository.count({ where: { userId: Not(IsNull()), status: ApplicationStatus.CANCELLED } }),
    distribution("NULLIF(TRIM(application.destination), '')"),
    distribution("NULLIF(TRIM(application.program), '')"),
    distribution("COALESCE(NULLIF(TRIM(JSON_UNQUOTE(JSON_EXTRACT(application.formData, '$.sector'))), ''), NULLIF(TRIM(assessment.profession), ''))", true),
    distribution("NULLIF(TRIM(JSON_UNQUOTE(JSON_EXTRACT(application.formData, '$.nationality'))), '')"),
    distribution("COALESCE(NULLIF(TRIM(JSON_UNQUOTE(JSON_EXTRACT(application.formData, '$.education'))), ''), NULLIF(TRIM(assessment.education), ''))", true),
    distribution("NULLIF(TRIM(JSON_UNQUOTE(JSON_EXTRACT(application.formData, '$.employmentType'))), '')"),
    repository.createQueryBuilder('application')
      .select("DATE_FORMAT(application.createdAt, '%Y-%m')", 'month')
      .addSelect('COUNT(application.id)', 'value')
      .where('application.userId IS NOT NULL')
      .andWhere('application.createdAt >= :monthStart', { monthStart })
      .groupBy('month')
      .orderBy('month', 'ASC')
      .getRawMany<{ month: string; value: string | number }>(),
    repository.createQueryBuilder('application')
      .leftJoin(ProfileAssessment, 'assessment',
        'BINARY assessment.id = BINARY application.sourceAssessmentId AND BINARY assessment.userId = BINARY application.userId')
      .select("COALESCE(CAST(JSON_UNQUOTE(JSON_EXTRACT(application.formData, '$.experience')) AS SIGNED), assessment.experience)", 'years')
      .where('application.userId IS NOT NULL')
      .getRawMany<{ years: string | number | null }>(),
    AppDataSource.getRepository(Payment).createQueryBuilder('payment')
      .select('payment.status', 'status')
      .addSelect('payment.currency', 'currency')
      .addSelect('COUNT(payment.id)', 'count')
      .addSelect('SUM(payment.amount)', 'amount')
      .addSelect('SUM(payment.refundedAmount)', 'refundedAmount')
      .groupBy('payment.status')
      .addGroupBy('payment.currency')
      .getRawMany<{ status: string; currency: string; count: string | number; amount: string | number; refundedAmount: string | number }>(),
    AppDataSource.getRepository(Payment).createQueryBuilder('payment')
      .select("DATE_FORMAT(COALESCE(payment.paidAt, payment.createdAt), '%Y-%m')", 'month')
      .addSelect('COUNT(payment.id)', 'paidCount')
      .addSelect('SUM(payment.amount - payment.refundedAmount)', 'netAmount')
      .where(`payment.status IN ('${PaymentStatus.PAID}', '${PaymentStatus.REFUNDED}')`)
      .andWhere('COALESCE(payment.paidAt, payment.createdAt) >= :monthStart', { monthStart })
      .groupBy('month')
      .orderBy('month', 'ASC')
      .getRawMany<{ month: string; paidCount: string | number; netAmount: string | number }>(),
    AppDataSource.getRepository(ProfileAssessment).count(),
    AppDataSource.getRepository(ProfileAssessment).count({ where: { completed: true } })
  ]);

  const experienceBuckets = [
    { label: '0-2', value: 0 },
    { label: '3-5', value: 0 },
    { label: '6-10', value: 0 },
    { label: '10+', value: 0 }
  ];
  for (const row of experienceRows) {
    if (row.years === null || row.years === undefined || row.years === '') continue;
    const years = Number(row.years);
    if (!Number.isFinite(years) || years < 0) continue;
    if (years <= 2) experienceBuckets[0].value += 1;
    else if (years <= 5) experienceBuckets[1].value += 1;
    else if (years <= 10) experienceBuckets[2].value += 1;
    else experienceBuckets[3].value += 1;
  }

  const paymentCounts = { paid: 0, pending: 0, failed: 0, refunded: 0 };
  const currencyTotalsMap = new Map<string, { currency: string; paidCount: number; grossAmount: number; refundedAmount: number; netAmount: number }>();
  for (const row of paymentStatusRows) {
    const count = Number(row.count || 0);
    const amount = Number(row.amount || 0);
    const refunded = Number(row.refundedAmount || 0);
    const currency = String(row.currency || 'usd').toLowerCase();
    if (row.status === PaymentStatus.PAID) paymentCounts.paid += count;
    else if (row.status === PaymentStatus.PENDING) paymentCounts.pending += count;
    else if (row.status === PaymentStatus.FAILED) paymentCounts.failed += count;
    else if (row.status === PaymentStatus.REFUNDED) paymentCounts.refunded += count;

    if (row.status === PaymentStatus.PAID || row.status === PaymentStatus.REFUNDED) {
      const existing = currencyTotalsMap.get(currency) || {
        currency,
        paidCount: 0,
        grossAmount: 0,
        refundedAmount: 0,
        netAmount: 0
      };
      existing.paidCount += count;
      existing.grossAmount += amount;
      existing.refundedAmount += refunded;
      existing.netAmount += amount - refunded;
      currencyTotalsMap.set(currency, existing);
    }
  }

  const monthlyCounts = new Map(monthlyRows.map(row => [row.month, Number(row.value)]));
  const monthlyPayments = new Map(monthlyPaymentRows.map(row => [row.month, {
    paidCount: Number(row.paidCount || 0),
    netAmount: Number(row.netAmount || 0)
  }]));
  const applicationsByMonth = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(monthStart.getFullYear(), monthStart.getMonth() + index, 1);
    const label = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    const payment = monthlyPayments.get(label) || { paidCount: 0, netAmount: 0 };
    return {
      label,
      value: monthlyCounts.get(label) || 0,
      paidCount: payment.paidCount,
      revenueCents: payment.netAmount
    };
  });
  return res.json({
    total, draft, pending, processed, inReview, approved, rejected, cancelled,
    applicationsByDestination, applicationsByProgram, applicantsByProfession,
    applicantsByNationality, applicantsByEducation, applicantsByEmploymentType,
    applicantsByExperience: experienceBuckets,
    applicationsByMonth,
    paymentsSummary: {
      ...paymentCounts,
      byCurrency: Array.from(currencyTotalsMap.values())
    },
    assessmentsSummary: {
      total: totalAssessments,
      completed: completedAssessments
    }
  });
});

router.get('/accounting', async (_req, res) => {
  const rawPage = _req.query.page;
  const page = rawPage === undefined ? 1 : typeof rawPage === 'string' ? Number(rawPage) : Number.NaN;
  if (!Number.isSafeInteger(page) || page < 1) {
    return res.status(400).json({ error: 'Page must be a positive integer' });
  }
  const dateFrom = typeof _req.query.dateFrom === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(_req.query.dateFrom)
    ? _req.query.dateFrom : '';
  const dateTo = typeof _req.query.dateTo === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(_req.query.dateTo)
    ? _req.query.dateTo : '';
  if (dateFrom && dateTo && dateFrom > dateTo) {
    return res.status(400).json({ error: 'Date from must be before date to' });
  }
  const status = typeof _req.query.status === 'string' ? _req.query.status.trim().toLowerCase() : '';
  const provider = typeof _req.query.provider === 'string' ? _req.query.provider.trim().toLowerCase() : '';
  const search = typeof _req.query.search === 'string' ? _req.query.search.trim() : '';
  const allowedStatuses = new Set(['pending', 'paid', 'failed', 'refunded']);
  const allowedProviders = new Set(['azul', 'mock', 'legacy']);
  if (status && status !== 'all' && !allowedStatuses.has(status)) {
    return res.status(400).json({ error: 'Invalid payment status' });
  }
  if (provider && provider !== 'all' && !allowedProviders.has(provider)) {
    return res.status(400).json({ error: 'Invalid payment provider' });
  }

  const payments = AppDataSource.getRepository(Payment);
  const applyFilters = (query: SelectQueryBuilder<Payment>) => {
    if (dateFrom) query.andWhere('payment.createdAt >= :dateFrom', { dateFrom: `${dateFrom} 00:00:00` });
    if (dateTo) query.andWhere('payment.createdAt <= :dateTo', { dateTo: `${dateTo} 23:59:59` });
    if (status && status !== 'all') query.andWhere('payment.status = :status', { status });
    if (provider && provider !== 'all') query.andWhere('payment.provider = :provider', { provider });
    if (search) {
      query.leftJoin(WorkVisaApplication, 'applicationFilter', 'BINARY applicationFilter.id = BINARY payment.applicationId');
      query.leftJoin(User, 'userFilter', 'BINARY userFilter.id = BINARY payment.userId');
      query.andWhere(
        '(applicationFilter.applicationNumber LIKE :search OR userFilter.username LIKE :search OR userFilter.email LIKE :search OR payment.providerReference LIKE :search)',
        { search: `%${search}%` }
      );
    }
    return query;
  };
  const totalsQuery = applyFilters(payments.createQueryBuilder('payment')
    .select('payment.currency', 'currency')
    .addSelect('payment.provider', 'provider')
    .addSelect('payment.environment', 'environment')
    .addSelect(
      `SUM(CASE WHEN payment.status IN ('${PaymentStatus.PAID}', '${PaymentStatus.REFUNDED}') THEN 1 ELSE 0 END)`,
      'paidCount'
    )
    .addSelect(
      `SUM(CASE WHEN payment.status IN ('${PaymentStatus.PAID}', '${PaymentStatus.REFUNDED}') THEN payment.amount ELSE 0 END)`,
      'grossAmount'
    )
    .addSelect('SUM(payment.refundedAmount)', 'refundedAmount')
    .addSelect(
      `SUM(CASE WHEN payment.status = '${PaymentStatus.PENDING}' THEN 1 ELSE 0 END)`,
      'pendingCount'
    )
    .addSelect(
      `SUM(CASE WHEN payment.status = '${PaymentStatus.FAILED}' THEN 1 ELSE 0 END)`,
      'failedCount'
    )
    .groupBy('payment.provider')
    .addGroupBy('payment.environment')
    .addGroupBy('payment.currency'));
  const totals = await totalsQuery.getRawMany();
  const providerTotals = totals.map(total => {
    const grossAmount = Number(total?.grossAmount || 0);
    const refundedAmount = Number(total?.refundedAmount || 0);
    return {
      provider: String(total.provider),
      environment: String(total.environment),
      currency: String(total.currency),
      paidCount: Number(total?.paidCount || 0),
      grossAmount,
      refundedAmount,
      netAmount: grossAmount - refundedAmount,
      pendingCount: Number(total?.pendingCount || 0),
      failedCount: Number(total?.failedCount || 0)
    };
  });
  const filteredPaymentIds = applyFilters(payments.createQueryBuilder('payment').select('payment.id', 'id'));
  const total = await filteredPaymentIds.getCount();
  const recentPaymentsQuery = applyFilters(payments.createQueryBuilder('payment')
    .leftJoin(WorkVisaApplication, 'application', 'BINARY application.id = BINARY payment.applicationId')
    .leftJoin(User, 'user', 'BINARY user.id = BINARY payment.userId')
    .select('payment.id', 'id')
    .addSelect('payment.provider', 'provider')
    .addSelect('payment.status', 'status')
    .addSelect('payment.amount', 'amount')
    .addSelect('payment.refundedAmount', 'refundedAmount')
    .addSelect('payment.currency', 'currency')
    .addSelect('payment.environment', 'environment')
    .addSelect('payment.reportEmailStatus', 'reportEmailStatus')
    .addSelect('payment.providerReference', 'providerReference')
    .addSelect('payment.createdAt', 'createdAt')
    .addSelect('payment.paidAt', 'paidAt')
    .addSelect('application.applicationNumber', 'applicationNumber')
    .addSelect('payment.userId', 'userId')
    .addSelect('user.username', 'username')
    .addSelect('user.email', 'email')
    .orderBy('payment.createdAt', 'DESC')
    .addOrderBy('payment.id', 'DESC'));
  const recentPaymentsRows = await recentPaymentsQuery
    .offset((page - 1) * adminAccountingPageSize)
    .limit(adminAccountingPageSize)
    .getRawMany();
  const recentPayments = recentPaymentsRows;
  return res.json({
    providerTotals,
    recentPayments,
    total,
    page,
    pageSize: adminAccountingPageSize,
    totalPages: Math.ceil(total / adminAccountingPageSize)
  });
});

export default router;
