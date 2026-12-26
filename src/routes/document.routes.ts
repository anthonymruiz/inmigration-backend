import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { DocumentController } from '../controllers/document.controller.js';
import { authMiddleware } from '../middlewares/auth.middleware.js';

const directory = join(process.cwd(), 'uploads');
mkdirSync(directory, { recursive: true });
const upload = multer({
  storage: multer.diskStorage({
    destination: directory,
    filename: (_req, file, callback) => callback(null, `${randomUUID()}${file.originalname.toLowerCase().endsWith('.pdf') ? '.pdf' : file.mimetype === 'image/png' ? '.png' : '.jpg'}`)
  }),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!['application/pdf', 'image/jpeg', 'image/png'].includes(file.mimetype)) {
      callback(new Error('Only PDF, JPEG, and PNG files are supported'));
      return;
    }
    callback(null, true);
  }
});
const controller = new DocumentController();
const router = Router();
router.post('/guest/applications/:applicationId/documents', upload.single('file'), controller.saveGuest.bind(controller));
router.get('/guest/applications/:applicationId/documents', controller.listGuest.bind(controller));
router.use(authMiddleware);
router.post('/applications/:applicationId/documents', upload.single('file'), controller.save.bind(controller));
router.put('/applications/:applicationId/documents/:documentId', upload.single('file'), controller.replace.bind(controller));
router.get('/applications/:applicationId/documents', controller.list.bind(controller));
router.get('/:documentId/download', controller.download.bind(controller));

export default router;
