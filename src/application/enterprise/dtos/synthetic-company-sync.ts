import type {
  SyntheticCompanySelection,
  SyntheticCompanySettingsView,
} from './synthetic-company-settings'
import type { DecisionExecutionObservation } from '@/domain/enterprise/decision-execution-plan'
export type SyncSyntheticCompanyInput = SyntheticCompanySelection
export interface SyntheticCompanyExecutionReceipt {
  readonly sourceFactId: string
  readonly executionPlanId: string
  readonly observationRevisionId: string | null
  readonly coverageId: string | null
  readonly comparisonId: string | null
  readonly outcome: DecisionExecutionObservation['outcome'] | null
  readonly replayed: boolean
}
export interface SyncSyntheticCompanyResult {
  readonly sourceRefresh: 'received_facts_only' | 'source_refreshed'
  /** 저장된 원천 checkpoint의 수집 시각입니다. 소비 시각으로 대체하지 않습니다. */
  readonly collectedAt: string | null
  readonly status: 'prepared_waiting_for_observation' | 'synchronized'
  readonly settings: SyntheticCompanySettingsView
  /** 검증하여 처리한 고정 fact 참조입니다. 재수집 acceptCount나 신규 적용 수량이 아닙니다. */
  readonly acceptedFactIds: readonly string[]
  readonly executions: readonly SyntheticCompanyExecutionReceipt[]
  readonly syntheticDependency: true
}
