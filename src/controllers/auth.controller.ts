import { Request, Response } from 'express';
import { AppDataSource } from '../config/database.js';
import { ENV } from '../config/env.js';
import { t } from '../langs/i18n.js';
import { User } from '../models/user.entity.js';
import { AuthService } from '../services/auth.service.js';
import { OtpConfigurationError, OtpDeliveryError, OtpRateLimitError, OtpService } from '../services/otp.service.js';
import { AuthRequest } from '../middlewares/auth.middleware.js';

const authService = new AuthService();
const otpService = new OtpService();

export class AuthController {
  async register(req: Request, res: Response) {
    const languagePreference = req.body.languagePreference === 'es' ? 'es' : 'en';
    try {
      const { email, username, password } = req.body;
      if (!email || !username || !password) return res.status(400).json({ error: 'Email, username and password are required' });
      const user = await authService.register(email, username, password, languagePreference);
      try {
        if (ENV.otpEnabled) await otpService.send(user.email, user.languagePreference === 'es' ? 'es' : 'en');
      } catch (error) {
        await AppDataSource.getRepository(User).delete({ id: user.id });
        throw error;
      }
      const otpRequired = ENV.otpEnabled;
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
      return res.status(401).json({ error: t(req.headers['accept-language'] as string, 'invalidCredentials') });
    }
  }

  async sendOtp(req: Request, res: Response) {
    if (!ENV.otpEnabled) return res.json({ enabled: false, message: 'OTP verification is disabled' });
    if (typeof req.body.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(req.body.email)) {
      return res.status(400).json({ error: 'A valid email address is required' });
    }
    const user = await AppDataSource.getRepository(User).findOne({ where: { email: req.body.email.toLowerCase() } });
    if (!user || user.emailVerified) {
      return res.json({ enabled: true, message: t(req.body.language || 'en', 'otpSent') });
    }
    try {
      await otpService.send(user.email, user.languagePreference === 'es' ? 'es' : 'en');
    } catch (error) {
      if (error instanceof OtpRateLimitError) {
        const language = user.languagePreference === 'es' ? 'es' : 'en';
        return res.status(429).json({
          error: t(language, 'otpRateLimit').replace('{seconds}', String(error.retryAfterSeconds)),
          retryAfterSeconds: error.retryAfterSeconds
        });
      }
      if (error instanceof OtpConfigurationError || error instanceof OtpDeliveryError) {
        return res.status(503).json({ error: error.message });
      }
      throw error;
    }
    return res.json({ enabled: true, message: t(req.body.language || 'en', 'otpSent') });
  }

  async verifyOtp(req: Request, res: Response) {
    if (!ENV.otpEnabled) return res.json({ enabled: false, verified: true, message: 'OTP verification is disabled' });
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
    return res.json({ enabled: true, verified: true });
  }

  async updateLanguage(req: AuthRequest, res: Response) {
    const language = req.body.language;
    if (!['en', 'es'].includes(language)) return res.status(400).json({ error: 'Language must be en or es' });
    const result = await AppDataSource.getRepository(User).update({ id: req.auth!.sub }, { languagePreference: language });
    if (!result.affected) return res.status(404).json({ error: 'User not found' });
    return res.json({ languagePreference: language });
  }
}
