import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { ENV } from '../config/env.js';
import { UserRole } from '../models/user.entity.js';

export interface AuthRequest extends Request {
  auth?: { sub: string; role: string; language: string };
}

export function authMiddleware(req: AuthRequest, res: Response, next: NextFunction) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  try {
    req.auth = jwt.verify(token, ENV.jwtSecret) as AuthRequest['auth'];
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid token' });
  }
}

export function adminMiddleware(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.auth || (req.auth.role !== UserRole.ADMIN && req.auth.role !== UserRole.SUPERADMIN)) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  return next();
}

export function applicantMiddleware(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.auth || req.auth.role !== UserRole.USER) {
    return res.status(403).json({ error: 'Applicant access required' });
  }
  return next();
}
