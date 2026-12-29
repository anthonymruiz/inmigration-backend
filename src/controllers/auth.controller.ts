import { Request, Response } from 'express';
import { AppDataSource } from '../config/database.js';
import { ENV } from '../config/env.js';
import { localeFromRequest, resolveLocale, isSupportedLanguage, t } from '../langs/i18n.js';
import { User } from '../models/user.entity.js';
import { AuthService } from '../services/auth.service.js';
import { OtpConfigurationError, OtpDeliveryError, OtpRateLimitError, OtpService } from '../services/otp.service.js';
import { AuthRequest } from '../middlewares/auth.middleware.js';
import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { IsNull } from 'typeorm';
import { PasswordResetToken } from '../models/password-reset-token.entity.js';
import { validatePassword } from '../services/password-validation.js';
import { isEmailConfigured } from '../services/email.service.js';
import {
  notifyPasswordChanged,
  notifyWelcomeEmail,
  sendPasswordResetEmail
} from '../services/notification-email.service.js';

const authService = new AuthService();
const otpService = new OtpService();

export class AuthController {
  async availability(req: Request, res: Response) {
    const username = typeof req.query.username === 'string' ? req.query.username.trim() : '';
    const email = typeof req.query.email === 'string' ? req.query.email.trim().toLowerCase() : '';
    const repository = AppDataSource.getRepository(User);
    const result: Record<string, unknown> = {};
    if (username) {
      const valid = /^[A-Za-z0-9_]{3,30}$/.test(username);
      result.username = {
        valid,
        available: valid ? !(await repository.exist({ where: { username } })) : false
      };
    }
    if (email) {
      const valid = /^(?!.*\.\.)[A-Za-z0-9_%+-]+(?:\.[A-Za-z0-9_%+-]+)*@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(email);
      result.email = {
        valid,
        available: valid ? !(await repository.exist({ where: { email } })) : false
      };
    }
    return res.json(result);
  }

  async register(req: Request, res: Response) {
    const languagePreference = isSupportedLanguage(req.body.languagePreference) ? req.body.languagePreference : 'en';
    try {
      const { email, username, password } = req.body;
      if (!email || !username || !password) return res.status(400).json({ error: 'Email, username and password are required' });
      const user = await authService.register(email, username, password, languagePreference);
      try {
        if (ENV.otpEnabled) {
          await otpService.send(user.email, resolveLocale(user.languagePreference));
        }
      } catch (error) {
        await AppDataSource.getRepository(User).delete({ id: user.id });
        throw error;
      }
      const otpRequired = ENV.otpEnabled;
      if (!otpRequired) {
        notifyWelcomeEmail(user);
      }
      return res.status(201).json({
        message: t(languagePreference, 'registered'),
        ...(!otpRequired ? { token: authService.generateToken(user) } : {}),
        user: authService.getPublicUser(user),
        otpRequired
      });
    } catch (error: any) {
      const unavailable = error instanceof OtpConfigurationError || error instanceof OtpDeliveryError;
      const code = error?.message === 'EMAIL_ALREADY_EXISTS' || error?.message === 'USERNAME_ALREADY_EXISTS'
        ? error.message : undefined;
      const message = code ? t(languagePreference, code === 'EMAIL_ALREADY_EXISTS' ? 'emailAlreadyExists' : 'usernameAlreadyExists')
        : error.message;
      return res.status(unavailable ? 503 : 400).json({ error: message, ...(code ? { code } : {}) });
    }
  }

  async login(req: Request, res: Response) {
    try {
      const { login, password } = req.body;
      const user = await authService.login(login, password);
      return res.json({
        message: t(user.languagePreference, 'login'),
        token: authService.generateToken(user),
        user: authService.getPublicUser(user)
      });
    } catch (error: any) {
      const requestLocale = resolveLocale(localeFromRequest(req), req.headers['accept-language'] as string);
      return res.status(401).json({ error: t(requestLocale, 'invalidCredentials') });
    }
  }

  async session(req: AuthRequest, res: Response) {
    const user = await AppDataSource.getRepository(User).findOneBy({ id: req.auth!.sub });
    if (!user || user.accessBlocked) return res.status(401).json({ error: 'Session expired' });
    return res.json({ tokenVersion: user.tokenVersion, user: authService.getPublicUser(user) });
  }

  async logout(req: AuthRequest, res: Response) {
    await AppDataSource.transaction(async manager => {
      const repository = manager.getRepository(User);
      const user = await repository.findOneBy({ id: req.auth!.sub });
      if (user) {
        user.tokenVersion += 1;
        await repository.save(user);
      }
    });
    return res.json({ loggedOut: true });
  }

  async sendOtp(req: Request, res: Response) {
    const requestLocale = resolveLocale(req.body?.language, localeFromRequest(req));
    if (!ENV.otpEnabled) return res.json({ enabled: false, message: t(requestLocale, 'otpDisabled') });
    if (typeof req.body.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(req.body.email)) {
      return res.status(400).json({ error: 'A valid email address is required' });
    }
    const user = await AppDataSource.getRepository(User).findOne({ where: { email: req.body.email.toLowerCase() } });
    if (!user || user.emailVerified) {
      return res.json({ enabled: true, message: t(requestLocale, 'otpSent') });
    }
    const userLocale = resolveLocale(user.languagePreference);
    try {
      await otpService.send(user.email, userLocale);
    } catch (error) {
      if (error instanceof OtpRateLimitError) {
        return res.status(429).json({
          error: t(userLocale, 'otpRateLimit').replace('{seconds}', String(error.retryAfterSeconds)),
          retryAfterSeconds: error.retryAfterSeconds
        });
      }
      if (error instanceof OtpConfigurationError || error instanceof OtpDeliveryError) {
        return res.status(503).json({ error: error.message });
      }
      throw error;
    }
    return res.json({ enabled: true, message: t(userLocale, 'otpSent') });
  }

  async verifyOtp(req: Request, res: Response) {
    const requestLocale = resolveLocale(req.body?.language, localeFromRequest(req));
    if (!ENV.otpEnabled) return res.json({ enabled: false, verified: true, message: t(requestLocale, 'otpDisabled') });
    if (typeof req.body.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(req.body.email)
      || typeof req.body.code !== 'string' || !/^\d{6}$/.test(req.body.code)) {
      return res.status(400).json({ error: 'A valid email and six-digit verification code are required' });
    }
    const userRepository = AppDataSource.getRepository(User);
    const user = await userRepository.findOne({ where: { email: req.body.email.toLowerCase() } });
    if (!user || user.emailVerified) return res.status(400).json({ error: 'Invalid or expired code' });
    const verified = await otpService.verify(req.body.email, req.body.code);
    if (!verified) return res.status(400).json({ error: 'Invalid or expired code' });
    user.emailVerified = true;
    await userRepository.save(user);
    notifyWelcomeEmail(user);
    return res.json({ enabled: true, verified: true });
  }

  async updateLanguage(req: AuthRequest, res: Response) {
    const language = req.body.language;
    if (!isSupportedLanguage(language)) return res.status(400).json({ error: 'Language must be en, es, fr, or pt' });
    const result = await AppDataSource.getRepository(User).update({ id: req.auth!.sub }, { languagePreference: language });
    if (!result.affected) return res.status(404).json({ error: 'User not found' });
    return res.json({ languagePreference: language });
  }

  async requestPasswordReset(req: Request, res: Response) {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'A valid email address is required' });
    }
    const genericResponse = {
      message: t(req.body?.language, 'passwordResetRequestAccepted')
    };
    const userRepository = AppDataSource.getRepository(User);
    const user = await userRepository.findOne({ where: { email } });
    if (!user) return res.status(202).json(genericResponse);

    const tokenRepository = AppDataSource.getRepository(PasswordResetToken);
    const latest = await tokenRepository.findOne({
      where: { userId: user.id },
      order: { createdAt: 'DESC' }
    });
    if (latest && Date.now() - latest.createdAt.getTime() < 60_000) {
      return res.status(202).json(genericResponse);
    }

    const token = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    await tokenRepository.update({ userId: user.id, usedAt: IsNull() }, { usedAt: new Date() });
    const resetToken = await tokenRepository.save(tokenRepository.create({
      userId: user.id,
      tokenHash,
      expiresAt: new Date(Date.now() + 15 * 60_000),
      usedAt: null
    }));
    const resetUrl = `${ENV.frontendUrl}/auth/reset-password#${token}`;
    try {
      if (isEmailConfigured(ENV) || ENV.emailDryRun) {
        await sendPasswordResetEmail({
          email: user.email,
          resetUrl,
          languagePreference: user.languagePreference
        });
      } else if (ENV.nodeEnv === 'development') {
        console.log(`[PASSWORD RESET] ${user.email}: ${resetUrl}`);
      } else {
        throw new Error('Password recovery requires email configuration');
      }
    } catch (error) {
      await tokenRepository.delete({ id: resetToken.id });
      console.error('[PASSWORD RESET] Email delivery failed:', error instanceof Error ? error.message : error);
      return res.status(202).json(genericResponse);
    }
    return res.status(202).json(genericResponse);
  }

  async resetPassword(req: Request, res: Response) {
    const token = typeof req.body?.token === 'string' ? req.body.token : '';
    const password = req.body?.password;
    if (!/^[a-f0-9]{64}$/.test(token)) return res.status(400).json({ error: 'Invalid or expired reset link' });
    try {
      validatePassword(password);
    } catch (error) {
      return res.status(400).json({ error: error instanceof Error ? error.message : 'Invalid password' });
    }
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const result = await AppDataSource.transaction(async manager => {
      const resetRepository = manager.getRepository(PasswordResetToken);
      const resetToken = await resetRepository.findOne({
        where: { tokenHash },
        lock: { mode: 'pessimistic_write' }
      });
      if (!resetToken || resetToken.usedAt || resetToken.expiresAt.getTime() <= Date.now()) return 'invalid' as const;
      const user = await manager.getRepository(User).findOne({
        where: { id: resetToken.userId },
        lock: { mode: 'pessimistic_write' }
      });
      if (!user) return 'invalid' as const;
      user.password = await bcrypt.hash(password, 10);
      user.tokenVersion += 1;
      await manager.getRepository(User).save(user);
      await resetRepository.update({ userId: user.id, usedAt: IsNull() }, { usedAt: new Date() });
      return { kind: 'updated' as const, email: user.email, languagePreference: user.languagePreference };
    });
    if (result === 'invalid') return res.status(400).json({ error: 'Invalid or expired reset link' });
    notifyPasswordChanged({ email: result.email, languagePreference: result.languagePreference });
    return res.json({ message: t(req.body?.language || result.languagePreference, 'passwordResetSuccess') });
  }
}
