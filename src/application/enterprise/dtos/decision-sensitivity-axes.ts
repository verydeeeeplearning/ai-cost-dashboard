import type { EnterpriseScope, EnterprisePeriod } from '@/domain/enterprise/context'
import type {
  DecisionAxisScenario,
  DecisionAxisComponentScope,
  DecisionSensitivityAxis,
} from '@/domain/enterprise/decision-multi-axis-sensitivity'
import type { DecisionVerificationCheck } from '@/domain/enterprise/decision-estimation-policy'
import type { evaluateDecisionSensitivity } from '../use-cases/evaluate-decision-sensitivity'

export const SYNTHETIC_DECISION_AXIS_POLICY_KEY =
  'company/customer-support-analysis-axes/1' as const
export interface DecisionAxisSelection extends EnterpriseScope {
  readonly caseId: string
  readonly caseRevisionId: string
  readonly evaluationRunId: string
  readonly evaluationFingerprint: string
  readonly modelSourceManifestHash: string
}
export interface DecisionAxisDescriptor {
  readonly axis: DecisionSensitivityAxis
  readonly label: string
  readonly unit: string
  readonly interpretation: 'scenario_range'
  readonly reason: string
  readonly low: string | null
  readonly base: string | null
  readonly high: string | null
  readonly validDomain: { readonly min: string | null; readonly max: string | null }
  readonly allowed: boolean
  readonly reasonCode: string | null
}
/** 기존 고정 모델과 공개 quote는 보존하고 새 범위 정책만 별도 E02로 채택합니다. */
export interface DecisionAxisPolicyDocument extends DecisionAxisSelection {
  readonly format: 'ai-cost-dashboard/decision-axis-policy'
  readonly version: 1
  readonly policyKey: typeof SYNTHETIC_DECISION_AXIS_POLICY_KEY
  readonly serviceId: string
  readonly modelId: string
  readonly declaredAt: string
  readonly period: EnterprisePeriod
  readonly currency: string
  readonly syntheticDependency: true
  readonly axes: readonly DecisionAxisDescriptor[]
  readonly scenarios: readonly (DecisionAxisScenario & { readonly label: string })[]
  readonly verificationChecks: readonly DecisionVerificationCheck[]
  readonly gpuCapacity: readonly {
    readonly alternativeRevisionId: string
    readonly unit: string
    readonly instanceCount: string
    readonly availableHours: string
    readonly throughputPerInstanceHour: string
    readonly period: EnterprisePeriod
    readonly policyKey: string
    readonly definitionKey: string
    readonly nativeTcaPin: {
      readonly runId: string
      readonly fingerprint: string
      readonly inputHash: string
      readonly resultHash: string
      readonly engineArtifactHash: string | null
    } | null
  }[]
}
export interface FixedDecisionAxisPolicy {
  readonly evidenceRevisionId: string
  readonly payloadHash: string
  readonly sourceRevisionId: string
  readonly sourceHash: string
  readonly adoptedAt: string
  readonly document: DecisionAxisPolicyDocument
}
export interface DecisionSensitivityAxesView {
  readonly format: 'ai-cost-dashboard/decision-sensitivity-axes'
  readonly context: DecisionAxisSelection
  readonly fixedPolicy: FixedDecisionAxisPolicy | null
  readonly axes: readonly DecisionAxisDescriptor[]
  readonly scenarios: readonly (DecisionAxisScenario & { readonly label: string })[]
  readonly actions: {
    readonly prepare: { readonly allowed: boolean; readonly reasonCode: string | null }
    readonly enqueue: { readonly allowed: boolean; readonly reasonCode: string | null }
  }
  readonly syntheticDependency: true
}
type LegacyDocument = Awaited<ReturnType<typeof evaluateDecisionSensitivity>>
/** 기존 G05의 점·미산정 구간·교차 표시와 같은 자료 구조를 사용합니다. */
export type DecisionMultiAxisSensitivityDocument = Omit<
  LegacyDocument,
  'format' | 'engineVersion' | 'inputManifest' | 'result'
> & {
  readonly format: 'ai-cost-dashboard/decision-multi-axis-sensitivity'
  readonly engineVersion: 'decision-multi-axis-sensitivity/1'
  readonly inputManifest: Omit<
    LegacyDocument['inputManifest'],
    'engineVersion' | 'evaluationEngineVersion' | 'sourceManifest'
  > & {
    readonly engineVersion: 'decision-multi-axis-sensitivity/1'
    readonly evaluationEngineVersion: 'decision-multi-axis-sensitivity/1'
    readonly axis: DecisionAxisDescriptor
    readonly fixedPolicy: FixedDecisionAxisPolicy
    readonly parentModelSourceManifestHash: string
    readonly sourceManifest: Omit<
      LegacyDocument['inputManifest']['sourceManifest'],
      'format' | 'engineVersion'
    > & {
      readonly format: 'decision-multi-axis-source/1'
      readonly engineVersion: 'decision-multi-axis-sensitivity/1'
      readonly componentScope: DecisionAxisComponentScope
    }
  }
  readonly result: Omit<LegacyDocument['result'], 'engineVersion' | 'points'> & {
    readonly engineVersion: 'decision-multi-axis-sensitivity/1'
    readonly points: readonly (Omit<LegacyDocument['result']['points'][number], 'inputManifest'> & {
      readonly inputManifest: Omit<
        LegacyDocument['result']['points'][number]['inputManifest'],
        'engineVersion' | 'format' | 'values'
      > & {
        readonly engineVersion: 'decision-multi-axis-sensitivity/1'
        readonly format: 'decision-multi-axis-point/1'
        readonly values: {
          readonly axisValue: string
          readonly demand: string
          readonly wageMultiplier: string
          readonly usdFxRate: string | null
          readonly gpuUtilization: string | null
          readonly scenarioId: string | null
        }
      }
    })[]
    readonly axisLabel: string
    readonly axisUnit: string
    readonly rangeInterpretation: 'scenario_range'
    readonly scenarios: readonly {
      readonly id: string
      readonly label: string
      readonly pointValue: string
    }[]
    readonly verificationChecks: readonly DecisionVerificationCheck[]
  }
}
