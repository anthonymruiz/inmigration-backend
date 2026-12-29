import { Request, Response } from 'express';
import { unlink } from 'node:fs/promises';
import { basename, join } from 'node:path';
import Stripe from 'stripe';
import { AppDataSource } from '../config/database.js';
import { ENV } from '../config/env.js';
import { IsNull } from 'typeorm';
import { AuthRequest } from '../middlewares/auth.middleware.js';
import { ApplicationStatus, WorkVisaApplication } from '../models/application.entity.js';
import { ApplicationDocument } from '../models/application-document.entity.js';
import { ApplicationAppointment } from '../models/application-appointment.entity.js';
import { ApplicationAuditEvent } from '../models/application-audit-event.entity.js';
import { ApplicationMessage } from '../models/application-message.entity.js';
import { ApplicationNote } from '../models/application-note.entity.js';
import { ApplicationRequirement } from '../models/application-requirement.entity.js';
import { Payment, PaymentStatus } from '../models/payment.entity.js';
import { ProfileAssessment } from '../models/profile-assessment.entity.js';
import { stripeClient, validateStripeSession } from '../services/stripe-payment.js';
import { notifyApplicationSubmitted } from '../services/notification-email.service.js';
import {
  findOpenApplication,
  isSupportedProgram,
  isSupportedWorkDestination,
  lockApplicant,
  normalizeDestination
} from '../services/application-rules.js';
import {
  createGuestToken,
  findGuestApplication,
  guestTokenFromRequest,
  hashGuestToken,
  publicApplication
} from '../services/guest-application.js';

function applicationNumber() {
  return `VA-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;
}

function hasText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function dateValue(value: unknown): Date | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
}

async function expireStripeSession(
  stripe: Stripe,
  payment: Payment
): Promise<'closed' | 'paid' | 'in-progress'> {
  let session = await stripe.checkout.sessions.retrieve(payment.stripeSessionId!);
  validateStripeSession(session, payment);
  if (session.payment_status === 'paid') return 'paid';

  if (session.status === 'open') {
    try {
      session = await stripe.checkout.sessions.expire(session.id);
    } catch (error) {
      const latest = await stripe.checkout.sessions.retrieve(session.id);
      validateStripeSession(latest, payment);
      if (
        latest.status !== 'expired'
        && !(latest.status === 'complete' && payment.status === PaymentStatus.FAILED)
      ) throw error;
      session = latest;
    }
  }

  if (session.status === 'expired') return 'closed';
  if (session.status === 'complete' && payment.status === PaymentStatus.FAILED) return 'closed';
  return 'in-progress';
}

function guestDraftData(body: unknown): { destination: string; program: string; formData: Record<string, unknown> } | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const values = body as Record<string, unknown>;
  if (values.destination !== undefined && typeof values.destination !== 'string') return null;
  if (values.program !== undefined && typeof values.program !== 'string') return null;
  if (values.formData !== undefined
    && (!values.formData || typeof values.formData !== 'object' || Array.isArray(values.formData))) return null;
  const destination = typeof values.destination === 'string' ? values.destination.trim() : '';
  const program = typeof values.program === 'string' ? values.program.trim() : '';
  if ((destination && !isSupportedWorkDestination(destination))
    || (program && !isSupportedProgram(destination, program))) return null;
  return {
    destination,
    program,
    formData: values.formData && typeof values.formData === 'object' && !Array.isArray(values.formData)
      ? values.formData as Record<string, unknown>
      : {}
  };
}

export class ApplicationController {
  async createGuest(req: Request, res: Response) {
    const draft = guestDraftData(req.body);
    if (!draft) return res.status(400).json({ error: 'Application details are invalid' });

    const guestToken = createGuestToken();
    const repository = AppDataSource.getRepository(WorkVisaApplication);
    let number = applicationNumber();
    while (await repository.exist({ where: { applicationNumber: number } })) number = applicationNumber();
    const application = await repository.save(repository.create({
      applicationNumber: number,
      userId: null,
      guestTokenHash: hashGuestToken(guestToken),
      status: ApplicationStatus.DRAFT,
      destination: draft.destination,
      program: draft.program,
      formData: draft.formData,
      type: 'work'
    }));
    return res.status(201).json({ ...publicApplication(application), guestToken });
  }

  async getGuest(req: Request, res: Response) {
    const application = await findGuestApplication(String(req.params.id), guestTokenFromRequest(req));
    if (!application) return res.status(404).json({ error: 'Application draft not found' });
    return res.json(publicApplication(application));
  }

  async updateGuest(req: Request, res: Response) {
    const draft = guestDraftData(req.body);
    if (!draft) return res.status(400).json({ error: 'Application details are invalid' });
    const application = await findGuestApplication(String(req.params.id), guestTokenFromRequest(req));
    if (!application) return res.status(404).json({ error: 'Application draft not found' });
    if (application.status !== ApplicationStatus.DRAFT) {
      return res.status(409).json({ error: 'This application draft can no longer be edited' });
    }
    Object.assign(application, draft);
    await AppDataSource.getRepository(WorkVisaApplication).save(application);
    return res.json(publicApplication(application));
  }

  async claimGuest(req: AuthRequest, res: Response) {
    const token = guestTokenFromRequest(req);
    if (!token) return res.status(404).json({ error: 'Application draft not found' });
    const result = await AppDataSource.transaction(async manager => {
      const repository = manager.getRepository(WorkVisaApplication);
      const application = await repository.findOne({
        where: { id: String(req.params.id), userId: IsNull(), guestTokenHash: hashGuestToken(token) },
        lock: { mode: 'pessimistic_write' }
      });
      if (!application) return { kind: 'not-found' as const };
      if (application.status !== ApplicationStatus.DRAFT) return { kind: 'not-editable' as const };
      if (!await lockApplicant(manager, req.auth!.sub)) return { kind: 'missing-user' as const };
      const openApplication = await findOpenApplication(manager, req.auth!.sub);
      if (openApplication) return { kind: 'open-existing' as const, openApplication };

      application.userId = req.auth!.sub;
      application.guestTokenHash = null;
      await repository.save(application);
      await manager.getRepository(ApplicationDocument).update(
        { applicationId: application.id, userId: IsNull() },
        { userId: req.auth!.sub }
      );
      return { kind: 'claimed' as const, application };
    });
    if (result.kind === 'not-found') return res.status(404).json({ error: 'Application draft not found' });
    if (result.kind === 'not-editable') return res.status(409).json({ error: 'This application draft can no longer be claimed' });
    if (result.kind === 'missing-user') return res.status(404).json({ error: 'Applicant not found' });
    if (result.kind === 'open-existing') {
      return res.status(409).json({
        error: 'You already have an open application. Continue it or close it before starting another',
        existingApplicationId: result.openApplication.id,
        existingApplicationNumber: result.openApplication.applicationNumber,
        existingStatus: result.openApplication.status
      });
    }
    return res.json(publicApplication(result.application));
  }

  async create(req: AuthRequest, res: Response) {
    if (req.body.destination !== undefined && typeof req.body.destination !== 'string') {
      return res.status(400).json({ error: 'Destination must be a supported country' });
    }
    if (req.body.program !== undefined && typeof req.body.program !== 'string') {
      return res.status(400).json({ error: 'Visa program must be a supported program name' });
    }
    if (req.body.formData !== undefined
      && (!req.body.formData || typeof req.body.formData !== 'object' || Array.isArray(req.body.formData))) {
      return res.status(400).json({ error: 'Application details must be an object' });
    }
    if (req.body.sourceAssessmentId !== undefined && req.body.sourceAssessmentId !== null
      && typeof req.body.sourceAssessmentId !== 'string') {
      return res.status(400).json({ error: 'Source assessment is invalid' });
    }
    const destination = typeof req.body.destination === 'string' ? req.body.destination.trim() : '';
    if (destination && !isSupportedWorkDestination(destination)) {
      return res.status(400).json({ error: 'Select a supported work-visa destination' });
    }
    const program = typeof req.body.program === 'string' ? req.body.program.trim() : '';
    if (program && !isSupportedProgram(destination, program)) {
      return res.status(400).json({ error: 'Select a visa program available for the destination' });
    }

    const result = await AppDataSource.transaction(async manager => {
      const userId = req.auth!.sub;
      if (!await lockApplicant(manager, userId)) return { kind: 'missing-user' as const };
      const sourceAssessmentId = typeof req.body.sourceAssessmentId === 'string'
        ? req.body.sourceAssessmentId.trim() || null : null;
      if (sourceAssessmentId && !await manager.getRepository(ProfileAssessment).exist({
        where: { id: sourceAssessmentId, userId }
      })) return { kind: 'invalid-assessment' as const };
      const openApplication = await findOpenApplication(manager, userId);
      if (openApplication) return { kind: 'open-existing' as const, openApplication };

      const repository = manager.getRepository(WorkVisaApplication);
      let number = applicationNumber();
      while (await repository.exist({ where: { applicationNumber: number } })) number = applicationNumber();
      const application = await repository.save(repository.create({
        applicationNumber: number,
        userId,
        status: ApplicationStatus.DRAFT,
        destination,
        program,
        sourceAssessmentId,
        formData: req.body.formData && typeof req.body.formData === 'object' && !Array.isArray(req.body.formData)
          ? req.body.formData
          : {},
        type: 'work'
      }));
      return { kind: 'created' as const, application };
    });
    if (result.kind === 'missing-user') return res.status(404).json({ error: 'Applicant not found' });
    if (result.kind === 'invalid-assessment') return res.status(400).json({ error: 'Source assessment is invalid' });
    if (result.kind === 'open-existing') {
      return res.status(409).json({
        error: 'You already have an open application. Continue it or close it before starting another',
        existingApplicationId: result.openApplication.id,
        existingApplicationNumber: result.openApplication.applicationNumber,
        existingStatus: result.openApplication.status
      });
    }
    return res.status(201).json(result.application);
  }

  async update(req: AuthRequest, res: Response) {
    const destinationProvided = req.body.destination !== undefined;
    if (destinationProvided && typeof req.body.destination !== 'string') {
      return res.status(400).json({ error: 'Destination must be a supported country' });
    }
    if (req.body.program !== undefined && typeof req.body.program !== 'string') {
      return res.status(400).json({ error: 'Visa program must be a supported program name' });
    }
    if (req.body.formData !== undefined
      && (!req.body.formData || typeof req.body.formData !== 'object' || Array.isArray(req.body.formData))) {
      return res.status(400).json({ error: 'Application details must be an object' });
    }
    if (req.body.sourceAssessmentId !== undefined && req.body.sourceAssessmentId !== null
      && typeof req.body.sourceAssessmentId !== 'string') {
      return res.status(400).json({ error: 'Source assessment is invalid' });
    }

    const result = await AppDataSource.transaction(async manager => {
      const userId = req.auth!.sub;
      if (!await lockApplicant(manager, userId)) return { kind: 'not-found' as const };
      const repository = manager.getRepository(WorkVisaApplication);
      const application = await repository.findOne({
        where: { id: String(req.params.id), userId },
        lock: { mode: 'pessimistic_write' }
      });
      if (!application) return { kind: 'not-found' as const };
      if (![ApplicationStatus.DRAFT, ApplicationStatus.PENDING_PAYMENT].includes(application.status)) {
        return { kind: 'submitted' as const };
      }

      const destination = destinationProvided ? req.body.destination.trim() : application.destination;
      if (destination && !isSupportedWorkDestination(destination)) return { kind: 'invalid-destination' as const };
      if (application.status !== ApplicationStatus.DRAFT && destinationProvided
        && normalizeDestination(destination) !== normalizeDestination(application.destination)) {
        return { kind: 'submitted-destination' as const };
      }
      const openApplication = await findOpenApplication(manager, userId, application.id);
      if (openApplication) return { kind: 'open-existing' as const, openApplication };

      const program = typeof req.body.program === 'string' ? req.body.program.trim() : application.program;
      if (program && !isSupportedProgram(destination, program)) return { kind: 'invalid-program' as const };
      const sourceAssessmentId = req.body.sourceAssessmentId === undefined
        ? application.sourceAssessmentId
        : typeof req.body.sourceAssessmentId === 'string' ? req.body.sourceAssessmentId.trim() || null : null;
      if (sourceAssessmentId && !await manager.getRepository(ProfileAssessment).exist({
        where: { id: sourceAssessmentId, userId }
      })) return { kind: 'invalid-assessment' as const };

      Object.assign(application, {
        destination,
        program,
        sourceAssessmentId,
        formData: req.body.formData && typeof req.body.formData === 'object' && !Array.isArray(req.body.formData)
          ? req.body.formData
          : application.formData
      });
      return { kind: 'updated' as const, application: await repository.save(application) };
    });
    if (result.kind === 'not-found') return res.status(404).json({ error: 'Application not found' });
    if (result.kind === 'submitted') return res.status(409).json({ error: 'Submitted applications cannot be edited' });
    if (result.kind === 'submitted-destination') {
      return res.status(409).json({ error: 'The destination cannot be changed after submission' });
    }
    if (result.kind === 'invalid-destination') {
      return res.status(400).json({ error: 'Select a supported work-visa destination' });
    }
    if (result.kind === 'invalid-program') {
      return res.status(400).json({ error: 'Select a visa program available for the destination' });
    }
    if (result.kind === 'invalid-assessment') {
      return res.status(400).json({ error: 'Source assessment is invalid' });
    }
    if (result.kind === 'open-existing') {
      return res.status(409).json({
        error: 'You already have another open application. Continue it or close it before editing a second',
        existingApplicationId: result.openApplication.id,
        existingApplicationNumber: result.openApplication.applicationNumber,
        existingStatus: result.openApplication.status
      });
    }
    return res.json(result.application);
  }

  async remove(req: AuthRequest, res: Response) {
    const applicationId = String(req.params.id);
    const userId = req.auth!.sub;
    const repository = AppDataSource.getRepository(WorkVisaApplication);
    const application = await repository.findOne({ where: { id: applicationId, userId } });
    if (!application) return res.status(404).json({ error: 'Application not found' });
    if (![ApplicationStatus.DRAFT, ApplicationStatus.PENDING_PAYMENT].includes(application.status)) {
      return res.status(409).json({ error: 'Only draft or unpaid applications can be deleted' });
    }

    const initialPayments = await AppDataSource.getRepository(Payment).find({
      where: { applicationId, userId },
      order: { createdAt: 'ASC' }
    });
    if (initialPayments.some(payment =>
      payment.status === PaymentStatus.PAID || payment.status === PaymentStatus.REFUNDED
    )) {
      return res.status(409).json({ error: 'An application with a completed payment cannot be deleted' });
    }

    const stripePayments = initialPayments.filter(payment =>
      payment.provider === 'stripe' && payment.stripeSessionId
    );
    const closedSessionIds = new Set<string>();
    if (stripePayments.length) {
      if (!ENV.stripeSecretKey) {
        return res.status(503).json({ error: 'Payments are not currently available to safely close this session' });
      }
      const stripe = stripeClient();
      for (const payment of stripePayments) {
        try {
          const result = await expireStripeSession(stripe, payment);
          if (result === 'paid') {
            return res.status(409).json({ error: 'This application has already been paid and cannot be deleted' });
          }
          if (result === 'in-progress') {
            return res.status(409).json({ error: 'The payment is still processing and this application cannot be deleted yet' });
          }
          closedSessionIds.add(payment.stripeSessionId!);
        } catch (error) {
          console.error('[APPLICATION DELETE CHECKOUT]', error);
          return res.status(502).json({ error: 'The payment session could not be safely closed. Please try again.' });
        }
      }
    }

    const result = await AppDataSource.transaction(async manager => {
      if (!await lockApplicant(manager, userId)) return { kind: 'not-found' as const };
      const applications = manager.getRepository(WorkVisaApplication);
      const current = await applications.findOne({
        where: { id: applicationId, userId },
        lock: { mode: 'pessimistic_write' }
      });
      if (!current) return { kind: 'not-found' as const };
      if (![ApplicationStatus.DRAFT, ApplicationStatus.PENDING_PAYMENT].includes(current.status)) {
        return { kind: 'not-deletable' as const };
      }

      const payments = await manager.getRepository(Payment).find({
        where: { applicationId, userId },
        order: { createdAt: 'ASC' },
        lock: { mode: 'pessimistic_write' }
      });
      if (payments.some(payment =>
        payment.status === PaymentStatus.PAID || payment.status === PaymentStatus.REFUNDED
      )) return { kind: 'paid' as const };
      if (payments.some(payment =>
        payment.provider === 'stripe'
        && payment.stripeSessionId
        && !closedSessionIds.has(payment.stripeSessionId)
      )) return { kind: 'checkout-changed' as const };

      const documents = await manager.getRepository(ApplicationDocument).find({
        where: { applicationId },
        select: { storedName: true }
      });
      await manager.getRepository(ApplicationDocument).delete({ applicationId });
      await manager.getRepository(ApplicationMessage).delete({ applicationId });
      await manager.getRepository(ApplicationAppointment).delete({ applicationId });
      await manager.getRepository(ApplicationRequirement).delete({ applicationId });
      await manager.getRepository(ApplicationNote).delete({ applicationId });
      await manager.getRepository(ApplicationAuditEvent).delete({ applicationId });
      await manager.getRepository(Payment).delete({ applicationId, userId });
      await applications.delete({ id: applicationId, userId });
      return { kind: 'deleted' as const, storedNames: documents.map(document => document.storedName) };
    });

    if (result.kind === 'not-found') return res.status(404).json({ error: 'Application not found' });
    if (result.kind === 'not-deletable') {
      return res.status(409).json({ error: 'Only draft or unpaid applications can be deleted' });
    }
    if (result.kind === 'paid') {
      return res.status(409).json({ error: 'An application with a completed payment cannot be deleted' });
    }
    if (result.kind === 'checkout-changed') {
      return res.status(409).json({ error: 'The payment checkout changed. Retry the deletion to close it safely.' });
    }

    let fileCleanupFailed = false;
    for (const storedName of result.storedNames) {
      try {
        await unlink(join(process.cwd(), 'uploads', basename(storedName)));
      } catch (error) {
        if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT') continue;
        console.error('[APPLICATION FILE CLEANUP]', error);
        fileCleanupFailed = true;
      }
    }
    if (fileCleanupFailed) {
      return res.status(500).json({
        deleted: true,
        error: 'The application was deleted, but some uploaded files could not be removed'
      });
    }
    return res.json({ deleted: true });
  }

  async get(req: AuthRequest, res: Response) {
    const application = await AppDataSource.getRepository(WorkVisaApplication).findOne({
      where: { id: String(req.params.id), userId: req.auth!.sub }
    });
    if (!application) return res.status(404).json({ error: 'Application not found' });
    return res.json(application);
  }

  async submit(req: AuthRequest, res: Response) {
    const repo = AppDataSource.getRepository(WorkVisaApplication);
    const application = await repo.findOne({ where: { id: String(req.params.id), userId: req.auth!.sub } });
    if (!application) return res.status(404).json({ error: 'Application not found' });
    if (![ApplicationStatus.DRAFT, ApplicationStatus.PENDING_PAYMENT].includes(application.status)) {
      return res.status(409).json({ error: 'This application has already been submitted' });
    }
    const form = application.formData || {};
    const required = [
      'firstName', 'lastName', 'birthDate', 'nationality', 'email', 'phone', 'address',
      'education', 'degree', 'sector', 'employmentType'
    ];
    const missing = required.filter(field => !hasText(form[field]));
    if (!Number.isInteger(form.experience) || Number(form.experience) < 0 || Number(form.experience) > 60) {
      missing.push('experience');
    }
    if (hasText(form.email) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) missing.push('email');
    if (hasText(form.phone) && !/^[0-9+(). -]{7,25}$/.test(form.phone.trim())) missing.push('phone');

    const birthDate = dateValue(form.birthDate);
    const now = new Date();
    if (!birthDate || birthDate >= now) missing.push('birthDate');

    const educationLevels = new Set(['high_school', 'university', 'masters', 'doctorate', 'other', 'Secundaria', 'Universidad', 'Maestría', 'Doctorado']);
    const professionalSectors = new Set([
      'technology', 'software', 'data', 'cybersecurity', 'engineering', 'healthcare', 'nursing',
      'biotechnology', 'finance', 'accounting', 'business', 'marketing', 'human_resources',
      'education', 'research', 'legal', 'architecture', 'construction', 'manufacturing', 'logistics',
      'hospitality', 'agriculture', 'energy', 'media', 'creative', 'sales', 'operations', 'consulting',
      'transport', 'public_service', 'customer_support', 'mathematics', 'public_health', 'dentistry',
      'pharmacy', 'veterinary', 'mental_health', 'social_work', 'insurance', 'real_estate',
      'business_analysis', 'product_management', 'quality_assurance', 'telecommunications', 'chemistry',
      'physics', 'environmental', 'water_resources', 'urban_planning', 'interior_design', 'fashion',
      'journalism', 'publishing', 'food_science', 'automotive', 'aerospace', 'maritime', 'childcare',
      'sports', 'procurement', 'technical_writing', 'translation', 'entrepreneurship', 'other'
    ]);
    if (hasText(form.education) && !educationLevels.has(form.education)) missing.push('education');
    if (hasText(form.sector) && !professionalSectors.has(form.sector)) missing.push('sector');
    if (hasText(form.employmentType)
      && !new Set(['permanent', 'temporary', 'seasonal', 'part_time']).has(form.employmentType)) {
      missing.push('employmentType');
    }
    if (!form.declaration) missing.push('declaration');
    if (!isSupportedWorkDestination(application.destination)) missing.push('destination');
    if (!hasText(application.program) || !isSupportedProgram(application.destination, application.program)) {
      missing.push('program');
    }
    const missingFields = [...new Set(missing)];
    if (missingFields.length) {
      return res.status(400).json({
        error: 'Complete all required fields with valid values before submitting',
        missing: missingFields
      });
    }
    const documents = await AppDataSource.getRepository(ApplicationDocument).find({
      where: { applicationId: application.id, userId: req.auth!.sub }
    });
    const documentTypes = new Set(documents.map((document) => document.documentType));
    const missingDocuments: string[] = [];
    if (!documentTypes.has('identity_document') && !documentTypes.has('passport')) {
      missingDocuments.push('identity_document');
    }
    if (!documentTypes.has('resume')) missingDocuments.push('resume');
    if (missingDocuments.length) {
      return res.status(400).json({ error: 'Upload the required documents before submitting', missingDocuments });
    }
    const result = await AppDataSource.transaction(async manager => {
      const repository = manager.getRepository(WorkVisaApplication);
      const current = await repository.findOne({
        where: { id: application.id, userId: req.auth!.sub },
        lock: { mode: 'pessimistic_write' }
      });
      if (!current) return { kind: 'not-found' as const };
      if (![ApplicationStatus.DRAFT, ApplicationStatus.PENDING_PAYMENT].includes(current.status)) {
        return { kind: 'already-submitted' as const };
      }
      const submittedAt = new Date();
      if (current.paymentExpiresAt && current.paymentExpiresAt <= submittedAt) {
        return { kind: 'expired' as const };
      }
      current.status = ApplicationStatus.PENDING_PAYMENT;
      current.paymentExpiresAt ||= new Date(
        submittedAt.getTime() + ENV.paymentExpiryDays * 24 * 60 * 60 * 1000
      );
      return { kind: 'submitted' as const, application: await repository.save(current) };
    });
    if (result.kind === 'not-found') return res.status(404).json({ error: 'Application not found' });
    if (result.kind === 'already-submitted') {
      return res.status(409).json({ error: 'This application has already been submitted' });
    }
    if (result.kind === 'expired') {
      return res.status(409).json({ error: 'The payment deadline has passed for this application' });
    }
    if (result.application.userId) {
      notifyApplicationSubmitted({
        userId: result.application.userId,
        applicationNumber: result.application.applicationNumber,
        destination: result.application.destination,
        program: result.application.program,
        paymentExpiresAt: result.application.paymentExpiresAt
      });
    }
    return res.json(result.application);
  }

  async mine(req: AuthRequest, res: Response) {
    const applications = await AppDataSource.getRepository(WorkVisaApplication).find({
      where: { userId: req.auth!.sub },
      order: { createdAt: 'DESC' }
    });
    return res.json(applications);
  }
}
