import { PlatformError } from './platform-errors'
import type { RequestContext } from './request-context'
import type { AuditLog, NewAuditEvent } from './ports/audit-log'
import { AUDIT_ACTION_SPECS, type AuditAction } from '@/domain/platform/audit/audit-action'

export interface AuditRecordInput {
  readonly organizationId: string | null
  readonly action: AuditAction
  readonly targetId: string
  readonly details: NewAuditEvent['details']
  readonly beforeRevisionId?: string | null
  readonly afterRevisionId?: string | null
  readonly reason?: string | null
}

const EMAIL = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i

/** 도메인 동작 표의 대상 종류와 요청 문맥을 채운 감사 기록을 추가한다. */
export async function recordAuditEvent(
  context: RequestContext,
  input: AuditRecordInput,
  log: AuditLog,
): Promise<void> {
  if (context.actor.kind !== 'user' && context.actor.kind !== 'system') {
    throw new PlatformError('UNAUTHENTICATED')
  }
  const specification = AUDIT_ACTION_SPECS[input.action]
  const actualKeys = Object.keys(input.details).sort()
  const expectedKeys = [...specification.details].sort()
  if (
    actualKeys.length !== expectedKeys.length ||
    actualKeys.some((key, index) => key !== expectedKeys[index]) ||
    Object.values(input.details).some((value) =>
      typeof value === 'string'
        ? EMAIL.test(value)
        : Array.isArray(value) && value.some((item) => EMAIL.test(item)),
    )
  ) {
    throw new PlatformError('VALIDATION_FAILED', '감사 기록의 details 항목이 올바르지 않다.')
  }
  const actor: NewAuditEvent['actor'] =
    context.actor.kind === 'user'
      ? { kind: 'user', userId: context.actor.userId }
      : { kind: 'system', source: context.actor.source }
  await log.append({
    organizationId: input.organizationId,
    actor,
    action: input.action,
    target: { type: specification.target, id: input.targetId },
    requestId: context.requestId,
    beforeRevisionId: input.beforeRevisionId ?? null,
    afterRevisionId: input.afterRevisionId ?? null,
    reason: input.reason ?? null,
    details: input.details,
    occurredAt: context.now,
  })
}
