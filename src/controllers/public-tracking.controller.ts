import { Request, Response } from 'express';
import { AppDataSource } from '../config/database.js';
import { ApplicationStatus, WorkVisaApplication } from '../models/application.entity.js';

const APPLICATION_NUMBER_PATTERN = /^VA-\d{4}-\d{6}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class PublicTrackingController {
  async lookup(req: Request, res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    const applicationNumber = typeof req.body.applicationNumber === 'string'
      ? req.body.applicationNumber.trim().toUpperCase()
      : '';
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!APPLICATION_NUMBER_PATTERN.test(applicationNumber)
      || email.length > 254
      || !EMAIL_PATTERN.test(email)) {
      return res.status(400).json({ error: 'Enter a valid application number and email address' });
    }

    const application = await AppDataSource.getRepository(WorkVisaApplication).findOne({
      where: { applicationNumber }
    });
    const applicantEmail = typeof application?.formData?.email === 'string'
      ? application.formData.email.trim().toLowerCase()
      : '';
    if (!application?.userId || application.status === ApplicationStatus.DRAFT || applicantEmail !== email) {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(404).json({ error: 'No matching application was found' });
    }

    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      applicationNumber: application.applicationNumber,
      status: application.status
    });
  }
}
