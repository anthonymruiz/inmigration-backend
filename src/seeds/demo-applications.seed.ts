import bcrypt from 'bcryptjs';
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AppDataSource } from '../config/database.js';
import { ApplicationAppointment } from '../models/application-appointment.entity.js';
import { ApplicationDocument } from '../models/application-document.entity.js';
import { ApplicationMessage } from '../models/application-message.entity.js';
import { ApplicationStatus, WorkVisaApplication } from '../models/application.entity.js';
import { User, UserRole } from '../models/user.entity.js';

const demoApplicants = [
  { username: 'demo_sofia', email: 'sofia.demo@workvisaconnect.local', status: ApplicationStatus.IN_REVIEW, destination: 'Alemania', program: 'EU Blue Card' },
  { username: 'demo_andres', email: 'andres.demo@workvisaconnect.local', status: ApplicationStatus.PENDING_PAYMENT, destination: 'Estados Unidos', program: 'EB-2 NIW' },
  { username: 'demo_camila', email: 'camila.demo@workvisaconnect.local', status: ApplicationStatus.PROCESSED, destination: 'Alemania', program: 'Chancenkarte' },
  { username: 'demo_valeria', email: 'valeria.demo@workvisaconnect.local', status: ApplicationStatus.APPROVED, destination: 'Países Bajos', program: 'Highly Skilled Migrant' }
];

export async function seedDemoApplications(): Promise<void> {
  if (process.env.NODE_ENV === 'production') return;
  const users = AppDataSource.getRepository(User);
  const applications = AppDataSource.getRepository(WorkVisaApplication);
  const messages = AppDataSource.getRepository(ApplicationMessage);
  const appointments = AppDataSource.getRepository(ApplicationAppointment);
  const documents = AppDataSource.getRepository(ApplicationDocument);
  const password = await bcrypt.hash('Demo1234!', 10);

  for (const [index, demo] of demoApplicants.entries()) {
    let user = await users.findOne({ where: { username: demo.username } });
    if (!user) {
      user = await users.save(users.create({
        username: demo.username,
        email: demo.email,
        password,
        role: UserRole.USER,
        languagePreference: 'es',
        emailVerified: true
      }));
    }

    const applicationNumber = `VA-DEMO-${new Date().getFullYear()}-${String(index + 1).padStart(2, '0')}`;
    const formData = {
      firstName: demo.username.replace('demo_', ''),
      lastName: 'Demo',
      email: demo.email,
      education: 'Master’s degree',
      experience: 6,
      demoRecord: true
    };
    let application = await applications.findOne({ where: { applicationNumber } });
    if (!application) {
      application = await applications.save(applications.create({
        applicationNumber,
        userId: user.id,
        status: demo.status,
        type: 'work',
        destination: demo.destination,
        program: demo.program,
        assignedLawyer: index % 2 === 0 ? 'Elena Vargas' : null,
        formData
      }));
    } else {
      let updateDemo = false;
      if (!application.formData || Object.keys(application.formData).length === 0) {
        application.formData = formData;
        updateDemo = true;
      }
      if (application.destination === 'Unión Europea') {
        application.destination = demo.destination;
        updateDemo = true;
      }
      if (updateDemo) await applications.save(application);
    }

    if (!await messages.exist({ where: { applicationId: application.id } })) {
      await messages.save(messages.create({
        applicationId: application.id,
        senderId: user.id,
        message: 'Demo expediente de desarrollo. No corresponde a una solicitud real.'
      }));
    }

    if (index === 0 && !await appointments.exist({ where: { applicationId: application.id } })) {
      const scheduledAt = new Date();
      scheduledAt.setDate(scheduledAt.getDate() + 7);
      scheduledAt.setHours(15, 0, 0, 0);
      await appointments.save(appointments.create({
        applicationId: application.id,
        scheduledAt,
        notes: 'Cita de orientación — demo'
      }));
    }

    if (index === 0) {
      const directory = join(process.cwd(), 'uploads');
      mkdirSync(directory, { recursive: true });
      for (const [documentType, originalName] of [
        ['passport', 'DEMO-passport-sample.pdf'],
        ['education', 'DEMO-education-sample.pdf']
      ]) {
        if (await documents.exist({ where: { applicationId: application.id, documentType } })) continue;
        const storedName = `${application.id}-${documentType}-demo.pdf`;
        const path = join(directory, storedName);
        if (!existsSync(path)) writeFileSync(path, createDemoPdf(documentType));
        await documents.save(documents.create({
          applicationId: application.id,
          userId: user.id,
          originalName,
          storedName,
          mimeType: 'application/pdf',
          documentType,
          size: statSync(path).size,
          status: 'pending_review'
        }));
      }
    }
  }
}

function createDemoPdf(documentType: string): Buffer {
  const content = `BT /F1 16 Tf 55 700 Td (DEMO ONLY - NOT A REAL ${documentType.toUpperCase()} DOCUMENT) Tj ET\n`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}endstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  ];
  let output = '%PDF-1.4\n';
  const offsets = [0];
  for (const [index, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(output));
    output += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(output);
  output += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) output += `${String(offset).padStart(10, '0')} 00000 n \n`;
  output += `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(output);
}
