import { Router } from 'express';
import { ApplicationController } from '../controllers/application.controller.js';
import { applicantMiddleware, authMiddleware } from '../middlewares/auth.middleware.js';

const router = Router();
const controller = new ApplicationController();
router.post('/guest', controller.createGuest.bind(controller));
router.get('/guest/:id', controller.getGuest.bind(controller));
router.put('/guest/:id', controller.updateGuest.bind(controller));
router.post('/guest/:id/claim', authMiddleware, applicantMiddleware, controller.claimGuest.bind(controller));
router.get('/', authMiddleware, applicantMiddleware, controller.mine.bind(controller));
router.post('/', authMiddleware, applicantMiddleware, controller.create.bind(controller));
router.delete('/:id', authMiddleware, applicantMiddleware, controller.remove.bind(controller));
router.get('/:id', authMiddleware, applicantMiddleware, controller.get.bind(controller));
router.put('/:id', authMiddleware, applicantMiddleware, controller.update.bind(controller));
router.post('/:id/submit', authMiddleware, applicantMiddleware, controller.submit.bind(controller));

export default router;
