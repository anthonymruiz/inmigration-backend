import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { ENV } from './env.js';
import { User } from '../models/user.entity.js';
import { EmailOtp } from '../models/otp.entity.js';
import { WorkVisaApplication } from '../models/application.entity.js';
import { Payment } from '../models/payment.entity.js';
import { ApplicationDocument } from '../models/application-document.entity.js';
import { ApplicationMessage } from '../models/application-message.entity.js';
import { ApplicationAppointment } from '../models/application-appointment.entity.js';
import { PaymentWebhookEvent } from '../models/payment-webhook-event.entity.js';
import { GlobalSettings } from '../models/global-settings.entity.js';
import { GlobalSettingsChange } from '../models/global-settings-change.entity.js';
import { ProfileAssessment } from '../models/profile-assessment.entity.js';
import { ApplicationAuditEvent } from '../models/application-audit-event.entity.js';
import { ApplicationRequirement } from '../models/application-requirement.entity.js';
import { ApplicationNote } from '../models/application-note.entity.js';
import { PasswordResetToken } from '../models/password-reset-token.entity.js';

export const AppDataSource = new DataSource({
  type: 'mysql',
  host: ENV.db.host,
  port: ENV.db.port,
  username: ENV.db.user,
  password: ENV.db.pass,
  database: ENV.db.name,
  synchronize: ENV.nodeEnv === 'development',
  migrationsRun: true,
  entities: [
    User, EmailOtp, WorkVisaApplication, Payment, PaymentWebhookEvent, GlobalSettings, GlobalSettingsChange,
    ApplicationDocument, ApplicationMessage, ApplicationAppointment, ProfileAssessment, ApplicationAuditEvent,
    ApplicationRequirement, ApplicationNote, PasswordResetToken
  ],
  migrations: ENV.nodeEnv === 'production' ? ['dist/migrations/*.js'] : ['src/migrations/*.ts']
});
