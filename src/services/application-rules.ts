import { EntityManager, In } from 'typeorm';
import { ApplicationStatus, WorkVisaApplication } from '../models/application.entity.js';
import { User } from '../models/user.entity.js';

const APPLICATIONS_BLOCKING_NEW_ATTEMPTS = [
  ApplicationStatus.DRAFT,
  ApplicationStatus.PENDING_PAYMENT,
  ApplicationStatus.PROCESSED,
  ApplicationStatus.IN_REVIEW,
  ApplicationStatus.APPROVED
];

export const SUPPORTED_WORK_DESTINATIONS = [
  'Estados Unidos',
  'Alemania',
  'Austria',
  'Bélgica',
  'Bulgaria',
  'Chipre',
  'Croacia',
  'Dinamarca',
  'Eslovaquia',
  'Eslovenia',
  'España',
  'Estonia',
  'Finlandia',
  'Francia',
  'Grecia',
  'Hungría',
  'Irlanda',
  'Italia',
  'Letonia',
  'Lituania',
  'Luxemburgo',
  'Malta',
  'Países Bajos',
  'Polonia',
  'Portugal',
  'República Checa',
  'Rumanía',
  'Suecia'
] as const;

const EU_WORK_PROGRAMS = ['EU Blue Card', 'National skilled worker permit'] as const;
const SUPPORTED_PROGRAMS_BY_DESTINATION: Record<string, readonly string[]> = {
  'Estados Unidos': ['EB-2 NIW', 'H-1B', 'L-1', 'O-1A', 'EB-3'],
  'Alemania': [...EU_WORK_PROGRAMS, 'Chancenkarte'],
  'Austria': [...EU_WORK_PROGRAMS, 'Red-White-Red Card'],
  'Bélgica': [...EU_WORK_PROGRAMS, 'Single Permit'],
  'Bulgaria': EU_WORK_PROGRAMS,
  'Chipre': ['Cyprus work permit'],
  'Croacia': [...EU_WORK_PROGRAMS, 'Stay and work permit'],
  'Dinamarca': ['Pay Limit Scheme', 'Positive List Scheme'],
  'Eslovaquia': EU_WORK_PROGRAMS,
  'Eslovenia': [...EU_WORK_PROGRAMS, 'Single permit'],
  'España': [...EU_WORK_PROGRAMS, 'Highly Qualified Professional'],
  'Estonia': EU_WORK_PROGRAMS,
  'Finlandia': [...EU_WORK_PROGRAMS, 'Specialist residence permit'],
  'Francia': [...EU_WORK_PROGRAMS, 'Talent Passport'],
  'Grecia': EU_WORK_PROGRAMS,
  'Hungría': EU_WORK_PROGRAMS,
  'Irlanda': ['Critical Skills Employment Permit', 'General Employment Permit'],
  'Italia': [...EU_WORK_PROGRAMS, 'Highly qualified worker visa'],
  'Letonia': EU_WORK_PROGRAMS,
  'Lituania': EU_WORK_PROGRAMS,
  'Luxemburgo': EU_WORK_PROGRAMS,
  'Malta': EU_WORK_PROGRAMS,
  'Países Bajos': ['Highly Skilled Migrant', ...EU_WORK_PROGRAMS],
  'Polonia': [...EU_WORK_PROGRAMS, 'Temporary residence and work permit'],
  'Portugal': [...EU_WORK_PROGRAMS, 'D3 Highly Qualified Activity Visa'],
  'República Checa': [...EU_WORK_PROGRAMS, 'Employee Card'],
  'Rumanía': EU_WORK_PROGRAMS,
  'Suecia': [...EU_WORK_PROGRAMS, 'Swedish work permit']
};

export function normalizeDestination(destination: string): string {
  const normalized = destination.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const aliases: Record<string, string> = {
    'united states': 'estados unidos',
    'united states of america': 'estados unidos',
    usa: 'estados unidos',
    germany: 'alemania',
    austria: 'austria',
    belgium: 'belgica',
    bulgaria: 'bulgaria',
    cyprus: 'chipre',
    croatia: 'croacia',
    denmark: 'dinamarca',
    slovakia: 'eslovaquia',
    slovenia: 'eslovenia',
    netherlands: 'paises bajos',
    spain: 'espana',
    estonia: 'estonia',
    finland: 'finlandia',
    france: 'francia',
    greece: 'grecia',
    hungary: 'hungria',
    ireland: 'irlanda',
    italy: 'italia',
    latvia: 'letonia',
    lithuania: 'lituania',
    luxembourg: 'luxemburgo',
    malta: 'malta',
    poland: 'polonia',
    portugal: 'portugal',
    'czech republic': 'republica checa',
    czechia: 'republica checa',
    romania: 'rumania',
    sweden: 'suecia'
  };
  return aliases[normalized] || normalized;
}

export function isSupportedWorkDestination(destination: string): boolean {
  const normalizedDestination = normalizeDestination(destination);
  return SUPPORTED_WORK_DESTINATIONS.some(value => normalizeDestination(value) === normalizedDestination);
}

export function isSupportedProgram(destination: string, program: string): boolean {
  const normalizedDestination = normalizeDestination(destination);
  const canonicalDestination = SUPPORTED_WORK_DESTINATIONS.find(
    value => normalizeDestination(value) === normalizedDestination
  );
  return !!canonicalDestination && (SUPPORTED_PROGRAMS_BY_DESTINATION[canonicalDestination] || [])
    .includes(program.trim());
}

export async function lockApplicant(manager: EntityManager, userId: string): Promise<boolean> {
  const user = await manager.getRepository(User).findOne({
    where: { id: userId },
    lock: { mode: 'pessimistic_write' }
  });
  return !!user;
}

export async function findBlockingApplication(
  manager: EntityManager,
  userId: string,
  destination: string,
  excludeApplicationId?: string
): Promise<WorkVisaApplication | null> {
  const normalizedDestination = normalizeDestination(destination);
  if (!normalizedDestination) return null;

  const applications = await manager.getRepository(WorkVisaApplication).find({
    where: { userId, status: In(APPLICATIONS_BLOCKING_NEW_ATTEMPTS) }
  });
  return applications.find(application =>
    application.id !== excludeApplicationId
      && normalizeDestination(application.destination) === normalizedDestination
  ) || null;
}
