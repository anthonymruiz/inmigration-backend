import { createHash, randomBytes } from 'node:crypto';
import { Request } from 'express';
import { IsNull } from 'typeorm';
import { AppDataSource } from '../config/database.js';
import { WorkVisaApplication } from '../models/application.entity.js';

export function createGuestToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashGuestToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function guestTokenFromRequest(req: Request): string {
  const token = req.get('x-application-token') || '';
  return token.length <= 128 ? token : '';
}

export function findGuestApplication(id: string, token: string): Promise<WorkVisaApplication | null> {
  if (!token) return Promise.resolve(null);
  return AppDataSource.getRepository(WorkVisaApplication).findOne({
    where: { id, userId: IsNull(), guestTokenHash: hashGuestToken(token) }
  });
}

export function publicApplication(application: WorkVisaApplication) {
  const { guestTokenHash: _guestTokenHash, ...safeApplication } = application;
  return safeApplication;
}
