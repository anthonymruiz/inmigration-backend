import assert from 'node:assert/strict';
import { once } from 'node:events';
import { unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { createApp } from '../app.js';
import { AppDataSource } from '../config/database.js';
import { ENV } from '../config/env.js';
import { ApplicationAppointment } from '../models/application-appointment.entity.js';
import { ApplicationDocument } from '../models/application-document.entity.js';
import { ApplicationMessage } from '../models/application-message.entity.js';
import { EmailOtp } from '../models/otp.entity.js';
import { ApplicationStatus, WorkVisaApplication } from '../models/application.entity.js';
import { Payment, PaymentStatus } from '../models/payment.entity.js';
import { GlobalSettings } from '../models/global-settings.entity.js';
import { GlobalSettingsChange } from '../models/global-settings-change.entity.js';
import { PaymentWebhookEvent } from '../models/payment-webhook-event.entity.js';
import { User, UserRole } from '../models/user.entity.js';
import { ProfileAssessment } from '../models/profile-assessment.entity.js';
import { ApplicationAuditEvent } from '../models/application-audit-event.entity.js';
import { ApplicationNote } from '../models/application-note.entity.js';
import { ApplicationRequirement } from '../models/application-requirement.entity.js';
import { PasswordResetToken } from '../models/password-reset-token.entity.js';
import { AuthService } from '../services/auth.service.js';
import Stripe from 'stripe';
import jwt from 'jsonwebtoken';
import { seedAdmin, seedGlobalSettings } from '../scripts/seed.js';
import { seedDemoApplications } from '../seeds/demo-applications.seed.js';
import { expirePendingPaymentApplication } from '../services/application-expiration.service.js';

const testId = Math.random().toString(36).slice(2, 10);
const email = `test-${testId}@example.test`;
const username = `t${testId}`;
let server: ReturnType<ReturnType<typeof createApp>['listen']>;
let api: string;
let userId: string;
let roleCandidateId = '';
let applicationId: string;
let reapplyApplicationId = '';
let assessmentId = '';
const auditIdsBefore = new Set<string>();
const paginationUserIds: string[] = [];
const accountingPaymentIds: string[] = [];
const additionalApplicationIds: string[] = [];
const guestApplicationIds: string[] = [];
let token: string;
let adminToken: string;
let originalGlobalPriceCents: number | undefined;
let originalSiteSettings: { projectName: string; address: string; phone: string } | undefined;
const globalSettingsChangeIds: string[] = [];
const webhookEventIds: string[] = [];

async function request(path: string, init: RequestInit = {}) {
  const response = await fetch(`${api}${path}`, init);
  const text = await response.text();
  let body: any;
  try { body = JSON.parse(text); } catch { body = text; }
  return { response, body };
}

async function exerciseSignedStripeWebhook(amount: number): Promise<string> {
  const payments = AppDataSource.getRepository(Payment);
  const payment = await payments.save(payments.create({
    applicationId,
    userId,
    provider: 'stripe',
    environment: 'test',
    status: PaymentStatus.PENDING,
    stripeSessionId: `cs_test_${testId}`,
    stripePaymentIntentId: null,
    providerReference: `cs_test_${testId}`,
    amount,
    refundedAmount: 0,
    currency: 'usd',
    reportEmailStatus: 'not_required',
    reportEmailSentAt: null,
    paidAt: null
  }));
  const eventId = `evt_test_${testId}`;
  const webhookSecret = 'whsec_integration_test_secret';
  const previousMode = ENV.paymentMode;
  const previousSecretKey = ENV.stripeSecretKey;
  const previousWebhookSecret = ENV.stripeWebhookSecret;
  ENV.paymentMode = 'stripe';
  ENV.stripeSecretKey = 'sk_test_webhook_signature_verification';
  ENV.stripeWebhookSecret = webhookSecret;

  try {
    const sessionObject = {
      id: payment.stripeSessionId,
      object: 'checkout.session',
      amount_total: amount,
      currency: 'usd',
      metadata: { paymentId: payment.id, applicationId, userId },
      payment_status: 'paid',
      payment_intent: `pi_test_${testId}`
    };
    const stripe = new Stripe(ENV.stripeSecretKey);
    const sendEvent = async (id: string, type: string, object: Record<string, unknown>, signatureOverride?: string) => {
      const payload = JSON.stringify({
        id,
        object: 'event',
        api_version: '2025-05-28.basil',
        created: Math.floor(Date.now() / 1000),
        data: { object },
        livemode: false,
        pending_webhooks: 1,
        request: { id: null, idempotency_key: null },
        type
      });
      const signature = signatureOverride || stripe.webhooks.generateTestHeaderString({ payload, secret: webhookSecret });
      return request('/payments/webhook', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'stripe-signature': signature },
        body: payload
      });
    };
    const invalidSignature = await sendEvent(eventId, 'checkout.session.completed', sessionObject, 'invalid');
    assert.equal(invalidSignature.response.status, 400);
    const firstDelivery = await sendEvent(eventId, 'checkout.session.completed', sessionObject);
    assert.equal(firstDelivery.response.status, 200);
    assert.equal(firstDelivery.body.duplicate, false);
    const retry = await sendEvent(eventId, 'checkout.session.completed', sessionObject);
    assert.equal(retry.response.status, 200);
    assert.equal(retry.body.duplicate, true);
    const storedPayment = await payments.findOneByOrFail({ id: payment.id });
    assert.equal(storedPayment.status, 'paid');
    assert.ok(storedPayment.paidAt);
    webhookEventIds.push(eventId);
    for (const [refundId, refundAmount] of [
      [`evt_refund_partial_${testId}`, Math.floor(amount / 2)],
      [`evt_refund_full_${testId}`, amount]
    ] as const) {
      const refund = await sendEvent(refundId, 'charge.refunded', {
        id: `ch_test_${testId}`,
        object: 'charge',
        amount,
        amount_refunded: refundAmount,
        currency: 'usd',
        payment_intent: `pi_test_${testId}`
      });
      assert.equal(refund.response.status, 200);
      webhookEventIds.push(refundId);
    }
    const refundedPayment = await payments.findOneByOrFail({ id: payment.id });
    assert.equal(refundedPayment.status, 'refunded');
    assert.equal(refundedPayment.refundedAmount, amount);
    return payment.id;
  } finally {
    ENV.paymentMode = previousMode;
    ENV.stripeSecretKey = previousSecretKey;
    ENV.stripeWebhookSecret = previousWebhookSecret;
  }
}

function json(tokenValue: string | undefined, body: unknown, method = 'POST'): RequestInit {
  return {
    method,
    headers: { 'content-type': 'application/json', ...(tokenValue ? { authorization: `Bearer ${tokenValue}` } : {}) },
    body: JSON.stringify(body)
  };
}

before(async () => {
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  await seedAdmin();
  await seedGlobalSettings();
  await seedDemoApplications();
  for (const event of await AppDataSource.getRepository(ApplicationAuditEvent).find({ select: { id: true } })) {
    auditIdsBefore.add(event.id);
  }
  const app = createApp();
  server = app.listen(0);
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  api = `http://127.0.0.1:${address.port}/api`;
});

after(async () => {
  if (server) await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  if (AppDataSource.isInitialized) {
    if (originalGlobalPriceCents !== undefined) {
      await AppDataSource.getRepository(GlobalSettings).update(
        { id: 'global' },
        { applicationPriceCents: originalGlobalPriceCents, updatedBy: null }
      );
    }
    if (originalSiteSettings) {
      await AppDataSource.getRepository(GlobalSettings).update(
        { id: 'global' },
        { ...originalSiteSettings, updatedBy: null }
      );
    }
    if (globalSettingsChangeIds.length) {
      await AppDataSource.getRepository(GlobalSettingsChange).delete(globalSettingsChangeIds);
    }
    if (webhookEventIds.length) {
      await AppDataSource.getRepository(PaymentWebhookEvent).delete(webhookEventIds);
    }
    if (accountingPaymentIds.length) {
      await AppDataSource.getRepository(Payment).delete(accountingPaymentIds);
    }
    const auditEvents = await AppDataSource.getRepository(ApplicationAuditEvent).find({ select: { id: true } });
    const newAuditIds = auditEvents.map(event => event.id).filter(id => !auditIdsBefore.has(id));
    if (newAuditIds.length) await AppDataSource.getRepository(ApplicationAuditEvent).delete(newAuditIds);
  }
  for (const id of guestApplicationIds) {
    const documents = await AppDataSource.getRepository(ApplicationDocument).find({ where: { applicationId: id } });
    for (const document of documents) {
      await unlink(join(process.cwd(), 'uploads', document.storedName)).catch(error => {
        if (error.code !== 'ENOENT') throw error;
      });
    }
    await AppDataSource.getRepository(ApplicationDocument).delete({ applicationId: id });
    await AppDataSource.getRepository(ApplicationNote).delete({ applicationId: id });
    await AppDataSource.getRepository(ApplicationRequirement).delete({ applicationId: id });
    await AppDataSource.getRepository(ApplicationAuditEvent).delete({ applicationId: id });
    await AppDataSource.getRepository(WorkVisaApplication).delete({ id });
  }
  if (roleCandidateId && AppDataSource.isInitialized) {
    await AppDataSource.getRepository(PasswordResetToken).delete({ userId: roleCandidateId });
    await AppDataSource.getRepository(ProfileAssessment).delete({ userId: roleCandidateId });
    await AppDataSource.getRepository(User).delete({ id: roleCandidateId });
  }
  if (paginationUserIds.length && AppDataSource.isInitialized) {
    await AppDataSource.getRepository(User).delete(paginationUserIds);
  }
  if (userId && AppDataSource.isInitialized) {
    await AppDataSource.getRepository(PasswordResetToken).delete({ userId });
    await AppDataSource.getRepository(ProfileAssessment).delete({ userId });
    const documents = await AppDataSource.getRepository(ApplicationDocument).find({ where: { userId } });
    for (const document of documents) {
      await unlink(join(process.cwd(), 'uploads', document.storedName)).catch(error => {
        if (error.code !== 'ENOENT') throw error;
      });
    }
    await AppDataSource.getRepository(ApplicationDocument).delete({ userId });
    await AppDataSource.getRepository(ApplicationMessage).delete({ senderId: userId });
    if (applicationId) {
      await AppDataSource.getRepository(ApplicationNote).delete({ applicationId });
      await AppDataSource.getRepository(ApplicationRequirement).delete({ applicationId });
      await AppDataSource.getRepository(ApplicationAuditEvent).delete({ applicationId });
      await AppDataSource.getRepository(ApplicationAppointment).delete({ applicationId });
      await AppDataSource.getRepository(Payment).delete({ applicationId });
      await AppDataSource.getRepository(WorkVisaApplication).delete({ id: applicationId });
    }
    for (const id of additionalApplicationIds) {
      await AppDataSource.getRepository(ApplicationNote).delete({ applicationId: id });
      await AppDataSource.getRepository(ApplicationRequirement).delete({ applicationId: id });
      await AppDataSource.getRepository(ApplicationAuditEvent).delete({ applicationId: id });
      await AppDataSource.getRepository(ApplicationAppointment).delete({ applicationId: id });
      await AppDataSource.getRepository(Payment).delete({ applicationId: id });
      await AppDataSource.getRepository(WorkVisaApplication).delete({ id });
    }
    await AppDataSource.getRepository(User).delete({ id: userId });
  }
  if (AppDataSource.isInitialized) await AppDataSource.destroy();
});

test('auth, case workflow, documents, payment lifecycle and administration', async () => {
  const invalidRegistration = await request('/auth/register', json(undefined, {
    email, username, password: 'short', languagePreference: 'es'
  }));
  assert.equal(invalidRegistration.response.status, 400);

  const registration = await request('/auth/register', json(undefined, {
    email, username, password: 'SafeTestPass123', languagePreference: 'es'
  }));
  assert.equal(registration.response.status, 201);
  assert.equal(registration.body.otpRequired, ENV.otpEnabled);
  assert.equal(typeof registration.body.token === 'string', !ENV.otpEnabled);
  assert.equal(registration.body.user.languagePreference, 'es');
  userId = registration.body.user.id;

  const duplicate = await request('/auth/register', json(undefined, {
    email, username, password: 'SafeTestPass123'
  }));
  assert.equal(duplicate.response.status, 400);

  const duplicateEmail = await request('/auth/register', json(undefined, {
    email, username: `${username}_other`, password: 'SafeTestPass123', languagePreference: 'es'
  }));
  assert.equal(duplicateEmail.response.status, 400);
  assert.equal(duplicateEmail.body.code, 'EMAIL_ALREADY_EXISTS');
  assert.equal(duplicateEmail.body.error, 'Este correo electrónico ya está registrado.');

  const duplicateUsername = await request('/auth/register', json(undefined, {
    email: `other-${testId}@example.test`, username, password: 'SafeTestPass123'
  }));
  assert.equal(duplicateUsername.response.status, 400);
  assert.equal(duplicateUsername.body.code, 'USERNAME_ALREADY_EXISTS');

  const login = await request('/auth/login', json(undefined, { login: email, password: 'SafeTestPass123' }));
  assert.equal(login.response.status, 200);
  token = login.body.token;
  const decodedToken = jwt.decode(token);
  assert.ok(decodedToken && typeof decodedToken === 'object');
  assert.equal(decodedToken.exp, undefined);
  const activeSession = await request('/auth/session', {
    headers: { authorization: `Bearer ${token}` }
  });
  assert.equal(activeSession.response.status, 200);
  assert.equal(activeSession.body.user.id, userId);
  const logout = await request('/auth/logout', json(token, {}, 'POST'));
  assert.equal(logout.response.status, 200);
  assert.equal(logout.body.loggedOut, true);
  assert.equal((await request('/auth/session', {
    headers: { authorization: `Bearer ${token}` }
  })).response.status, 401);
  const relogin = await request('/auth/login', json(undefined, { login: email, password: 'SafeTestPass123' }));
  assert.equal(relogin.response.status, 200);
  token = relogin.body.token;
  const failedLogin = await request('/auth/login', json(undefined, { login: email, password: 'wrong-password' }));
  assert.equal(failedLogin.response.status, 401);

  const adminLogin = await request('/auth/login', json(undefined, { login: 'admin', password: 'admin' }));
  assert.equal(adminLogin.response.status, 200);
  adminToken = adminLogin.body.token;
  assert.equal(adminLogin.body.user.role, 'superadmin');
  const assessment = await request('/assessments', json(token, {
    destination: 'Estados Unidos',
    region: 'us',
    program: 'EB-2 NIW',
    profession: 'software_engineering',
    education: 'masters',
    experience: 7,
    language: 'advanced',
    score: 100,
    completed: true
  }));
  assert.equal(assessment.response.status, 201);
  assert.equal(assessment.body.offer, null);
  assessmentId = assessment.body.id;
  const assessmentList = await request('/assessments', { headers: { authorization: `Bearer ${token}` } });
  assert.equal(assessmentList.response.status, 200);
  assert.equal(assessmentList.body.length, 1);
  const inaccessibleAssessment = await request(`/assessments/${assessmentId}`, {
    headers: { authorization: `Bearer ${adminToken}` }
  });
  assert.equal(inaccessibleAssessment.response.status, 403);

  const authService = new AuthService();
  const roleCandidate = await authService.register(
    `admin-target-${testId}@example.test`,
    `candidate_${testId}`,
    'CandidatePass123'
  );
  roleCandidate.emailVerified = true;
  roleCandidate.tokenVersion = 0;
  await AppDataSource.getRepository(User).save(roleCandidate);
  roleCandidateId = roleCandidate.id;
  const candidateToken = authService.generateToken(roleCandidate);
  const testUsers = AppDataSource.getRepository(User);
  for (let index = 0; index < 11; index += 1) {
    const paginationUser = testUsers.create({
      username: `page_${testId}_${index}`,
      email: `page_${testId}_${index}@example.test`,
      password: 'not-used-for-login',
      languagePreference: 'en',
      role: UserRole.USER,
      emailVerified: true,
      accessBlocked: false,
      tokenVersion: 0
    });
    await testUsers.save(paginationUser);
    paginationUserIds.push(paginationUser.id);
  }
  const usersPageOne = await request('/admin/users?page=1', {
    headers: { authorization: `Bearer ${adminToken}` }
  });
  const usersPageTwo = await request('/admin/users?page=2', {
    headers: { authorization: `Bearer ${adminToken}` }
  });
  assert.equal(usersPageOne.response.status, 200);
  assert.equal(usersPageOne.body.pageSize, 10);
  assert.ok(usersPageOne.body.totalPages >= 2);
  assert.equal(usersPageOne.body.items.length, 10);
  assert.equal(usersPageTwo.body.page, 2);
  assert.ok(usersPageTwo.body.items.length > 0);
  assert.equal(
    usersPageOne.body.items.some((item: { id: string }) =>
      usersPageTwo.body.items.some((other: { id: string }) => item.id === other.id)),
    false
  );
  assert.equal((await request('/admin/users?page=0', {
    headers: { authorization: `Bearer ${adminToken}` }
  })).response.status, 400);
  const deniedUserSearch = await request('/admin/users?search=' + encodeURIComponent(roleCandidate.username), {
    headers: { authorization: `Bearer ${token}` }
  });
  assert.equal(deniedUserSearch.response.status, 403);
  const deniedRoleAssignment = await request(`/admin/users/${roleCandidate.id}/role`, json(token, { role: 'admin' }, 'PATCH'));
  assert.equal(deniedRoleAssignment.response.status, 403);
  const candidateSearch = await request('/admin/users?search=' + encodeURIComponent(roleCandidate.username), {
    headers: { authorization: `Bearer ${adminToken}` }
  });
  assert.equal(candidateSearch.response.status, 200);
  assert.equal(candidateSearch.body.total, 1);
  assert.equal(candidateSearch.body.items.length, 1);
  assert.equal(candidateSearch.body.items[0].role, 'user');
  assert.equal(candidateSearch.body.items[0].accessBlocked, false);
  assert.equal('password' in candidateSearch.body.items[0], false);
  const userDetails = await request(`/admin/users/${roleCandidate.id}`, {
    headers: { authorization: `Bearer ${adminToken}` }
  });
  assert.equal(userDetails.response.status, 200);
  assert.equal(userDetails.body.id, roleCandidate.id);
  assert.equal(userDetails.body.applications.length, 0);
  assert.equal('password' in userDetails.body, false);
  const promoted = await request(`/admin/users/${roleCandidate.id}/role`, json(adminToken, { role: 'admin' }, 'PATCH'));
  assert.equal(promoted.response.status, 200);
  assert.equal(promoted.body.role, 'admin');
  const administrators = await request(
    `/admin/users?role=administrators&search=${encodeURIComponent(roleCandidate.username)}`,
    { headers: { authorization: `Bearer ${adminToken}` } }
  );
  assert.equal(administrators.response.status, 200);
  assert.equal(administrators.body.total, 1);
  assert.equal(administrators.body.items.length, 1);
  assert.equal(administrators.body.items[0].role, 'admin');
  const expiredCandidateSession = await request('/admin/dashboard', {
    headers: { authorization: `Bearer ${candidateToken}` }
  });
  assert.equal(expiredCandidateSession.response.status, 401);
  const candidateAdminLogin = await request('/auth/login', json(undefined, {
    login: roleCandidate.username,
    password: 'CandidatePass123'
  }));
  assert.equal(candidateAdminLogin.response.status, 200);
  assert.equal(candidateAdminLogin.body.user.role, 'admin');
  assert.equal((await request('/admin/dashboard', {
    headers: { authorization: `Bearer ${candidateAdminLogin.body.token}` }
  })).response.status, 200);
  assert.equal((await request('/admin/users', {
    headers: { authorization: `Bearer ${candidateAdminLogin.body.token}` }
  })).response.status, 403);
  assert.equal((await request(`/admin/users/${roleCandidate.id}`, {
    headers: { authorization: `Bearer ${candidateAdminLogin.body.token}` }
  })).response.status, 200);
  const protectedSuperAdmin = await request(`/admin/users/${adminLogin.body.user.id}/role`,
    json(adminToken, { role: 'admin' }, 'PATCH'));
  assert.equal(protectedSuperAdmin.response.status, 409);
  const invalidSuperAdminAssignment = await request(`/admin/users/${roleCandidate.id}/role`,
    json(adminToken, { role: 'superadmin' }, 'PATCH'));
  assert.equal(invalidSuperAdminAssignment.response.status, 400);
  const demoted = await request(`/admin/users/${roleCandidate.id}/role`, json(adminToken, { role: 'user' }, 'PATCH'));
  assert.equal(demoted.response.status, 200);
  assert.equal(demoted.body.role, 'user');
  const removedAdministrator = await request(
    `/admin/users?role=administrators&search=${encodeURIComponent(roleCandidate.username)}`,
    { headers: { authorization: `Bearer ${adminToken}` } }
  );
  assert.equal(removedAdministrator.response.status, 200);
  assert.equal(removedAdministrator.body.total, 0);
  assert.equal(removedAdministrator.body.items.length, 0);
  const expiredPromotedSession = await request('/admin/dashboard', {
    headers: { authorization: `Bearer ${candidateAdminLogin.body.token}` }
  });
  assert.equal(expiredPromotedSession.response.status, 401);
  const candidateApplicantLogin = await request('/auth/login', json(undefined, {
    login: roleCandidate.username,
    password: 'CandidatePass123'
  }));
  assert.equal(candidateApplicantLogin.response.status, 200);
  const blockedAccount = await request(`/admin/users/${roleCandidate.id}/access`,
    json(adminToken, { blocked: true }, 'PATCH'));
  assert.equal(blockedAccount.response.status, 200);
  assert.equal(blockedAccount.body.accessBlocked, true);
  assert.equal((await request('/assessments', {
    headers: { authorization: `Bearer ${candidateApplicantLogin.body.token}` }
  })).response.status, 401);
  assert.equal((await request('/auth/login', json(undefined, {
    login: roleCandidate.username,
    password: 'CandidatePass123'
  }))).response.status, 401);
  assert.equal((await request(`/admin/users/${roleCandidate.id}/role`,
    json(adminToken, { role: 'admin' }, 'PATCH'))).response.status, 409);
  assert.equal((await request(`/admin/users/${adminLogin.body.user.id}/access`,
    json(adminToken, { blocked: true }, 'PATCH'))).response.status, 409);
  assert.equal((await request(`/admin/users/${roleCandidate.id}/access`,
    json(candidateApplicantLogin.body.token, { blocked: false }, 'PATCH'))).response.status, 401);
  const restoredAccount = await request(`/admin/users/${roleCandidate.id}/access`,
    json(adminToken, { blocked: false }, 'PATCH'));
  assert.equal(restoredAccount.response.status, 200);
  assert.equal(restoredAccount.body.accessBlocked, false);
  const restoredLogin = await request('/auth/login', json(undefined, {
    login: roleCandidate.username,
    password: 'CandidatePass123'
  }));
  assert.equal(restoredLogin.response.status, 200);
  assert.equal((await request('/admin/audit', {
    headers: { authorization: `Bearer ${restoredLogin.body.token}` }
  })).response.status, 403);
  assert.equal((await request(`/assessments/${assessmentId}`, {
    headers: { authorization: `Bearer ${restoredLogin.body.token}` }
  })).response.status, 404);
  const foreignAssessmentLink = await request('/applications', json(restoredLogin.body.token, {
    destination: 'Estados Unidos',
    program: 'EB-2 NIW',
    sourceAssessmentId: assessmentId
  }));
  assert.equal(foreignAssessmentLink.response.status, 400);

  const deniedAdmin = await request('/admin/dashboard', { headers: { authorization: `Bearer ${token}` } });
  assert.equal(deniedAdmin.response.status, 403);
  const deniedAdminApplications = await request('/applications', { headers: { authorization: `Bearer ${adminToken}` } });
  assert.equal(deniedAdminApplications.response.status, 403);
  const deniedAdminPayments = await request('/payments/applications/unknown/status', {
    headers: { authorization: `Bearer ${adminToken}` }
  });
  assert.equal(deniedAdminPayments.response.status, 403);
  const initialSettings = await request('/admin/settings', { headers: { authorization: `Bearer ${adminToken}` } });
  assert.equal(initialSettings.response.status, 200);
  assert.equal(initialSettings.body.currency, 'usd');
  assert.ok(Number.isSafeInteger(initialSettings.body.applicationPriceCents));
  originalSiteSettings = {
    projectName: initialSettings.body.projectName,
    address: initialSettings.body.address,
    phone: initialSettings.body.phone
  };
  assert.equal(typeof initialSettings.body.projectName, 'string');
  assert.equal(typeof initialSettings.body.address, 'string');
  assert.equal(typeof initialSettings.body.phone, 'string');
  originalGlobalPriceCents = initialSettings.body.applicationPriceCents;
  const publicSettings = await request('/public/settings');
  assert.equal(publicSettings.response.status, 200);
  assert.deepEqual(publicSettings.body, originalSiteSettings);
  const publicPaymentPrice = await request('/payments/price');
  assert.equal(publicPaymentPrice.response.status, 200);
  assert.deepEqual(publicPaymentPrice.body, {
    applicationPriceCents: originalGlobalPriceCents,
    currency: 'usd'
  });
  await seedGlobalSettings();
  assert.equal(
    (await AppDataSource.getRepository(GlobalSettings).findOneByOrFail({ id: 'global' })).applicationPriceCents,
    originalGlobalPriceCents
  );
  const reseededSettings = await AppDataSource.getRepository(GlobalSettings).findOneByOrFail({ id: 'global' });
  assert.deepEqual(
    { projectName: reseededSettings.projectName, address: reseededSettings.address, phone: reseededSettings.phone },
    originalSiteSettings
  );
  const unauthorizedSiteSettings = await request('/admin/settings/site', json(token, {
    projectName: 'Applicant attempt',
    address: '',
    phone: ''
  }, 'PATCH'));
  assert.equal(unauthorizedSiteSettings.response.status, 403);
  const invalidSiteSettings = await request('/admin/settings/site', json(adminToken, {
    projectName: '',
    address: '',
    phone: ''
  }, 'PATCH'));
  assert.equal(invalidSiteSettings.response.status, 400);
  const updatedSiteSettings = await request('/admin/settings/site', json(adminToken, {
    projectName: 'Updated Work Visa',
    address: '100 Main Street, Miami',
    phone: '+1 305 555 0100'
  }, 'PATCH'));
  assert.equal(updatedSiteSettings.response.status, 200);
  assert.deepEqual(
    { projectName: updatedSiteSettings.body.projectName, address: updatedSiteSettings.body.address, phone: updatedSiteSettings.body.phone },
    { projectName: 'Updated Work Visa', address: '100 Main Street, Miami', phone: '+1 305 555 0100' }
  );
  const updatedPublicSettings = await request('/public/settings');
  assert.equal(updatedPublicSettings.response.status, 200);
  assert.deepEqual(updatedPublicSettings.body, {
    projectName: 'Updated Work Visa',
    address: '100 Main Street, Miami',
    phone: '+1 305 555 0100'
  });
  const invalidPrice = await request('/admin/settings/payment', json(adminToken, { applicationPriceCents: 0 }, 'PATCH'));
  assert.equal(invalidPrice.response.status, 400);
  const applicantSettings = await request('/admin/settings/payment', json(token, { applicationPriceCents: 725 }, 'PATCH'));
  assert.equal(applicantSettings.response.status, 403);

  const language = await request('/auth/preferences/language', {
    method: 'PATCH',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ language: 'en' })
  });
  assert.equal(language.response.status, 200);
  assert.equal(language.body.languagePreference, 'en');
  for (const languageCode of ['fr', 'pt']) {
    const languageUpdate = await request('/auth/preferences/language', {
      method: 'PATCH',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ language: languageCode })
    });
    assert.equal(languageUpdate.response.status, 200);
    assert.equal(languageUpdate.body.languagePreference, languageCode);
  }
  const invalidLanguage = await request('/auth/preferences/language', {
    method: 'PATCH',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ language: 'it' })
  });
  assert.equal(invalidLanguage.response.status, 400);

  const otp = await request('/auth/otp/verify', json(undefined, { email, code: '000000' }));
  if (!ENV.otpEnabled) assert.deepEqual(otp.body, { enabled: false, verified: true, message: 'OTP verification is disabled' });
  const sendOtp = await request('/auth/otp/send', json(undefined, { email }));
  if (!ENV.otpEnabled) assert.deepEqual(sendOtp.body, { enabled: false, message: 'OTP verification is disabled' });

  const created = await request('/applications', json(token, {
    destination: 'Estados Unidos',
    program: 'EB-2 NIW',
    sourceAssessmentId: assessmentId,
    formData: { firstName: 'Test', lastName: 'Applicant' }
  }));
  assert.equal(created.response.status, 201);
  applicationId = created.body.id;
  assert.equal(created.body.sourceAssessmentId, assessmentId);
  assert.match(created.body.applicationNumber, /^VA-\d{4}-\d{6}$/);
  const applicationData = await request(`/admin/applications/${applicationId}/data`, {
    headers: { authorization: `Bearer ${adminToken}` }
  });
  assert.equal(applicationData.response.status, 200);
  assert.equal(applicationData.body.formData.firstName, 'Test');
  assert.equal(applicationData.body.sourceAssessment.profession, 'software_engineering');
  const applicantCannotReadAdminApplicationData = await request(
    `/admin/applications/${applicationId}/data`,
    { headers: { authorization: `Bearer ${token}` } }
  );
  assert.equal(applicantCannotReadAdminApplicationData.response.status, 403);
  const applicationRepository = AppDataSource.getRepository(WorkVisaApplication);
  for (const status of [
    ApplicationStatus.PENDING_PAYMENT,
    ApplicationStatus.PENDING,
    ApplicationStatus.PROCESSED,
    ApplicationStatus.IN_REVIEW
  ]) {
    await applicationRepository.update(applicationId, { status });
    const secondOpenApplication = await request('/applications', json(token, {
      destination: 'Alemania',
      program: 'EU Blue Card'
    }));
    if (status === ApplicationStatus.PENDING_PAYMENT) {
      assert.equal(secondOpenApplication.response.status, 409);
      assert.equal(secondOpenApplication.body.existingApplicationId, applicationId);
      assert.equal(secondOpenApplication.body.existingStatus, status);
    } else {
      assert.equal(secondOpenApplication.response.status, 201);
      const removeCompletedCaseDraft = await request(`/applications/${secondOpenApplication.body.id}`, {
        method: 'DELETE',
        headers: { authorization: `Bearer ${token}` }
      });
      assert.equal(removeCompletedCaseDraft.response.status, 200);
    }
  }
  await applicationRepository.update(applicationId, { status: ApplicationStatus.DRAFT });
  const invalidProgramUpdate = await request(`/applications/${applicationId}`, {
    method: 'PUT',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ program: 'Chancenkarte' })
  });
  assert.equal(invalidProgramUpdate.response.status, 400);
  const duplicateCountry = await request('/applications', json(token, {
    destination: 'USA',
    program: 'EB-2 NIW'
  }));
  assert.equal(duplicateCountry.response.status, 409);
  const unpaidDifferentDestination = await request('/applications', json(token, {
    destination: 'Alemania',
    program: 'EU Blue Card'
  }));
  assert.equal(unpaidDifferentDestination.response.status, 409);
  const invalidRegion = await request('/applications', json(token, {
    destination: 'Unión Europea',
    program: 'EU Blue Card'
  }));
  assert.equal(invalidRegion.response.status, 400);
  const invalidProgram = await request('/applications', json(token, {
    destination: 'Alemania',
    program: 'H-1B'
  }));
  assert.equal(invalidProgram.response.status, 400);
  const invalidProgramType = await request('/applications', json(token, {
    destination: 'Alemania',
    program: 123
  }));
  assert.equal(invalidProgramType.response.status, 400);
  const owned = await request(`/applications/${applicationId}`, { headers: { authorization: `Bearer ${token}` } });
  assert.equal(owned.response.status, 200);
  const updated = await request(`/applications/${applicationId}`, {
    method: 'PUT',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ formData: {
      firstName: 'Test', lastName: 'Applicant', birthDate: '1990-01-01',
      nationality: 'Mexico', email, phone: '+1 555 010 0000', address: '100 Main Street',
      education: 'Universidad',
      degree: 'Engineering', experience: 5, sector: 'mental_health', employmentType: 'temporary',
      declaration: true
    } })
  });
  assert.equal(updated.response.status, 200);
  const dashboardAnalytics = await request('/admin/dashboard', {
    headers: { authorization: `Bearer ${adminToken}` }
  });
  assert.equal(dashboardAnalytics.response.status, 200);
  assert.ok(dashboardAnalytics.body.applicationsByDestination.some(
    (item: { label: string }) => item.label === 'Estados Unidos'
  ));
  assert.ok(dashboardAnalytics.body.applicationsByProgram.some(
    (item: { label: string }) => item.label === 'EB-2 NIW'
  ));
  assert.ok(dashboardAnalytics.body.applicantsByProfession.some(
    (item: { label: string }) => item.label === 'mental_health'
  ));
  assert.ok(dashboardAnalytics.body.applicantsByNationality.some(
    (item: { label: string }) => item.label === 'Mexico'
  ));
  assert.ok(dashboardAnalytics.body.applicantsByEducation.some(
    (item: { label: string }) => item.label === 'Universidad'
  ));
  assert.equal(dashboardAnalytics.body.applicationsByMonth.length, 6);

  const prematureSubmit = await request(`/applications/${applicationId}/submit`, json(token, {}));
  assert.equal(prematureSubmit.response.status, 400);
  for (const documentType of ['identity_document', 'resume']) {
    const form = new FormData();
    form.append('documentType', documentType);
    form.append('file', new Blob(['%PDF-1.4 integration fixture'], { type: 'application/pdf' }), `${documentType}.pdf`);
    const uploaded = await request(`/documents/applications/${applicationId}/documents`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
      body: form
    });
    assert.equal(uploaded.response.status, 201);
    assert.equal(uploaded.body.documentType, documentType);
  }
  const documentList = await request(`/documents/applications/${applicationId}/documents`, {
    headers: { authorization: `Bearer ${token}` }
  });
  assert.equal(documentList.response.status, 200);
  assert.equal(documentList.body.length, 2);
  const adminDocumentList = await request(`/documents/applications/${applicationId}/documents`, {
    headers: { authorization: `Bearer ${adminToken}` }
  });
  assert.equal(adminDocumentList.response.status, 200);
  assert.equal(adminDocumentList.body.length, 2);
  const documentId = documentList.body[0].id;
  const identityDocument = documentList.body.find(
    (document: { documentType: string }) => document.documentType === 'identity_document'
  );
  assert.ok(identityDocument);
  const downloaded = await request(`/documents/${documentId}/download`, { headers: { authorization: `Bearer ${token}` } });
  assert.equal(downloaded.response.status, 200);
  const adminDownloaded = await request(`/documents/${documentId}/download`, {
    headers: { authorization: `Bearer ${adminToken}` }
  });
  assert.equal(adminDownloaded.response.status, 200);

  const submitted = await request(`/applications/${applicationId}/submit`, json(token, {}));
  assert.equal(submitted.response.status, 200);
  assert.equal(submitted.body.status, 'pending_payment');
  const remainingPaymentDays = (
    Date.parse(submitted.body.paymentExpiresAt) - Date.now()
  ) / (24 * 60 * 60 * 1000);
  assert.ok(remainingPaymentDays <= ENV.paymentExpiryDays && remainingPaymentDays > ENV.paymentExpiryDays - 0.01);
  const repeatedSubmit = await request(`/applications/${applicationId}/submit`, json(token, {}));
  assert.equal(repeatedSubmit.response.status, 200);
  assert.ok(Math.abs(
    Date.parse(repeatedSubmit.body.paymentExpiresAt) - Date.parse(submitted.body.paymentExpiresAt)
  ) <= 1000);
  const publicStatus = await request('/public/applications/status', json(undefined, {
    applicationNumber: submitted.body.applicationNumber, email
  }));
  assert.equal(publicStatus.response.status, 200);
  assert.equal(publicStatus.body.status, 'pending_payment');
  const privateStatus = await request('/public/applications/status', json(undefined, {
    applicationNumber: submitted.body.applicationNumber, email: 'wrong@example.test'
  }));
  assert.equal(privateStatus.response.status, 404);
  const invalidPublicStatus = await request('/public/applications/status', json(undefined, {
    applicationNumber: 'not-a-number', email
  }));
  assert.equal(invalidPublicStatus.response.status, 400);
  const editSubmitted = await request(`/applications/${applicationId}`, {
    method: 'PUT',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ destination: 'Alemania' })
  });
  assert.equal(editSubmitted.response.status, 409);
  const earlyReplacement = new FormData();
  earlyReplacement.append('file', new Blob(['%PDF-1.4 early replacement'], { type: 'application/pdf' }), 'early-replacement.pdf');
  const replacementBeforePayment = await request(
    `/documents/applications/${applicationId}/documents/${identityDocument.id}`,
    { method: 'PUT', headers: { authorization: `Bearer ${token}` }, body: earlyReplacement }
  );
  assert.equal(replacementBeforePayment.response.status, 409);

  const paymentStatus = await request(`/payments/applications/${applicationId}/status`, {
    headers: { authorization: `Bearer ${token}` }
  });
  assert.equal(paymentStatus.response.status, 200);
  assert.equal(paymentStatus.body.paymentStatus, 'pending');
  if (ENV.paymentMode === 'mock') {
    const testPriceCents = originalGlobalPriceCents === 725 ? 726 : 725;
    const priceUpdate = await request('/admin/settings/payment', json(adminToken, { applicationPriceCents: testPriceCents }, 'PATCH'));
    assert.equal(priceUpdate.response.status, 200);
    assert.equal(priceUpdate.body.applicationPriceCents, testPriceCents);
    assert.ok(priceUpdate.body.changeId);
    globalSettingsChangeIds.push(priceUpdate.body.changeId);
    const updatedPublicPrice = await request('/payments/price');
    assert.equal(updatedPublicPrice.response.status, 200);
    assert.equal(updatedPublicPrice.body.applicationPriceCents, testPriceCents);
    const paymentRepository = AppDataSource.getRepository(Payment);
    for (let index = 0; index < 11; index += 1) {
      const pagePayment = paymentRepository.create({
        applicationId,
        userId,
        provider: 'mock',
        environment: 'mock',
        status: PaymentStatus.FAILED,
        stripeSessionId: null,
        stripePaymentIntentId: null,
        providerReference: `page_${testId}_${index}`,
        amount: 100,
        refundedAmount: 0,
        currency: 'usd',
        reportEmailStatus: 'not_required',
        reportEmailSentAt: null,
        paidAt: null
      });
      await paymentRepository.save(pagePayment);
      accountingPaymentIds.push(pagePayment.id);
    }
    const beforeDopAccounting = await request('/admin/accounting', {
      headers: { authorization: `Bearer ${adminToken}` }
    });
    const dopNetBefore = beforeDopAccounting.body.providerTotals
      .find((total: { provider: string; environment: string; currency: string }) =>
        total.provider === 'stripe' && total.environment === 'test' && total.currency === 'dop')?.netAmount || 0;
    const dopPayment = await paymentRepository.save(paymentRepository.create({
      applicationId,
      userId,
      provider: 'stripe',
      environment: 'test',
      status: PaymentStatus.PAID,
      stripeSessionId: `cs_test_dop_${testId}`,
      stripePaymentIntentId: null,
      providerReference: `cs_test_dop_${testId}`,
      amount: 63379,
      refundedAmount: 0,
      currency: 'dop',
      reportEmailStatus: 'not_required',
      reportEmailSentAt: null,
      paidAt: new Date()
    }));
    accountingPaymentIds.push(dopPayment.id);
    const accountingBeforePayments = await request('/admin/accounting?page=1', {
      headers: { authorization: `Bearer ${adminToken}` }
    });
    assert.equal(accountingBeforePayments.response.status, 200);
    assert.equal(accountingBeforePayments.body.pageSize, 10);
    assert.ok(accountingBeforePayments.body.totalPages >= 2);
    const accountingSecondPage = await request('/admin/accounting?page=2', {
      headers: { authorization: `Bearer ${adminToken}` }
    });
    assert.equal(accountingSecondPage.response.status, 200);
    assert.equal(accountingSecondPage.body.page, 2);
    assert.ok(accountingSecondPage.body.recentPayments.length > 0);
    const paidAccounting = await request('/admin/accounting?page=1&status=paid', {
      headers: { authorization: `Bearer ${adminToken}` }
    });
    assert.equal(paidAccounting.response.status, 200);
    assert.ok(paidAccounting.body.recentPayments.every((payment: { status: string }) => payment.status === 'paid'));
    const mockAccounting = await request('/admin/accounting?page=1&provider=mock', {
      headers: { authorization: `Bearer ${adminToken}` }
    });
    assert.equal(mockAccounting.response.status, 200);
    assert.ok(mockAccounting.body.recentPayments.every((payment: { provider: string }) => payment.provider === 'mock'));
    const invalidAccountingDates = await request('/admin/accounting?dateFrom=2026-12-31&dateTo=2026-12-01', {
      headers: { authorization: `Bearer ${adminToken}` }
    });
    assert.equal(invalidAccountingDates.response.status, 400);
    assert.equal(
      accountingBeforePayments.body.recentPayments.some((payment: { id: string }) =>
        accountingSecondPage.body.recentPayments.some((other: { id: string }) => payment.id === other.id)),
      false
    );
    const mockNetBefore = accountingBeforePayments.body.providerTotals
      .find((total: { provider: string; environment: string; currency: string }) =>
        total.provider === 'mock' && total.environment === 'mock' && total.currency === 'usd').netAmount;
    const stripeTotalsBefore = accountingBeforePayments.body.providerTotals
      .find((total: { provider: string; environment: string; currency: string }) =>
        total.provider === 'stripe' && total.environment === 'test' && total.currency === 'usd');
    assert.equal(
      accountingBeforePayments.body.providerTotals.find((total: { provider: string; environment: string; currency: string }) =>
        total.provider === 'stripe' && total.environment === 'test' && total.currency === 'dop').netAmount,
      dopNetBefore + 63379
    );

    const checkout = await request(`/payments/applications/${applicationId}/checkout`, json(token, {}));
    assert.equal(checkout.response.status, 200);
    assert.equal(checkout.body.provider, 'mock');
    assert.equal(checkout.body.amount, testPriceCents);
    const firstPaymentId = new URL(checkout.body.url).searchParams.get('payment');
    assert.ok(firstPaymentId);
    const pendingPaymentApplications = await request(
      `/admin/applications?paymentStatus=pending&search=${encodeURIComponent(username)}`,
      { headers: { authorization: `Bearer ${adminToken}` } }
    );
    const pendingPaymentApplication = pendingPaymentApplications.body.items.find(
      (application: { id: string }) => application.id === applicationId
    );
    assert.equal(pendingPaymentApplications.response.status, 200);
    assert.equal(pendingPaymentApplication.paymentStatus, 'pending');
    assert.equal(pendingPaymentApplication.paymentAmount, testPriceCents);
    assert.equal(pendingPaymentApplication.paymentCurrency, 'usd');
    const simulatedFailure = await request(`/payments/applications/${applicationId}/mock/${firstPaymentId}/fail`, json(token, {}));
    assert.equal(simulatedFailure.response.status, 200);
    assert.equal(simulatedFailure.body.paymentStatus, 'failed');

    const retryCheckout = await request(`/payments/applications/${applicationId}/checkout`, json(token, {}));
    assert.equal(retryCheckout.response.status, 200);
    const retryPaymentId = new URL(retryCheckout.body.url).searchParams.get('payment');
    assert.ok(retryPaymentId);
    assert.notEqual(retryPaymentId, firstPaymentId);
    const simulatedSuccess = await request(`/payments/applications/${applicationId}/mock/${retryPaymentId}/confirm`, json(token, {}));
    assert.equal(simulatedSuccess.response.status, 200);
    assert.equal(simulatedSuccess.body.paymentStatus, 'paid');
    const replacement = new FormData();
    replacement.append('file', new Blob(['%PDF-1.4 replacement fixture'], { type: 'application/pdf' }), 'identity-document-updated.pdf');
    const replacedDocument = await request(
      `/documents/applications/${applicationId}/documents/${identityDocument.id}`,
      { method: 'PUT', headers: { authorization: `Bearer ${token}` }, body: replacement }
    );
    assert.equal(replacedDocument.response.status, 200);
    assert.equal(replacedDocument.body.id, identityDocument.id);
    assert.equal(replacedDocument.body.originalName, 'identity-document-updated.pdf');
    assert.equal(replacedDocument.body.status, 'pending_review');
    const needsAttentionBeforeNewApplication = await request(
      `/admin/applications/${applicationId}/status`,
      json(adminToken, { status: 'needs_attention' }, 'PATCH')
    );
    assert.equal(needsAttentionBeforeNewApplication.response.status, 200);
    const secondOpenApplicationAfterPayment = await request('/applications', json(token, {
      destination: 'USA',
      program: 'EB-2 NIW'
    }));
    assert.equal(secondOpenApplicationAfterPayment.response.status, 201);
    const newDraftApplicationId = secondOpenApplicationAfterPayment.body.id;
    const secondUnpaidDraft = await request('/applications', json(token, {
      destination: 'Alemania',
      program: 'EU Blue Card'
    }));
    assert.equal(secondUnpaidDraft.response.status, 409);
    assert.equal(secondUnpaidDraft.body.existingApplicationId, newDraftApplicationId);
    assert.equal(secondUnpaidDraft.body.existingStatus, ApplicationStatus.DRAFT);
    const deleteNewDraft = await request(`/applications/${newDraftApplicationId}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${token}` }
    });
    assert.equal(deleteNewDraft.response.status, 200);
    await applicationRepository.update(applicationId, { status: ApplicationStatus.PENDING });
    const deletePaidApplication = await request(`/applications/${applicationId}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${token}` }
    });
    assert.equal(deletePaidApplication.response.status, 409);
    const duplicateConfirmation = await request(`/payments/applications/${applicationId}/mock/${retryPaymentId}/confirm`, json(token, {}));
    assert.equal(duplicateConfirmation.response.status, 409);
    const paidStatus = await request(`/payments/applications/${applicationId}/status`, {
      headers: { authorization: `Bearer ${token}` }
    });
    assert.equal(paidStatus.body.paymentStatus, 'paid');
    assert.equal(paidStatus.body.applicationStatus, 'pending');

    const accounting = await request('/admin/accounting', { headers: { authorization: `Bearer ${adminToken}` } });
    assert.equal(accounting.response.status, 200);
    assert.equal(
      accounting.body.providerTotals.find((total: { provider: string; environment: string; currency: string }) =>
        total.provider === 'mock' && total.environment === 'mock' && total.currency === 'usd').netAmount,
      mockNetBefore + testPriceCents
    );
    assert.equal(
      accounting.body.providerTotals.find((total: { provider: string; environment: string; currency: string }) =>
        total.provider === 'stripe' && total.environment === 'test' && total.currency === 'usd').netAmount,
      stripeTotalsBefore.netAmount
    );
    assert.ok(accounting.body.recentPayments.some((payment: { applicationNumber: string }) => payment.applicationNumber === submitted.body.applicationNumber));

    const stripeBeforeWebhook = accounting.body.providerTotals
      .find((total: { provider: string; environment: string; currency: string }) =>
        total.provider === 'stripe' && total.environment === 'test' && total.currency === 'usd');
    const webhookPaymentId = await exerciseSignedStripeWebhook(testPriceCents);
    assert.ok(webhookPaymentId);
    const refundedAccounting = await request('/admin/accounting', { headers: { authorization: `Bearer ${adminToken}` } });
    const stripeTotals = refundedAccounting.body.providerTotals.find((total: { provider: string; environment: string; currency: string }) =>
      total.provider === 'stripe' && total.environment === 'test' && total.currency === 'usd');
    assert.equal(stripeTotals.grossAmount, stripeBeforeWebhook.grossAmount + testPriceCents);
    assert.equal(stripeTotals.refundedAmount, stripeBeforeWebhook.refundedAmount + testPriceCents);
    assert.equal(stripeTotals.netAmount, stripeBeforeWebhook.netAmount);
  } else if (!ENV.stripeSecretKey) {
    const checkout = await request(`/payments/applications/${applicationId}/checkout`, json(token, {}));
    assert.equal(checkout.response.status, 503);
  }
  const webhook = await request('/payments/webhook', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal(
    webhook.response.status,
    ENV.paymentMode === 'mock' ? 404 : ENV.stripeWebhookSecret ? 400 : 503
  );

  const message = await request(`/applications/${applicationId}/messages`, json(token, { message: 'Please review my case.' }));
  assert.equal(message.response.status, 201);
  const messages = await request(`/applications/${applicationId}/messages`, { headers: { authorization: `Bearer ${adminToken}` } });
  assert.equal(messages.response.status, 200);
  assert.equal(messages.body[0].message, 'Please review my case.');

  const appointment = await request(`/applications/${applicationId}/appointments`, json(adminToken, {
    scheduledAt: new Date(Date.now() + 86400000).toISOString(),
    notes: 'Document review'
  }));
  assert.equal(appointment.response.status, 201);
  const replacementDate = new Date(Date.now() + 2 * 86400000).toISOString();
  const replacementAppointment = await request(`/applications/${applicationId}/appointments`, json(adminToken, {
    scheduledAt: replacementDate,
    notes: 'Rescheduled document review'
  }));
  assert.equal(replacementAppointment.response.status, 200);
  assert.equal(replacementAppointment.body.id, appointment.body.id);
  assert.equal(replacementAppointment.body.notes, 'Rescheduled document review');
  const appointments = await request(`/applications/${applicationId}/appointments`, { headers: { authorization: `Bearer ${token}` } });
  assert.equal(appointments.response.status, 200);
  assert.equal(appointments.body.length, 1);
  assert.equal(appointments.body[0].id, appointment.body.id);
  assert.equal(appointments.body[0].notes, 'Rescheduled document review');
  const createdRequirement = await request(`/applications/${applicationId}/requirements`, json(adminToken, {
    title: 'Updated employment history',
    description: 'Upload the signed record from your previous employer.'
  }));
  assert.equal(createdRequirement.response.status, 201);
  const applicantRequirements = await request(`/applications/${applicationId}/requirements`, {
    headers: { authorization: `Bearer ${token}` }
  });
  assert.equal(applicantRequirements.response.status, 200);
  assert.equal(applicantRequirements.body[0].title, 'Updated employment history');
  const completedRequirement = await request(
    `/applications/${applicationId}/requirements/${createdRequirement.body.id}`,
    json(adminToken, { status: 'completed' }, 'PATCH')
  );
  assert.equal(completedRequirement.response.status, 200);
  assert.equal(completedRequirement.body.status, 'completed');
  const privateRequirementEdit = await request(
    `/applications/${applicationId}/requirements/${createdRequirement.body.id}`,
    json(token, { status: 'pending' }, 'PATCH')
  );
  assert.equal(privateRequirementEdit.response.status, 403);

  const noteText = `Private review note ${testId}`;
  const internalNote = await request(`/admin/applications/${applicationId}/internal-notes`, json(adminToken, {
    note: noteText
  }));
  assert.equal(internalNote.response.status, 201);
  assert.equal(internalNote.body.note, noteText);
  const deniedInternalNotes = await request(`/admin/applications/${applicationId}/internal-notes`, {
    headers: { authorization: `Bearer ${token}` }
  });
  assert.equal(deniedInternalNotes.response.status, 403);
  const publicEvents = await request(`/applications/${applicationId}/events`, {
    headers: { authorization: `Bearer ${token}` }
  });
  assert.equal(publicEvents.response.status, 200);
  assert.ok(publicEvents.body.some((event: { action: string }) => event.action === 'appointment_scheduled'));
  assert.equal(publicEvents.body.some((event: { action: string }) => event.action === 'internal_note_added'), false);
  const auditLog = await request('/admin/audit', { headers: { authorization: `Bearer ${adminToken}` } });
  assert.equal(auditLog.response.status, 200);
  assert.ok(auditLog.body.items.some((event: { action: string }) => event.action === 'user_role_changed'));
  assert.ok(auditLog.body.items.some((event: { action: string; actorUsername: string }) =>
    event.action === 'user_role_changed' && event.actorUsername === 'admin'));
  assert.ok(auditLog.body.items.some((event: { action: string }) => event.action === 'internal_note_added'));
  assert.equal(JSON.stringify(auditLog.body).includes(noteText), false);
  assert.equal(auditLog.body.pageSize, 50);
  const applicationUserDetails = await request(`/admin/users/${userId}`, {
    headers: { authorization: `Bearer ${adminToken}` }
  });
  assert.equal(applicationUserDetails.response.status, 200);
  assert.ok(applicationUserDetails.body.applications.some((item: { id: string }) => item.id === applicationId));
  assert.ok(applicationUserDetails.body.assessments.some((item: { id: string }) => item.id === assessmentId));
  assert.equal('password' in applicationUserDetails.body, false);

  const noteFilter = new URLSearchParams({
    applicationId,
    action: 'internal_note_added',
    actorUsername: 'adm'
  });
  const filteredAudit = await request(`/admin/audit?${noteFilter}`, {
    headers: { authorization: `Bearer ${adminToken}` }
  });
  assert.equal(filteredAudit.response.status, 200);
  assert.equal(filteredAudit.body.total, 1);
  assert.equal(filteredAudit.body.items[0].action, 'internal_note_added');
  const noteTimestamp = Date.parse(String(filteredAudit.body.items[0].createdAt));
  const noteDay = new Date(noteTimestamp).toISOString().slice(0, 10);
  const dayBeforeNote = new Date(Date.parse(`${noteDay}T00:00:00.000Z`) - 86_400_000).toISOString().slice(0, 10);
  const dayAfterNote = new Date(Date.parse(`${noteDay}T00:00:00.000Z`) + 86_400_000).toISOString().slice(0, 10);
  const dateFilteredAudit = await request(`/admin/audit?${new URLSearchParams({
    applicationId,
    action: 'internal_note_added',
    actorUsername: 'admin',
    dateFrom: dayBeforeNote,
    dateTo: dayAfterNote
  })}`, { headers: { authorization: `Bearer ${adminToken}` } });
  assert.equal(dateFilteredAudit.response.status, 200);
  assert.equal(dateFilteredAudit.body.total, 1);
  assert.equal((await request('/admin/audit?action=unknown_action', {
    headers: { authorization: `Bearer ${adminToken}` }
  })).response.status, 400);
  assert.equal((await request('/admin/audit?dateFrom=2026-12-26&dateTo=2026-12-25', {
    headers: { authorization: `Bearer ${adminToken}` }
  })).response.status, 400);
  const blockedAudit = await request('/admin/audit?action=user_access_blocked&actorUsername=admin', {
    headers: { authorization: `Bearer ${adminToken}` }
  });
  assert.equal(blockedAudit.response.status, 200);
  assert.ok(blockedAudit.body.items.some((event: { entityId: string }) => event.entityId === roleCandidateId));

  const adminList = await request('/admin/applications?search=' + encodeURIComponent(username), {
    headers: { authorization: `Bearer ${adminToken}` }
  });
  assert.equal(adminList.response.status, 200);
  assert.equal(adminList.body.total, 1);
  assert.equal(adminList.body.page, 1);
  assert.equal(adminList.body.pageSize, 10);
  assert.equal(adminList.body.totalPages, 1);
  assert.equal(adminList.body.items.length, 1);
  assert.ok(adminList.body.items.every((application: { applicant: { email: string } }) => application.applicant.email === email));
  const listedApplication = adminList.body.items.find((application: { id: string }) => application.id === applicationId);
  assert.equal(listedApplication?.formData.firstName, 'Test');
  assert.ok(listedApplication?.paymentStatus === null || ['paid', 'refunded'].includes(listedApplication.paymentStatus));
  const noPaymentApplications = await request('/admin/applications?paymentStatus=none&search=' + encodeURIComponent(username), {
    headers: { authorization: `Bearer ${adminToken}` }
  });
  assert.equal(noPaymentApplications.body.items.length, 0);
  const invalidPaymentFilter = await request('/admin/applications?paymentStatus=unknown', {
    headers: { authorization: `Bearer ${adminToken}` }
  });
  assert.equal(invalidPaymentFilter.response.status, 400);
  const invalidAdminPage = await request('/admin/applications?page=0', {
    headers: { authorization: `Bearer ${adminToken}` }
  });
  assert.equal(invalidAdminPage.response.status, 400);
  const outOfRangeAdminPage = await request('/admin/applications?search=' + encodeURIComponent(username) + '&page=2', {
    headers: { authorization: `Bearer ${adminToken}` }
  });
  assert.equal(outOfRangeAdminPage.response.status, 200);
  assert.equal(outOfRangeAdminPage.body.items.length, 0);
  assert.equal(outOfRangeAdminPage.body.total, 1);

  const assigned = await request(`/admin/applications/${applicationId}/assignee`, {
    method: 'PATCH',
    headers: { authorization: `Bearer ${adminToken}`, 'content-type': 'application/json' },
    body: JSON.stringify({ assignedLawyer: 'Test Counsel' })
  });
  assert.equal(assigned.response.status, 200);
  assert.equal(assigned.body.assignedLawyer, 'Test Counsel');
  const applicantCannotApprove = await request(`/admin/applications/${applicationId}/status`, json(token, {
    status: 'approved'
  }, 'PATCH'));
  assert.equal(applicantCannotApprove.response.status, 403);
  const needsAttentionStatus = await request(`/admin/applications/${applicationId}/status`, json(adminToken, {
    status: 'needs_attention'
  }, 'PATCH'));
  assert.equal(needsAttentionStatus.response.status, 200);
  assert.equal(needsAttentionStatus.body.status, 'needs_attention');
  for (const statusValue of ['approved', 'rejected']) {
    const pendingDecision = await request(`/admin/applications/${applicationId}/status`, json(adminToken, {
      status: statusValue
    }, 'PATCH'));
    assert.equal(pendingDecision.response.status, 200);
    assert.equal(pendingDecision.body.status, statusValue);
  }
  const status = await request(`/admin/applications/${applicationId}/status`, {
    method: 'PATCH',
    headers: { authorization: `Bearer ${adminToken}`, 'content-type': 'application/json' },
    body: JSON.stringify({ status: 'in_review' })
  });
  assert.equal(status.response.status, 200);
  assert.equal(status.body.status, 'in_review');
  const replacementAfterReviewStarted = new FormData();
  replacementAfterReviewStarted.append('file', new Blob(['%PDF-1.4 blocked replacement'], { type: 'application/pdf' }), 'blocked-replacement.pdf');
  const replacementDuringReview = await request(
    `/documents/applications/${applicationId}/documents/${identityDocument.id}`,
    { method: 'PUT', headers: { authorization: `Bearer ${token}` }, body: replacementAfterReviewStarted }
  );
  assert.equal(replacementDuringReview.response.status, 409);
  const rejectedStatus = await request(`/admin/applications/${applicationId}/status`, {
    method: 'PATCH',
    headers: { authorization: `Bearer ${adminToken}`, 'content-type': 'application/json' },
    body: JSON.stringify({ status: 'rejected' })
  });
  assert.equal(rejectedStatus.response.status, 200);
  const retryAfterRejection = await request('/applications', json(token, {
    destination: 'United States',
    program: 'EB-2 NIW'
  }));
  assert.equal(retryAfterRejection.response.status, 201);
  additionalApplicationIds.push(retryAfterRejection.body.id);
  const expiringApplication = await AppDataSource.getRepository(WorkVisaApplication).findOneByOrFail({
    id: retryAfterRejection.body.id
  });
  expiringApplication.status = ApplicationStatus.PENDING_PAYMENT;
  expiringApplication.paymentExpiresAt = new Date(Date.now() - 1000);
  await AppDataSource.getRepository(WorkVisaApplication).save(expiringApplication);
  assert.equal(await expirePendingPaymentApplication(expiringApplication.id), true);
  const cancelledApplication = await AppDataSource.getRepository(WorkVisaApplication).findOneByOrFail({
    id: expiringApplication.id
  });
  assert.equal(cancelledApplication.status, ApplicationStatus.CANCELLED);
  const cancelledCannotBeApproved = await request(`/admin/applications/${expiringApplication.id}/status`, json(adminToken, {
    status: 'approved'
  }, 'PATCH'));
  assert.equal(cancelledCannotBeApproved.response.status, 409);
  const canReapplyAfterExpiry = await request('/applications', json(token, {
    destination: 'United States',
    program: 'EB-2 NIW'
  }));
  assert.equal(canReapplyAfterExpiry.response.status, 201);
  reapplyApplicationId = canReapplyAfterExpiry.body.id;
  additionalApplicationIds.push(canReapplyAfterExpiry.body.id);
  const invalidStatus = await request(`/admin/applications/${applicationId}/status`, {
    method: 'PATCH',
    headers: { authorization: `Bearer ${adminToken}`, 'content-type': 'application/json' },
    body: JSON.stringify({ status: 'pending' })
  });
  assert.equal(invalidStatus.response.status, 400);
  const dashboard = await request('/admin/dashboard', { headers: { authorization: `Bearer ${adminToken}` } });
  assert.equal(dashboard.response.status, 200);
  assert.ok(dashboard.body.total >= 1);
  assert.ok(dashboard.body.rejected >= 1);
  assert.equal(
    dashboard.body.total,
    dashboard.body.draft + dashboard.body.pending + dashboard.body.processed +
      dashboard.body.inReview + dashboard.body.approved + dashboard.body.rejected +
      dashboard.body.cancelled
  );

  const me = await request('/applications', { headers: { authorization: `Bearer ${token}` } });
  assert.equal(me.response.status, 200);
  assert.ok(me.body.some((application: WorkVisaApplication) => application.id === applicationId));

  const previousNodeEnv = ENV.nodeEnv;
  const previousSmtpHost = ENV.smtpHost;
  const originalLog = console.log;
  let resetOutput = '';
  try {
    ENV.nodeEnv = 'development';
    ENV.smtpHost = '';
    console.log = (...args: unknown[]) => {
      const line = args.map(String).join(' ');
      if (line.startsWith('[PASSWORD RESET]')) resetOutput = line;
    };
    const resetRequest = await request('/auth/password-reset/request', json(undefined, { email, language: 'en' }));
    assert.equal(resetRequest.response.status, 202);
    assert.match(resetRequest.body.message, /If an account matches/);
    const tokenMatch = resetOutput.match(/#([a-f0-9]{64})$/);
    assert.ok(tokenMatch);
    const invalidPassword = await request('/auth/password-reset/confirm', json(undefined, {
      token: tokenMatch[1],
      password: 'short'
    }));
    assert.equal(invalidPassword.response.status, 400);
    const reset = await request('/auth/password-reset/confirm', json(undefined, {
      token: tokenMatch[1],
      password: 'NewSafePass456'
    }));
    assert.equal(reset.response.status, 200);
    assert.equal((await request('/applications', { headers: { authorization: `Bearer ${token}` } })).response.status, 401);
    const replay = await request('/auth/password-reset/confirm', json(undefined, {
      token: tokenMatch[1],
      password: 'AnotherSafePass789'
    }));
    assert.equal(replay.response.status, 400);
    const oldPasswordLogin = await request('/auth/login', json(undefined, { login: email, password: 'SafeTestPass123' }));
    assert.equal(oldPasswordLogin.response.status, 401);
    const newPasswordLogin = await request('/auth/login', json(undefined, { login: email, password: 'NewSafePass456' }));
    assert.equal(newPasswordLogin.response.status, 200);
    token = newPasswordLogin.body.token;
    const unknownEmailReset = await request('/auth/password-reset/request', json(undefined, {
      email: `unknown-${testId}@example.test`,
      language: 'en'
    }));
    assert.equal(unknownEmailReset.response.status, 202);
    assert.equal(unknownEmailReset.body.message, resetRequest.body.message);
  } finally {
    console.log = originalLog;
    ENV.nodeEnv = previousNodeEnv;
    ENV.smtpHost = previousSmtpHost;
  }

  const auditPageApplicationId = `00000000-0000-4000-8000-${testId}0000`;
  const auditRepository = AppDataSource.getRepository(ApplicationAuditEvent);
  await auditRepository.save(Array.from({ length: 51 }, (_, index) => auditRepository.create({
    applicationId: auditPageApplicationId,
    actorId: adminLogin.body.user.id,
    action: 'user_role_changed',
    entityType: 'user',
    entityId: roleCandidateId,
    details: { paginationFixture: index },
    visibleToApplicant: false
  })));
  const auditPageOne = await request(`/admin/audit?applicationId=${auditPageApplicationId}&page=1`, {
    headers: { authorization: `Bearer ${adminToken}` }
  });
  const auditPageTwo = await request(`/admin/audit?applicationId=${auditPageApplicationId}&page=2`, {
    headers: { authorization: `Bearer ${adminToken}` }
  });
  assert.equal(auditPageOne.response.status, 200);
  assert.equal(auditPageOne.body.items.length, 50);
  assert.equal(auditPageOne.body.total, 51);
  assert.equal(auditPageOne.body.totalPages, 2);
  assert.equal(auditPageTwo.body.items.length, 1);
  assert.equal(auditPageTwo.body.page, 2);
  assert.notEqual(auditPageOne.body.items[0].id, auditPageTwo.body.items[0].id);
});

test('anonymous application drafts can autosave, upload documents and be claimed by an account', async () => {
  const created = await request('/applications/guest', json(undefined, {
    destination: 'Francia',
    program: 'EU Blue Card',
    formData: { firstName: 'Guest', lastName: 'Applicant' }
  }));
  assert.equal(created.response.status, 201);
  assert.equal(typeof created.body.guestToken, 'string');
  const guestId = created.body.id as string;
  const guestToken = created.body.guestToken as string;
  guestApplicationIds.push(guestId);

  const denied = await request(`/applications/guest/${guestId}`);
  assert.equal(denied.response.status, 404);
  const loaded = await request(`/applications/guest/${guestId}`, {
    headers: { 'x-application-token': guestToken }
  });
  assert.equal(loaded.response.status, 200);

  const updated = await request(`/applications/guest/${guestId}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', 'x-application-token': guestToken },
    body: JSON.stringify({
      destination: 'Francia',
      program: 'EU Blue Card',
      formData: { firstName: 'Guest', lastName: 'Updated' }
    })
  });
  assert.equal(updated.response.status, 200);
  assert.equal(updated.body.formData.lastName, 'Updated');

  const upload = new FormData();
  upload.append('documentType', 'passport');
  upload.append('file', new Blob(['%PDF-1.4 guest fixture'], { type: 'application/pdf' }), 'guest-passport.pdf');
  const uploaded = await request(`/documents/guest/applications/${guestId}/documents`, {
    method: 'POST',
    headers: { 'x-application-token': guestToken },
    body: upload
  });
  assert.equal(uploaded.response.status, 201);
  assert.equal(uploaded.body.documentType, 'passport');

  const blockedClaim = await request(`/applications/guest/${guestId}/claim`, {
    ...json(token, {}),
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      'x-application-token': guestToken
    }
  });
  assert.equal(blockedClaim.response.status, 409);
  assert.equal(blockedClaim.body.existingApplicationId, reapplyApplicationId);
  const deleteExistingDraft = await request(`/applications/${reapplyApplicationId}`, {
    method: 'DELETE',
    headers: { authorization: `Bearer ${token}` }
  });
  assert.equal(deleteExistingDraft.response.status, 200);
  const claimed = await request(`/applications/guest/${guestId}/claim`, {
    ...json(token, {}),
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      'x-application-token': guestToken
    }
  });
  assert.equal(claimed.response.status, 200);
  assert.equal(claimed.body.userId, userId);
  additionalApplicationIds.push(guestId);
  const ownedDocuments = await request(`/documents/applications/${guestId}/documents`, {
    headers: { authorization: `Bearer ${token}` }
  });
  assert.equal(ownedDocuments.response.status, 200);
  assert.equal(ownedDocuments.body.length, 1);
  const claimedGuestAgain = await request(`/applications/guest/${guestId}`, {
    headers: { 'x-application-token': guestToken }
  });
  assert.equal(claimedGuestAgain.response.status, 404);
});

test('OTP activation requires delivery configuration and withholds sessions until verification', async () => {
  const otpEmail = `otp-${testId}@example.test`;
  const otpUsername = `otp_${testId}`;
  const originalOtpEnabled = ENV.otpEnabled;
  const originalNodeEnv = ENV.nodeEnv;
  const originalSmtpHost = process.env.SMTP_HOST;
  const originalLog = console.log;
  let code = '';
  try {
    delete process.env.SMTP_HOST;
    ENV.otpEnabled = true;
    ENV.nodeEnv = 'production';
    const unavailable = await request('/auth/register', json(undefined, {
      email: otpEmail, username: otpUsername, password: 'SafeTestPass123', languagePreference: 'es'
    }));
    assert.equal(unavailable.response.status, 503);
    assert.equal(await AppDataSource.getRepository(User).exist({ where: { email: otpEmail } }), false);

    ENV.nodeEnv = 'development';
    console.log = (...args: unknown[]) => {
      const output = args.map(String).join(' ');
      const prefix = `[OTP] ${otpEmail}: `;
      if (output.startsWith(prefix)) code = output.slice(prefix.length);
    };
    const registration = await request('/auth/register', json(undefined, {
      email: otpEmail, username: otpUsername, password: 'SafeTestPass123', languagePreference: 'es'
    }));
    assert.equal(registration.response.status, 201);
    assert.equal(registration.body.otpRequired, true);
    assert.equal(registration.body.token, undefined);
    assert.equal(registration.body.user.emailVerified, false);
    assert.match(code, /^\d{6}$/);

    const tooSoon = await request('/auth/otp/send', json(undefined, { email: otpEmail, language: 'es' }));
    assert.equal(tooSoon.response.status, 429);
    assert.match(tooSoon.body.error, /Espera \d+ segundos/);

    const blockedLogin = await request('/auth/login', json(undefined, {
      login: otpEmail, password: 'SafeTestPass123'
    }));
    assert.equal(blockedLogin.response.status, 401);
    const verified = await request('/auth/otp/verify', json(undefined, { email: otpEmail, code }));
    assert.equal(verified.response.status, 200);
    const login = await request('/auth/login', json(undefined, {
      login: otpEmail, password: 'SafeTestPass123'
    }));
    assert.equal(login.response.status, 200);
    assert.equal(typeof login.body.token, 'string');
  } finally {
    console.log = originalLog;
    ENV.otpEnabled = originalOtpEnabled;
    ENV.nodeEnv = originalNodeEnv;
    if (originalSmtpHost === undefined) delete process.env.SMTP_HOST;
    else process.env.SMTP_HOST = originalSmtpHost;
    await AppDataSource.getRepository(EmailOtp).delete({ email: otpEmail });
    await AppDataSource.getRepository(User).delete({ email: otpEmail });
  }
});
