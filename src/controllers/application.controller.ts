import { Request, Response } from 'express';
import { AppDataSource } from '../config/database.js';
import { ENV } from '../config/env.js';
import { IsNull } from 'typeorm';
import { AuthRequest } from '../middlewares/auth.middleware.js';
import { ApplicationStatus, WorkVisaApplication } from '../models/application.entity.js';
import { ApplicationDocument } from '../models/application-document.entity.js';
import { ProfileAssessment } from '../models/profile-assessment.entity.js';
import {
  findBlockingApplication,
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

function isSignedContract(value: unknown): boolean {
  return typeof value === 'string' && ['yes', 'sí', 'si', 'signed'].includes(value.trim().toLowerCase());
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
      const duplicate = await findBlockingApplication(manager, req.auth!.sub, application.destination);
      if (duplicate) return { kind: 'duplicate' as const, duplicate };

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
    if (result.kind === 'duplicate') {
      return res.status(409).json({
        error: 'An application for this destination is already open or approved',
        existingApplicationNumber: result.duplicate.applicationNumber,
        existingStatus: result.duplicate.status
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
      const duplicate = await findBlockingApplication(manager, userId, destination);
      if (duplicate) return { kind: 'duplicate' as const, duplicate };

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
    if (result.kind === 'duplicate') {
      return res.status(409).json({
        error: 'An application for this destination is already open or approved',
        existingApplicationNumber: result.duplicate.applicationNumber,
        existingStatus: result.duplicate.status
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
      const duplicate = await findBlockingApplication(manager, userId, destination, application.id);
      if (duplicate) return { kind: 'duplicate' as const, duplicate };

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
    if (result.kind === 'duplicate') {
      return res.status(409).json({
        error: 'An application for this destination is already open or approved',
        existingApplicationNumber: result.duplicate.applicationNumber,
        existingStatus: result.duplicate.status
      });
    }
    return res.json(result.application);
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
      'passport', 'passportCountry', 'passportIssued', 'passportExpires', 'familyTravel',
      'education', 'degree', 'sector', 'contract'
    ];
    const missing = required.filter(field => !hasText(form[field]));
    if (!Number.isInteger(form.experience) || Number(form.experience) < 0 || Number(form.experience) > 60) {
      missing.push('experience');
    }
    if (hasText(form.email) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) missing.push('email');
    if (hasText(form.phone) && !/^[0-9+(). -]{7,25}$/.test(form.phone.trim())) missing.push('phone');

    const birthDate = dateValue(form.birthDate);
    const passportIssued = dateValue(form.passportIssued);
    const passportExpires = dateValue(form.passportExpires);
    const now = new Date();
    if (!birthDate || birthDate >= now) missing.push('birthDate');
    if (!passportIssued || passportIssued > now) missing.push('passportIssued');
    if (!passportExpires || passportExpires <= now) missing.push('passportExpires');
    if (passportIssued && passportExpires && passportIssued >= passportExpires) missing.push('passportExpires');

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
    if (isSignedContract(form.contract) && (!hasText(form.employer) || !hasText(form.jobTitle))) {
      if (!hasText(form.employer)) missing.push('employer');
      if (!hasText(form.jobTitle)) missing.push('jobTitle');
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
    const missingDocuments = ['passport', 'education'].filter((type) => !documentTypes.has(type));
    if (isSignedContract(form.contract) && !documentTypes.has('employment_contract')) {
      missingDocuments.push('employment_contract');
    }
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
