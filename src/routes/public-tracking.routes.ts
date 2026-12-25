import { Router } from 'express';
import { PublicTrackingController } from '../controllers/public-tracking.controller.js';

const router = Router();
const controller = new PublicTrackingController();

router.post('/applications/status', controller.lookup.bind(controller));

export default router;
