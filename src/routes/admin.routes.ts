import { Router } from 'express';
import { IsNull, Not } from 'typeorm';
import { AppDataSource } from '../config/database.js';
import { User } from '../models/user.entity.js';
import { ApplicationStatus, WorkVisaApplication } from '../models/application.entity.js';
import { Payment, PaymentStatus } from '../models/payment.entity.js';
import { AuthRequest, adminMiddleware, authMiddleware } from '../middlewares/auth.middleware.js';
import { findBlockingApplication, lockApplicant } from '../services/application-rules.js';
import { GlobalSettings } from '../models/global-settings.entity.js';
import { GlobalSettingsChange } from '../models/global-settings-change.entity.js';

const router = Router();
const adminApplicationPageSize = 10;
router.use(authMiddleware, adminMiddleware);

router.get('/users', async (_req, res) => {
  const users = await AppDataSource.getRepository(User).find({ order: { createdAt: 'DESC' } });
  res.json(users.map(({ password, ...user }) => user));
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
  const search = typeof _req.query.search === 'string' ? _req.query.search.trim() : '';
  const query = AppDataSource.getRepository(WorkVisaApplication)
    .createQueryBuilder('application')
    .leftJoin(User, 'user', 'user.id = application.userId')
    .where('application.userId IS NOT NULL')
    .select('application')
    .addSelect('user.username', 'username')
    .addSelect('user.email', 'email')
    .orderBy('application.createdAt', 'DESC');
  if (status) query.andWhere('application.status = :status', { status });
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
      applicant: { username: raw[index]?.username, email: raw[index]?.email }
    }));
  return res.json({ items, total, page, pageSize: adminApplicationPageSize, totalPages });
});

router.patch('/applications/:id/status', async (req, res) => {
  const allowedStatuses = [ApplicationStatus.IN_REVIEW, ApplicationStatus.APPROVED, ApplicationStatus.REJECTED];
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
      ApplicationStatus.APPROVED, ApplicationStatus.REJECTED].includes(application.status)) {
      return { kind: 'awaiting-payment' as const };
    }
    if (req.body.status !== ApplicationStatus.REJECTED) {
      const duplicate = await findBlockingApplication(
        manager,
        application.userId,
        application.destination,
        application.id
      );
      if (duplicate) return { kind: 'duplicate' as const, duplicate };
    }
    application.status = req.body.status;
    return { kind: 'updated' as const, application: await repository.save(application) };
  });
  if (result.kind === 'not-found') return res.status(404).json({ error: 'Application not found' });
  if (result.kind === 'awaiting-payment') {
    return res.status(409).json({ error: 'The application must be paid before administrative review' });
  }
  if (result.kind === 'duplicate') {
    return res.status(409).json({
      error: 'Another application for this destination is already open or approved',
      existingApplicationNumber: result.duplicate.applicationNumber,
      existingStatus: result.duplicate.status
    });
  }
  return res.json(result.application);
});

router.patch('/applications/:id/assignee', async (req, res) => {
  const assignedLawyer = typeof req.body.assignedLawyer === 'string' ? req.body.assignedLawyer.trim() : '';
  if (assignedLawyer.length > 255) return res.status(400).json({ error: 'Assignee name is too long' });
  const repository = AppDataSource.getRepository(WorkVisaApplication);
  const application = await repository.findOne({ where: { id: String(req.params.id) } });
  if (!application?.userId) return res.status(404).json({ error: 'Application not found' });
  application.assignedLawyer = assignedLawyer || null;
  await repository.save(application);
  return res.json(application);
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
    settings.projectName = projectName.trim();
    settings.address = address.trim();
    settings.phone = phone.trim();
    settings.updatedBy = req.auth!.sub;
    const saved = await repository.save(settings);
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
  const [total, draft, pending, processed, inReview, approved, rejected, cancelled] = await Promise.all([
    repository.createQueryBuilder('application').where('application.userId IS NOT NULL').getCount(),
    repository.count({ where: { userId: Not(IsNull()), status: ApplicationStatus.DRAFT } }),
    repository.count({ where: { userId: Not(IsNull()), status: ApplicationStatus.PENDING_PAYMENT } }),
    repository.createQueryBuilder('application')
      .where('application.userId IS NOT NULL')
      .andWhere('application.status IN (:...statuses)', {
        statuses: [ApplicationStatus.PENDING, ApplicationStatus.PROCESSED]
      })
      .getCount(),
    repository.count({ where: { userId: Not(IsNull()), status: ApplicationStatus.IN_REVIEW } }),
    repository.count({ where: { userId: Not(IsNull()), status: ApplicationStatus.APPROVED } }),
    repository.count({ where: { userId: Not(IsNull()), status: ApplicationStatus.REJECTED } }),
    repository.count({ where: { userId: Not(IsNull()), status: ApplicationStatus.CANCELLED } })
  ]);
  return res.json({ total, draft, pending, processed, inReview, approved, rejected, cancelled });
});

router.get('/accounting', async (_req, res) => {
  const payments = AppDataSource.getRepository(Payment);
  const totals = await payments.createQueryBuilder('payment')
    .select('payment.provider', 'provider')
    .addSelect('payment.currency', 'currency')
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
    .addGroupBy('payment.currency')
    .getRawMany();
  const providerTotals = ['stripe', 'mock'].map(provider => {
    const total = totals.find(item => item.provider === provider && item.currency === 'usd');
    const grossAmount = Number(total?.grossAmount || 0);
    const refundedAmount = Number(total?.refundedAmount || 0);
    return {
      provider,
      currency: 'usd',
      paidCount: Number(total?.paidCount || 0),
      grossAmount,
      refundedAmount,
      netAmount: grossAmount - refundedAmount,
      pendingCount: Number(total?.pendingCount || 0),
      failedCount: Number(total?.failedCount || 0)
    };
  });
  const recentPayments = await payments.createQueryBuilder('payment')
    .leftJoin(WorkVisaApplication, 'application', 'BINARY application.id = BINARY payment.applicationId')
    .leftJoin(User, 'user', 'BINARY user.id = BINARY payment.userId')
    .select('payment.id', 'id')
    .addSelect('payment.provider', 'provider')
    .addSelect('payment.status', 'status')
    .addSelect('payment.amount', 'amount')
    .addSelect('payment.refundedAmount', 'refundedAmount')
    .addSelect('payment.currency', 'currency')
    .addSelect('payment.providerReference', 'providerReference')
    .addSelect('payment.createdAt', 'createdAt')
    .addSelect('payment.paidAt', 'paidAt')
    .addSelect('application.applicationNumber', 'applicationNumber')
    .addSelect('user.username', 'username')
    .addSelect('user.email', 'email')
    .orderBy('payment.createdAt', 'DESC')
    .limit(50)
    .getRawMany();
  return res.json({ providerTotals, recentPayments });
});

export default router;
