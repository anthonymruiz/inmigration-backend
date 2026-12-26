import bcrypt from 'bcryptjs';
import nodemailer from 'nodemailer';
import { AppDataSource } from '../config/database.js';
import { ENV } from '../config/env.js';
import { t } from '../langs/i18n.js';
import type { SupportedLanguage } from '../langs/i18n.js';
import { EmailOtp } from '../models/otp.entity.js';

export class OtpConfigurationError extends Error {}
export class OtpDeliveryError extends Error {}
export class OtpRateLimitError extends Error {
  constructor(readonly retryAfterSeconds: number) {
    super('A verification code was sent recently');
  }
}

export class OtpService {
  async send(email: string, language: SupportedLanguage = 'en') {
    if (!ENV.otpEnabled) return { enabled: false };
    const smtpHost = process.env.SMTP_HOST;
    const from = process.env.SMTP_FROM || process.env.SMTP_USER;
    if (!smtpHost && ENV.nodeEnv !== 'development') {
      throw new OtpConfigurationError('Email verification requires SMTP_HOST outside development');
    }
    if (smtpHost && !from) {
      throw new OtpConfigurationError('Email verification requires SMTP_FROM or SMTP_USER');
    }

    const code = String(Math.floor(100000 + Math.random() * 900000));
    const repository = AppDataSource.getRepository(EmailOtp);
    const normalizedEmail = email.toLowerCase();
    const latest = await repository.findOne({
      where: { email: normalizedEmail, used: false },
      order: { createdAt: 'DESC' }
    });
    if (latest) {
      const elapsed = Date.now() - latest.createdAt.getTime();
      if (elapsed < 60_000) throw new OtpRateLimitError(Math.ceil((60_000 - elapsed) / 1000));
    }
    const otp = repository.create({
      email: normalizedEmail,
      codeHash: await bcrypt.hash(code, 10),
      expiresAt: new Date(Date.now() + ENV.otpExpirationMinutes * 60 * 1000)
    });
    await repository.save(otp);

    if (smtpHost) {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: Number(process.env.SMTP_PORT || 587),
        auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined
      });
      try {
        await transporter.sendMail({
          from,
          to: email,
          subject: t(language, 'otpEmailSubject'),
          text: t(language, 'otpEmailBody').replace('{code}', code)
        });
      } catch (error) {
        await repository.delete({ id: otp.id });
        console.error('[OTP] Verification email delivery failed:', error instanceof Error ? error.message : error);
        throw new OtpDeliveryError('Verification email could not be sent. Check SMTP settings and try again.');
      }
    } else {
      console.log(`[OTP] ${email}: ${code}`);
    }
    return { enabled: true };
  }

  async verify(email: string, code: string) {
    if (!ENV.otpEnabled) return true;
    const repository = AppDataSource.getRepository(EmailOtp);
    const otp = await repository.findOne({
      where: { email: email.toLowerCase(), used: false },
      order: { createdAt: 'DESC' }
    });
    if (!otp || otp.expiresAt.getTime() < Date.now() || !(await bcrypt.compare(code, otp.codeHash))) return false;
    otp.used = true;
    await repository.save(otp);
    return true;
  }
}
