import { EntityManager } from 'typeorm';
import { ApplicationAuditEvent } from '../models/application-audit-event.entity.js';

interface AuditEventInput {
  applicationId?: string | null;
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: Record<string, unknown> | null;
  visibleToApplicant?: boolean;
}

export function recordAudit(manager: EntityManager, event: AuditEventInput) {
  return manager.getRepository(ApplicationAuditEvent).save(
    manager.getRepository(ApplicationAuditEvent).create({
      ...event,
      applicationId: event.applicationId ?? null,
      actorId: event.actorId ?? null,
      entityId: event.entityId ?? null,
      details: event.details ?? null,
      visibleToApplicant: event.visibleToApplicant ?? false
    })
  );
}
