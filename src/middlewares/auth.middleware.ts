import { NextFunction, Request, Response } from 'express';
import jwt, { JwtPayload } from 'jsonwebtoken';
import { AppDataSource } from '../config/database.js';
import { ENV } from '../config/env.js';
import { User, UserRole } from '../models/user.entity.js';

export interface AuthRequest extends Request {
  auth?: { sub: string; role: string; language: string };
}

export async function authMiddleware(req: AuthRequest, res: Response, next: NextFunction) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  let payload: JwtPayload;
  try {
    const decoded = jwt.verify(token, ENV.jwtSecret);
    if (typeof decoded === 'string' || !decoded.sub) return res.status(401).json({ error: 'Invalid token' });
    payload = decoded;
  } catch {
    return res.status(401).json({ error: 'Invalid token' });
  }
  const user = await AppDataSource.getRepository(User).findOneBy({ id: payload.sub });
  if (!user || user.accessBlocked || Number(payload.version ?? 0) !== user.tokenVersion) {
    return res.status(401).json({ error: 'Session expired' });
  }
  req.auth = { sub: user.id, role: user.role, language: user.languagePreference };
  return next();
}

export function adminMiddleware(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.auth || (req.auth.role !== UserRole.ADMIN && req.auth.role !== UserRole.SUPERADMIN)) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  return next();
}

export function superAdminMiddleware(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.auth || req.auth.role !== UserRole.SUPERADMIN) {
    return res.status(403).json({ error: 'Super administrator access required' });
  }
  return next();
}

export function applicantMiddleware(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.auth || req.auth.role !== UserRole.USER) {
    return res.status(403).json({ error: 'Applicant access required' });
  }
  return next();
}
