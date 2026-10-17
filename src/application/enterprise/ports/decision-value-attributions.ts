import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { RequestContext } from '@/application/platform/request-context'
import type { DecisionValueEffectOwner } from '@/domain/enterprise/decision-value-attribution'
import type {
  CreateDecisionValueAttribution,
  DecisionValueAttributionSources,
  StoredDecisionValueAttribution,
} from '../dtos/decision-value-attribution'
import type {
  EnterpriseCurrentReadAccessReader,
  EnterpriseCurrentWriteAccessReader,
} from './current-access-reader'
export interface DecisionValueAttributionSourceReader {
  /** canonical effect origin는 주장 문자열이 아니라 현재 권리를 검증한 고정 원천에서 반환합니다. */
  hydrate(
    context: RequestContext,
    input: CreateDecisionValueAttribution,
    purpose: 'read' | 'process' | 'internal_report',
  ): Promise<DecisionValueAttributionSources>
  requireCurrentSources(
    context: RequestContext,
    document: StoredDecisionValueAttribution,
    purpose: 'read' | 'process' | 'internal_report',
  ): Promise<void>
}
export interface DecisionValueAttributionReader {
  list?(
    scope: EnterpriseScope,
    input: { caseId: string; comparisonId: string; limit: number },
  ): Promise<readonly StoredDecisionValueAttribution[]>
  getById(scope: EnterpriseScope, id: string): Promise<StoredDecisionValueAttribution | null>
  findCommand(
    scope: EnterpriseScope,
    caseId: string,
    actorId: string,
    logicalCommandId: string,
  ): Promise<StoredDecisionValueAttribution | null>
  getRepresentativeOwner(
    scope: EnterpriseScope,
    effectKey: string,
  ): Promise<DecisionValueEffectOwner | null>
}
export interface DecisionValueAttributionRepository extends DecisionValueAttributionReader {
  /** 같은 transaction에서 원천 효과의 한 대표 소유자만 확보합니다. 같은 안건·가치 엔터티의 새 개정은 허용합니다. */
  reserveRepresentative(scope: EnterpriseScope, owner: DecisionValueEffectOwner): Promise<boolean>
  insert(document: StoredDecisionValueAttribution): Promise<void>
}
export interface DecisionValueAttributionReadPorts {
  readonly currentAccess: EnterpriseCurrentReadAccessReader
  readonly sources: DecisionValueAttributionSourceReader
  readonly attributions: DecisionValueAttributionReader
}
export interface DecisionValueAttributionWritePorts extends Omit<
  DecisionValueAttributionReadPorts,
  'currentAccess' | 'attributions'
> {
  readonly currentAccess: EnterpriseCurrentWriteAccessReader
  readonly attributions: DecisionValueAttributionRepository
  readonly audit: {
    recordAttribution(
      context: RequestContext,
      document: StoredDecisionValueAttribution,
    ): Promise<void>
  }
}
export interface DecisionValueAttributionUnitOfWork {
  readSnapshot<T>(work: (ports: DecisionValueAttributionReadPorts) => Promise<T>): Promise<T>
  writeSnapshot<T>(work: (ports: DecisionValueAttributionWritePorts) => Promise<T>): Promise<T>
}
