import { Router } from 'express';
import { AssessmentController } from '../controllers/assessment.controller.js';
import { applicantMiddleware, authMiddleware } from '../middlewares/auth.middleware.js';

const router = Router();
const controller = new AssessmentController();

router.use(authMiddleware, applicantMiddleware);
router.get('/', controller.list.bind(controller));
router.post('/', controller.create.bind(controller));
router.get('/:id', controller.get.bind(controller));
router.patch('/:id', controller.update.bind(controller));

export default router;
