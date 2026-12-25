import { Router } from 'express';
import { PaymentController } from '../controllers/payment.controller.js';
import { applicantMiddleware, authMiddleware } from '../middlewares/auth.middleware.js';

const router = Router();
const controller = new PaymentController();
router.get('/price', controller.price.bind(controller));
router.use(authMiddleware, applicantMiddleware);
router.post('/applications/:applicationId/checkout', controller.checkout.bind(controller));
router.post('/applications/:applicationId/mock/:paymentId/confirm', controller.mockConfirm.bind(controller));
router.post('/applications/:applicationId/mock/:paymentId/fail', controller.mockFail.bind(controller));
router.get('/applications/:applicationId/status', controller.status.bind(controller));

export default router;
