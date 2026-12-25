import { Request, Response } from 'express';
import { AppDataSource } from '../config/database.js';
import { AuthRequest } from '../middlewares/auth.middleware.js';
import { ProfileAssessment } from '../models/profile-assessment.entity.js';

interface AssessmentInput {
  destination: string | null;
  region: 'us' | 'eu' | null;
  program: string | null;
  profession: string | null;
  education: string | null;
  experience: number | null;
  offer: 'yes' | 'no' | null;
  language: string | null;
  score: number;
  completed: boolean;
}

function parseAssessment(body: unknown): AssessmentInput | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const values = body as Record<string, unknown>;
  const stringField = (key: string, max: number): string | null | undefined => {
    const value = values[key];
    if (value === undefined || value === null || value === '') return null;
    if (typeof value !== 'string' || value.trim().length > max) return undefined;
    return value.trim();
  };
  const destination = stringField('destination', 100);
  const program = stringField('program', 100);
  const profession = stringField('profession', 100);
  const education = stringField('education', 32);
  const language = stringField('language', 20);
  if ([destination, program, profession, education, language].includes(undefined)) return null;

  const region = values.region === undefined || values.region === null || values.region === ''
    ? null : values.region;
  const offer = values.offer === undefined || values.offer === null || values.offer === ''
    ? null : values.offer;
  const experience = values.experience === undefined || values.experience === null || values.experience === ''
    ? null : values.experience;
  const score = values.score === undefined ? 0 : values.score;
  const completed = values.completed === undefined ? false : values.completed;
  if ((region !== null && region !== 'us' && region !== 'eu')
    || (offer !== null && offer !== 'yes' && offer !== 'no')
    || (experience !== null && (!Number.isInteger(experience) || Number(experience) < 0 || Number(experience) > 60))
    || !Number.isInteger(score) || Number(score) < 0 || Number(score) > 100
    || typeof completed !== 'boolean') return null;

  const input: AssessmentInput = {
    destination: destination!,
    region: region as AssessmentInput['region'],
    program: program!,
    profession: profession!,
    education: education!,
    experience: experience as number | null,
    offer: offer as AssessmentInput['offer'],
    language: language!,
    score: Number(score),
    completed
  };
  if (completed && (!input.destination || !input.region || !input.program || !input.profession
    || !input.education || input.experience === null || !input.offer || !input.language)) return null;
  return input;
}

export class AssessmentController {
  async list(req: AuthRequest, res: Response) {
    const items = await AppDataSource.getRepository(ProfileAssessment).find({
      where: { userId: req.auth!.sub },
      order: { updatedAt: 'DESC' }
    });
    return res.json(items);
  }

  async create(req: AuthRequest, res: Response) {
    const input = parseAssessment(req.body);
    if (!input) return res.status(400).json({ error: 'Assessment data is invalid' });
    const repository = AppDataSource.getRepository(ProfileAssessment);
    const assessment = await repository.save(repository.create({ ...input, userId: req.auth!.sub }));
    return res.status(201).json(assessment);
  }

  async get(req: AuthRequest, res: Response) {
    const assessment = await AppDataSource.getRepository(ProfileAssessment).findOne({
      where: { id: String(req.params.id), userId: req.auth!.sub }
    });
    if (!assessment) return res.status(404).json({ error: 'Assessment not found' });
    return res.json(assessment);
  }

  async update(req: AuthRequest, res: Response) {
    const input = parseAssessment(req.body);
    if (!input) return res.status(400).json({ error: 'Assessment data is invalid' });
    const repository = AppDataSource.getRepository(ProfileAssessment);
    const assessment = await repository.findOne({
      where: { id: String(req.params.id), userId: req.auth!.sub }
    });
    if (!assessment) return res.status(404).json({ error: 'Assessment not found' });
    Object.assign(assessment, input);
    return res.json(await repository.save(assessment));
  }
}
