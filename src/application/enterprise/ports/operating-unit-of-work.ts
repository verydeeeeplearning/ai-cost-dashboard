import type { EnterpriseReadPorts, EnterpriseTransactionalPorts } from './enterprise-unit-of-work'
import type { UnitOfWork } from '@/application/platform/ports/unit-of-work'
import type { OperatingRepository } from './operating-repository'
import type { RequestContext } from '@/application/platform/request-context'
import type { OperatingRecordKind } from '@/domain/enterprise/operating-revisions'
export type OperatingSourcePorts = Pick<
  EnterpriseReadPorts,
  'services' | 'measurements' | 'fixedReferences' | 'evidence'
>
export interface EnterpriseOperatingReadPorts {
  readonly operations: Pick<
    OperatingRepository,
    'getById' | 'getRevision' | 'list' | 'listRevisions' | 'validateSources'
  >
}
export interface EnterpriseOperatingWritePorts {
  readonly operations: OperatingRepository
}
export type OperatingReadPorts = EnterpriseReadPorts & EnterpriseOperatingReadPorts
export type OperatingTransactionalPorts = EnterpriseTransactionalPorts &
  EnterpriseOperatingWritePorts
export interface OperatingUnitOfWork extends UnitOfWork<OperatingTransactionalPorts> {
  readSnapshot<T>(work: (tx: OperatingReadPorts) => Promise<T>): Promise<T>
  writeSnapshot<T>(work: (tx: OperatingTransactionalPorts) => Promise<T>): Promise<T>
}
export interface OperatingAuditChange {
  readonly kind: OperatingRecordKind
  readonly organizationId: string
  readonly dataMode: 'demo' | 'customer'
  readonly serviceId: string
  readonly targetId: string
  readonly beforeRevisionId: string | null
  readonly afterRevisionId: string
  readonly generation: number
  readonly eventId: string | null
  readonly stage: 'planned' | 'assignment_confirmed' | 'executed' | 'observed' | null
}
/** 공통 감사 사전의 등록·recordAuditEvent 연결은 통합 담당이 제공한다. callback 실패는 전체 저장을 취소한다. */
export type OperatingAuditRecorder = (
  context: RequestContext,
  change: OperatingAuditChange,
  tx: OperatingTransactionalPorts,
) => Promise<void>
