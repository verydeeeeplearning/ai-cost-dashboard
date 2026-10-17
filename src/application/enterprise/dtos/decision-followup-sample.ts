import type { EnterpriseScope, EnterprisePeriod } from '@/domain/enterprise/context'
import type { EnterpriseDataReference } from '../access'

export interface DecisionFollowupSamplePin {
  readonly id: string
  readonly payloadHash: string
  readonly kind: string
}
/** 현재 권리·고정 원천·실행 범위를 검증한 reader가 제공합니다. 생성 시각은 관측 시각이 아닙니다. */
export interface DecisionFollowupSample extends EnterpriseScope {
  readonly serviceId: string
  readonly sourceComparisonId: string
  readonly sourceComparisonHash: string
  readonly economicSampleKey: string
  readonly producerEventKey: string
  readonly metric: string
  readonly status: 'calculated' | 'unknown'
  readonly value: string | null
  readonly unit: string
  readonly period: EnterprisePeriod
  readonly observedAt: string | null
  readonly generatedAt: string
  readonly reasonCodes: readonly string[]
  readonly cohort: {
    readonly populationId: string
    readonly cohortId: string
    readonly definitionRevisionIds: readonly string[]
    readonly basis: 'cohort_complete' | 'period_operational'
    readonly closed: boolean
    readonly observedUntil: string | null
  }
  readonly execution: {
    readonly planId: string
    readonly planRevisionId: string
    readonly observationRevisionId: string
    readonly actualAppliedAt: string | null
    readonly appliedCount: string | null
    readonly targetCount: string | null
  }
  readonly syntheticDependency: boolean
  readonly sourcePins: readonly DecisionFollowupSamplePin[]
  readonly dataReferences: readonly EnterpriseDataReference[]
}
