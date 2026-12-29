import bcrypt from 'bcryptjs';
import { AppDataSource } from '../config/database.js';
import { ENV } from '../config/env.js';
import { resolveLocale } from '../langs/i18n.js';
import type { SupportedLanguage } from '../langs/i18n.js';
import { EmailOtp } from '../models/otp.entity.js';
import { buildOtpEmail } from './email-templates.js';
import { EmailConfigurationError, emailService, isEmailConfigured } from './email.service.js';
import { resolveProjectName } from './notification-email.service.js';

export class OtpConfigurationError extends Error {}
export class OtpDeliveryError extends Error {}
export class OtpRateLimitError extends Error {
  constructor(readonly retryAfterSeconds: number) {
    super('A verification code was sent recently');
  }
}

export class OtpService {
  async send(email: string, language?: SupportedLanguage | string | null) {
    if (!ENV.otpEnabled) return { enabled: false };
    const locale = resolveLocale(language);
    const provider = (process.env.EMAIL_PROVIDER ?? ENV.emailProvider).trim().toLowerCase();
    const smtpHost = (process.env.SMTP_HOST ?? ENV.smtpHost).trim();
    const from = (
      process.env.EMAIL_FROM_ADDRESS
      || process.env.SMTP_FROM
      || process.env.SMTP_USER
      || ENV.emailFromAddress
    ).trim();

    if (provider === 'smtp' && !smtpHost && ENV.nodeEnv !== 'development') {
      throw new OtpConfigurationError('Email verification requires SMTP_HOST outside development');
    }
    if (provider === 'smtp' && smtpHost && !from) {
      throw new OtpConfigurationError('Email verification requires EMAIL_FROM_ADDRESS, SMTP_FROM or SMTP_USER');
    }
    if (!isEmailConfigured(ENV) && ENV.nodeEnv !== 'development') {
      throw new OtpConfigurationError('Email verification requires configured email delivery outside development');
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

    const projectName = await resolveProjectName();
    const rendered = buildOtpEmail({
      recipient: email,
      code,
      expiryMinutes: ENV.otpExpirationMinutes,
      locale,
      projectName,
      traceId: `otp-${otp.id}`
    });

    if (isEmailConfigured(ENV) || ENV.emailDryRun) {
      try {
        await emailService.sendEmail({
          to: email,
          ...rendered
        });
      } catch (error) {
        await repository.delete({ id: otp.id });
        if (error instanceof EmailConfigurationError) {
          throw new OtpConfigurationError(error.message);
        }
        console.error('[OTP] Verification email delivery failed:', error instanceof Error ? error.message : error);
        throw new OtpDeliveryError('Verification email could not be sent. Check email settings and try again.');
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
