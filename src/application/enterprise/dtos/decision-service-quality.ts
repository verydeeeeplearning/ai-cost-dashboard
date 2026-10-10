import type { EnterprisePeriod } from '@/domain/enterprise/context'
import type { DecisionServiceQualitySourceBasis } from './decision-service-quality-binding'

/** 원천의 정의 이름과 저장한 정의 개정 사이의 명시적 서버 정책입니다. */
export interface DecisionServiceQualityBinding {
  readonly definitionKey: string
  readonly definitionRevisionId: string
  readonly requirementRevisionId: string
  readonly policyVersion: string
}
export interface DecisionServiceQualityDto {
  readonly alternativeRevisionId: string
  readonly status: 'calculated' | 'unknown'
  readonly value: string | null
  readonly metric: 'joint_quality_slo_pass_rate'
  readonly scope: 'measured_subset'
  readonly reasonCodes: readonly string[]
  readonly syntheticDependency: boolean
  readonly confidence: 'observed' | 'assumed' | 'unknown'
  readonly counts: {
    readonly population: string
    readonly eligible: string
    readonly missing: string
    readonly completed: string
    readonly evaluated: string
    readonly jointPassed: string | null
  } | null
  readonly sampleMethod: 'full_population' | 'sampled' | 'synthetic_sample' | null
  /** 표본 수치만으로 전체 성과나 대안의 제약 충족을 확정하지 않습니다. */
  readonly populationOutcome: 'not_derived'
  readonly constraintAssessment: 'not_derived'
  readonly manifest: {
    readonly policyVersion: 'decision-service-quality/1'
    readonly binding: DecisionServiceQualityBinding | null
    readonly serviceId: string
    readonly serviceRevisionId: string
    readonly period: EnterprisePeriod
    readonly inputSnapshotHash: string | null
    readonly facts: readonly {
      readonly id: string
      readonly sourceId: string
      readonly sourceRecordKey: string
      readonly sourceRevision: string
      readonly payloadHash: string
    }[]
  }
}
export interface FixedDecisionServiceQualityView {
  readonly result: DecisionServiceQualityDto
  readonly sourceBasis: DecisionServiceQualitySourceBasis | null
  readonly fixedSources: {
    readonly workflowEvaluationId: string
    readonly workflowFingerprint: string
    readonly tcaEvaluationId: string
    readonly tcaFingerprint: string
    readonly ledgerRevisionId: string
    readonly ledgerHash: string
    readonly definitionHash: string | null
    readonly requirementHash: string | null
  }
  readonly persisted: false
}
