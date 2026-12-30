import express from 'express';
import { Router } from 'express';
import { PaymentController } from '../controllers/payment.controller.js';
import { applicantMiddleware, authMiddleware } from '../middlewares/auth.middleware.js';

const router = Router();
const controller = new PaymentController();
router.get('/price', controller.price.bind(controller));
router.get('/azul/return', controller.azulReturn.bind(controller));
router.post(
  '/azul/return',
  express.urlencoded({ extended: false, limit: '10kb' }),
  controller.azulReturn.bind(controller)
);
router.get('/azul/cancel/:paymentId', controller.azulCancelReturn.bind(controller));
router.use(authMiddleware, applicantMiddleware);
router.post('/applications/:applicationId/checkout', controller.checkout.bind(controller));
router.post('/applications/:applicationId/mock/:paymentId/confirm', controller.mockConfirm.bind(controller));
router.post('/applications/:applicationId/mock/:paymentId/fail', controller.mockFail.bind(controller));
router.get('/applications/:applicationId/status', controller.status.bind(controller));

export default router;
