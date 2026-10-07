import { PlatformError } from './platform-errors'
import type { RequestContext } from './request-context'
import type { AuditLog, NewAuditEvent } from './ports/audit-log'
import {
  AUDIT_ACTION_SPECS,
  isValidEnterpriseAuditDetails,
  isValidEnterpriseAuditReferences,
  type AuditAction,
} from '@/domain/platform/audit/audit-action'

export interface AuditRecordInput {
  readonly organizationId: string | null
  readonly action: AuditAction
  readonly targetId: string
  readonly details: NewAuditEvent['details']
  readonly beforeRevisionId?: string | null
  readonly afterRevisionId?: string | null
  /** 전사 감사는 서버 사유 코드만 기록합니다. 결정의 자연어 사유는 별도 권한을 가진 결정 객체에 저장합니다. */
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
  if (
    specification === undefined ||
    !isValidEnterpriseAuditDetails(input.action, input.details) ||
    !isValidEnterpriseAuditReferences(input.action, input)
  ) {
    throw new PlatformError('VALIDATION_FAILED', '감사 기록의 details 항목이 올바르지 않습니다.')
  }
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
