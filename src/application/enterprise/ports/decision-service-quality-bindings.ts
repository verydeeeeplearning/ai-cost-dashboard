import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  DecisionServiceQualityBindingLookup,
  DecisionServiceQualityBindingRegistration,
  DecisionServiceQualityBindingState,
  StoredDecisionServiceQualityBinding,
} from '../dtos/decision-service-quality-binding'
export interface DecisionServiceQualityBindingCodec {
  normalizeRegistration(value: unknown): DecisionServiceQualityBindingRegistration
  parseBinding(value: unknown): StoredDecisionServiceQualityBinding
  parseState(value: unknown): DecisionServiceQualityBindingState
}
export interface DecisionServiceQualityBindingReader {
  getById(scope: EnterpriseScope, id: string): Promise<StoredDecisionServiceQualityBinding | null>
  findFixed(
    scope: EnterpriseScope,
    lookup: DecisionServiceQualityBindingLookup,
  ): Promise<StoredDecisionServiceQualityBinding | null>
  currentState(
    scope: EnterpriseScope,
    bindingRevisionId: string,
  ): Promise<DecisionServiceQualityBindingState | null>
}
export interface DecisionServiceQualityBindingRepository extends DecisionServiceQualityBindingReader {
  insert(binding: StoredDecisionServiceQualityBinding): Promise<void>
  /** 동일 정책 행을 잠근 뒤 현재 개정과 비교합니다. 철회 후 재활성화하지 않습니다. */
  appendState(
    state: DecisionServiceQualityBindingState,
    expectedStateRevisionId: string | null,
    expectedGeneration: number,
  ): Promise<boolean>
}
