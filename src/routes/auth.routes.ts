import { Router } from 'express';
import { AuthController } from '../controllers/auth.controller.js';
import { authMiddleware } from '../middlewares/auth.middleware.js';

const router = Router();
const controller = new AuthController();

router.post('/register', controller.register.bind(controller));
router.get('/availability', controller.availability.bind(controller));
router.post('/login', controller.login.bind(controller));
router.get('/session', authMiddleware, controller.session.bind(controller));
router.post('/logout', authMiddleware, controller.logout.bind(controller));
router.post('/otp/send', controller.sendOtp.bind(controller));
router.post('/otp/verify', controller.verifyOtp.bind(controller));
router.post('/password-reset/request', controller.requestPasswordReset.bind(controller));
router.post('/password-reset/confirm', controller.resetPassword.bind(controller));
router.patch('/preferences/language', authMiddleware, controller.updateLanguage.bind(controller));

export default router;
