import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import authRoutes from './routes/auth.routes.js';
import adminRoutes from './routes/admin.routes.js';
import applicationRoutes from './routes/application.routes.js';
import paymentRoutes from './routes/payment.routes.js';
import { PaymentController } from './controllers/payment.controller.js';
import documentRoutes from './routes/document.routes.js';
import caseworkRoutes from './routes/casework.routes.js';
import publicTrackingRoutes from './routes/public-tracking.routes.js';
import publicSettingsRoutes from './routes/public-settings.routes.js';
import assessmentRoutes from './routes/assessment.routes.js';
import { AppDataSource } from './config/database.js';

export function createApp() {
  const app = express();
  app.use(helmet({ crossOriginResourcePolicy: false }));
  app.use(cors());
  app.post('/api/payments/webhook', express.raw({ type: 'application/json' }), (req, res) =>
    new PaymentController().webhook(req, res)
  );
  app.use(express.json());
  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
  app.get('/api/ready', async (_req, res) => {
    try {
      await AppDataSource.query('SELECT 1');
      return res.json({ status: 'ready' });
    } catch (error) {
      console.error('[READINESS CHECK] Database unavailable:', error instanceof Error ? error.message : error);
      return res.status(503).json({ status: 'not_ready', dependency: 'database' });
    }
  });
  app.use('/api/auth', authRoutes);
  app.use('/api/assessments', assessmentRoutes);
  app.use('/api/public', publicTrackingRoutes);
  app.use('/api/public/settings', publicSettingsRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/applications', applicationRoutes);
  app.use('/api/payments', paymentRoutes);
  app.use('/api/documents', documentRoutes);
  app.use('/api/applications', caseworkRoutes);
  app.use((error: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[HTTP ERROR]', error.message);
    const isClientError = error.name === 'MulterError' || error.message.startsWith('Only PDF');
    return res.status(isClientError ? 400 : 500).json({
      error: isClientError ? error.message : 'An unexpected server error occurred'
    });
  });
  return app;
}
