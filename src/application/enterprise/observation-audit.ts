import type { RequestContext } from '@/application/platform/request-context'
import type { ObservationTransactionalPorts } from './ports/observation-unit-of-work'
export interface ObservationAuditEvent {
  readonly organizationId: string
  readonly action:
    | 'measurement.previewed'
    | 'measurement.validated'
    | 'measurement.rejected'
    | 'measurement.confirmed'
    | 'measurement.replaced'
    | 'observation.revised'
    | 'observation.evaluated'
  readonly targetId: string
  readonly revisionId: string | null
  readonly previousRevisionId: string | null
  readonly generation: number
  readonly recordKind: string
  readonly sourceHash: string | null
}
/** 이 callback은 업무와 같은 tx의 등록된 감사 포트에만 기록합니다. 본문·금액·개인정보를 넘기지 않습니다. */
export type ObservationAuditRecorder = (
  tx: ObservationTransactionalPorts,
  context: RequestContext,
  event: ObservationAuditEvent,
) => Promise<void>
