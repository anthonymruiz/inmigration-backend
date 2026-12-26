import { Response } from 'express';
import { existsSync } from 'node:fs';
import { unlink } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { AppDataSource } from '../config/database.js';
import { AuthRequest } from '../middlewares/auth.middleware.js';
import { ApplicationDocument } from '../models/application-document.entity.js';
import { ApplicationStatus, WorkVisaApplication } from '../models/application.entity.js';
import { findGuestApplication, guestTokenFromRequest } from '../services/guest-application.js';

const uploadDirectory = join(process.cwd(), 'uploads');

export class DocumentController {
  private async discardUploadedFile(filename: string): Promise<void> {
    try {
      await unlink(join(uploadDirectory, basename(filename)));
    } catch (error) {
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT') return;
      console.error('[DOCUMENT FILE CLEANUP]', error);
      throw error;
    }
  }

  async saveGuest(req: AuthRequest, res: Response) {
    const applicationId = String(req.params.applicationId);
    const application = await findGuestApplication(applicationId, guestTokenFromRequest(req));
    if (!application) return res.status(404).json({ error: 'Application draft not found' });
    if (application.status !== ApplicationStatus.DRAFT) {
      return res.status(409).json({ error: 'Documents cannot be changed after submission' });
    }
    if (!req.file) return res.status(400).json({ error: 'A supported document is required' });
    const document = await AppDataSource.getRepository(ApplicationDocument).save(
      AppDataSource.getRepository(ApplicationDocument).create({
        applicationId,
        userId: null,
        originalName: req.file.originalname,
        storedName: req.file.filename,
        mimeType: req.file.mimetype,
        documentType: typeof req.body.documentType === 'string' ? req.body.documentType : 'other',
        size: req.file.size
      })
    );
    return res.status(201).json({
      id: document.id,
      originalName: document.originalName,
      mimeType: document.mimeType,
      documentType: document.documentType,
      size: document.size,
      status: document.status
    });
  }

  async listGuest(req: AuthRequest, res: Response) {
    const applicationId = String(req.params.applicationId);
    const application = await findGuestApplication(applicationId, guestTokenFromRequest(req));
    if (!application) return res.status(404).json({ error: 'Application draft not found' });
    const documents = await AppDataSource.getRepository(ApplicationDocument).find({
      where: { applicationId },
      order: { createdAt: 'DESC' }
    });
    return res.json(documents.map(({ storedName, ...document }) => document));
  }

  async save(req: AuthRequest, res: Response) {
    const applicationId = String(req.params.applicationId);
    const application = await AppDataSource.getRepository(WorkVisaApplication).findOne({
      where: { id: applicationId, userId: req.auth!.sub }
    });
    if (!application) return res.status(404).json({ error: 'Application not found' });
    if (![ApplicationStatus.DRAFT, ApplicationStatus.PENDING_PAYMENT].includes(application.status)) {
      return res.status(409).json({ error: 'Documents cannot be changed after submission' });
    }
    if (!req.file) return res.status(400).json({ error: 'A supported document is required' });
    const repository = AppDataSource.getRepository(ApplicationDocument);
    const document = await repository.save(repository.create({
      applicationId,
      userId: req.auth!.sub,
      originalName: req.file.originalname,
      storedName: req.file.filename,
      mimeType: req.file.mimetype,
      documentType: typeof req.body.documentType === 'string' ? req.body.documentType : 'other',
      size: req.file.size
    }));
    return res.status(201).json({
      id: document.id,
      originalName: document.originalName,
      mimeType: document.mimeType,
      documentType: document.documentType,
      size: document.size,
      status: document.status
    });
  }

  async replace(req: AuthRequest, res: Response) {
    if (!req.file) return res.status(400).json({ error: 'A supported document is required' });
    const applicationId = String(req.params.applicationId);
    const documentId = String(req.params.documentId);
    let replacementSaved = false;
    try {
      const application = await AppDataSource.getRepository(WorkVisaApplication).findOne({
        where: { id: applicationId, userId: req.auth!.sub }
      });
      if (!application) return res.status(404).json({ error: 'Application not found' });
      if (application.status !== ApplicationStatus.PENDING) {
        return res.status(409).json({ error: 'Documents can only be replaced while waiting for review' });
      }

      const repository = AppDataSource.getRepository(ApplicationDocument);
      const document = await repository.findOne({
        where: { id: documentId, applicationId, userId: req.auth!.sub }
      });
      if (!document) return res.status(404).json({ error: 'Document not found' });

      const previousStoredName = document.storedName;
      document.originalName = req.file.originalname;
      document.storedName = req.file.filename;
      document.mimeType = req.file.mimetype;
      document.size = req.file.size;
      document.status = 'pending_review';
      const saved = await repository.save(document);
      replacementSaved = true;

      const responseDocument = {
        id: saved.id,
        originalName: saved.originalName,
        mimeType: saved.mimeType,
        documentType: saved.documentType,
        size: saved.size,
        status: saved.status,
        createdAt: saved.createdAt
      };
      try {
        if (previousStoredName !== saved.storedName) await this.discardUploadedFile(previousStoredName);
      } catch {
        return res.status(500).json({
          updated: true,
          document: responseDocument,
          error: 'Document was replaced, but the previous file could not be removed'
        });
      }
      return res.json(responseDocument);
    } finally {
      if (!replacementSaved) await this.discardUploadedFile(req.file.filename);
    }
  }

  async list(req: AuthRequest, res: Response) {
    const applicationId = String(req.params.applicationId);
    const application = await AppDataSource.getRepository(WorkVisaApplication).findOne({
      where: [
        { id: applicationId, userId: req.auth!.sub },
        ...(req.auth!.role === 'admin' || req.auth!.role === 'superadmin' ? [{ id: applicationId }] : [])
      ]
    });
    if (!application) return res.status(404).json({ error: 'Application not found' });
    const documents = await AppDataSource.getRepository(ApplicationDocument).find({
      where: { applicationId },
      order: { createdAt: 'DESC' }
    });
    return res.json(documents.map(({ storedName, ...document }) => document));
  }

  async download(req: AuthRequest, res: Response) {
    const document = await AppDataSource.getRepository(ApplicationDocument).findOne({
      where: { id: String(req.params.documentId) }
    });
    if (!document) return res.status(404).json({ error: 'Document not found' });
    if (document.userId !== req.auth!.sub && !['admin', 'superadmin'].includes(req.auth!.role)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const path = join(uploadDirectory, document.storedName);
    if (!existsSync(path)) return res.status(404).json({ error: 'Document file is missing' });
    return res.download(path, document.originalName);
  }
}
