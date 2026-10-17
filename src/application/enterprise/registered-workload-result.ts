import { canonicalJson } from '@/application/mappers/canonical-json'
import type { Hasher } from '@/application/ports/hasher'
import { PlatformError } from '@/application/platform/platform-errors'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  assertSameEnterpriseScope,
  assertEnterpriseTimestamp,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import {
  assertMeasurementDatasetRevision,
  type MeasurementDatasetRevision,
  type MeasurementImport,
} from '@/domain/enterprise/measurement-dataset'
import {
  assertWorkloadRequirementRevision,
  type WorkloadRequirementRevision,
  type WorkloadEligibilityCheck,
} from '@/domain/enterprise/workload-requirement'
import type { OutcomeDefinitionRevision } from '@/domain/enterprise/outcome-definition'
import type { DecisionFact } from '@/domain/enterprise/decision-fact'
import type {
  EnterpriseEvidenceRevision,
  EnterpriseSourceStateRevision,
} from '@/domain/enterprise/evidence-source'
import {
  decideEnterpriseSourceUse,
  type EnterpriseSourceRightsRevision,
} from '@/domain/enterprise/source-rights'
import {
  assertWorkloadResultBinding,
  assertWorkloadResultTarget,
  type WorkloadResultBinding,
  type WorkloadResultMetadata,
  type WorkloadResultTarget,
  type WorkloadResultApplicability,
  type RegisteredWorkloadQuality,
  type RegisteredWorkloadResultPacket,
} from '@/domain/enterprise/workload-result-binding'
import { enterpriseRevisionHash } from './revision-hash'
import type { EnterpriseProvenance } from '@/domain/enterprise/revision'
import { summarizeOutcomeMeasurements } from '@/domain/enterprise/measurement'

type SourceAccess = {
  readonly currentRights: EnterpriseSourceRightsRevision
  readonly currentSourceState: EnterpriseSourceStateRevision['state']
  readonly sourceStateRevisionId: string | null
}
export type ResolvedRegisteredWorkloadResult = SourceAccess &
  (
    | {
        readonly kind: 'dataset'
        readonly dataset: MeasurementDatasetRevision
        readonly sourceImport: Pick<
          MeasurementImport,
          'id' | 'sourceHash' | 'sourceRevisionId' | 'workloadResultMetadata'
        >
      }
    | {
        readonly kind: 'fact'
        readonly capturedId: string
        readonly fact: DecisionFact
        readonly sourceRevisionId: string
      }
    | { readonly kind: 'evidence'; readonly evidence: EnterpriseEvidenceRevision }
  )
export interface RegisteredWorkloadResultInput {
  readonly scope: EnterpriseScope
  readonly definition: OutcomeDefinitionRevision
  readonly requirement: WorkloadRequirementRevision
  readonly target: WorkloadResultTarget
  /** 호출자가 같은 권한 snapshot에서 읽은 등록 자료만 전달합니다. HTTP 본문이 아닙니다. */
  readonly resolved: ResolvedRegisteredWorkloadResult
  readonly at: string
}
export type {
  RegisteredWorkloadQuality,
  RegisteredWorkloadResultPacket,
} from '@/domain/enterprise/workload-result-binding'
export function hashWorkloadResultTarget(hasher: Hasher, target: WorkloadResultTarget) {
  assertWorkloadResultTarget(target)
  return hasher.sha256Hex(canonicalJson(targetFields(target)))
}
const targetFields = (target: WorkloadResultTarget): WorkloadResultTarget => ({
  configurationKey: target.configurationKey,
  configurationHash: target.configurationHash,
  packRevisionId: target.packRevisionId,
  packHash: target.packHash,
  cohortId: target.cohortId,
  split: target.split,
  holdout: target.holdout,
})
const ratio = (count: bigint, denominator: bigint) =>
  Decimal.fromInteger(count).dividedBy(Decimal.fromInteger(denominator)).toString()

/** 등록 결과의 고정 원값만 계산합니다. 공개 지수와 client 점수는 입력으로 받지 않습니다. */
export async function resolveRegisteredWorkloadResult(
  hasher: Hasher,
  input: RegisteredWorkloadResultInput,
): Promise<RegisteredWorkloadResultPacket> {
  const { resolved, requirement, definition, target, scope, at } = input
  const sourceProvenance =
    resolved.kind === 'dataset'
      ? resolved.dataset.provenance
      : resolved.kind === 'evidence'
        ? resolved.evidence.provenance
        : {
            sourceKind: resolved.fact.sourceKind,
            syntheticDependency: resolved.fact.syntheticDependency,
          }
  const provenance: EnterpriseProvenance = {
    ...sourceProvenance,
    syntheticDependency:
      scope.dataMode === 'demo' ||
      sourceProvenance.syntheticDependency ||
      (resolved.kind === 'dataset' &&
        resolved.dataset.workloadResultMetadata?.basis === 'synthetic'),
  }
  assertEnterpriseTimestamp(at, 'at')
  assertWorkloadResultTarget(target)
  assertSameEnterpriseScope(scope, requirement)
  assertSameEnterpriseScope(scope, definition)
  assertWorkloadRequirementRevision(requirement, definition)
  if (definition.unit !== 'item' && definition.unit !== 'request')
    throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
  if (
    (await enterpriseRevisionHash(definition, hasher)) !== definition.payloadHash ||
    (await enterpriseRevisionHash(requirement, hasher)) !== requirement.payloadHash
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  const defaults: WorkloadEligibilityCheck[] = ['quality', 'slo', 'capability', 'policy'].map(
    (condition) => ({
      condition: condition as WorkloadEligibilityCheck['condition'],
      state: 'unknown',
      basis: 'unknown',
      reason: '등록 결과와 endpoint의 필수 조건 확인이 필요합니다.',
    }),
  )
  const unknown = (reason: string): RegisteredWorkloadResultPacket => ({
    binding: null,
    applicability: 'unknown',
    quality: { status: 'unknown', reasonCode: reason },
    metadata: null,
    counts: null,
    checks: defaults,
    missingConditions: [reason],
    reasonCodes: [reason],
    provenance,
  })
  const sourceRevisionId =
    resolved.kind === 'dataset'
      ? resolved.sourceImport.sourceRevisionId
      : resolved.kind === 'fact'
        ? resolved.sourceRevisionId
        : resolved.evidence.sourceRevisionId
  if (
    resolved.currentRights.sourceRevisionId !== sourceRevisionId ||
    (await enterpriseRevisionHash(resolved.currentRights, hasher)) !==
      resolved.currentRights.payloadHash
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  if (resolved.currentSourceState !== 'available' || resolved.sourceStateRevisionId === null)
    return unknown('RESULT_SOURCE_UNAVAILABLE')
  if (
    !(['read', 'process', 'internal_report'] as const).every(
      (use) => decideEnterpriseSourceUse(resolved.currentRights, use, at).allowed,
    )
  )
    return unknown('RESULT_RIGHTS_UNAVAILABLE')
  let result: WorkloadResultBinding['result'],
    sourceHash: string,
    metadata: WorkloadResultMetadata | null = null
  if (resolved.kind === 'dataset') {
    const dataset = resolved.dataset
    assertSameEnterpriseScope(scope, dataset)
    assertMeasurementDatasetRevision(dataset, definition)
    if (
      dataset.sourceImportId !== resolved.sourceImport.id ||
      dataset.sourceHash !== resolved.sourceImport.sourceHash ||
      dataset.provenance.sourceKind !== resolved.currentRights.sourceKind ||
      (await enterpriseRevisionHash(dataset, hasher)) !== dataset.payloadHash ||
      canonicalJson(dataset.workloadResultMetadata ?? null) !==
        canonicalJson(resolved.sourceImport.workloadResultMetadata ?? null)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    result = { kind: 'dataset', revisionId: dataset.id, payloadHash: dataset.payloadHash }
    sourceHash = dataset.sourceHash
    metadata = dataset.workloadResultMetadata ?? null
  } else if (resolved.kind === 'fact') {
    assertSameEnterpriseScope(scope, resolved.fact)
    const body = Object.fromEntries(
      Object.entries(resolved.fact).filter(([key]) => key !== 'payloadHash'),
    )
    if (
      (await hasher.sha256Hex(canonicalJson(body))) !== resolved.fact.payloadHash ||
      resolved.fact.sourceKind !== resolved.currentRights.sourceKind
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    result = {
      kind: 'fact',
      revisionId: resolved.capturedId,
      payloadHash: resolved.fact.payloadHash,
      sourceId: resolved.fact.sourceId,
      sourceRecordKey: resolved.fact.sourceRecordKey,
      sourceRevision: resolved.fact.sourceRevision,
    }
    sourceHash = resolved.fact.payloadHash
  } else {
    const evidence = resolved.evidence
    if (evidence.context.scope === 'organization')
      assertSameEnterpriseScope(scope, evidence.context)
    if (
      (await enterpriseRevisionHash(evidence, hasher)) !== evidence.payloadHash ||
      evidence.provenance.sourceKind !== resolved.currentRights.sourceKind
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    result = { kind: 'evidence', revisionId: evidence.id, payloadHash: evidence.payloadHash }
    sourceHash = evidence.payloadHash
  }
  const reasons: string[] = [],
    missing: string[] = ['ENDPOINT_POLICY_NOT_CHECKED']
  let applicability: WorkloadResultApplicability = 'unknown'
  let quality: RegisteredWorkloadQuality = {
    status: 'unknown',
    reasonCode: 'RESULT_METADATA_UNAVAILABLE',
  }
  let counts: RegisteredWorkloadResultPacket['counts'] = null
  const checks = defaults.map((check) => ({ ...check }))
  if (metadata && resolved.kind === 'dataset') {
    const dataset = resolved.dataset
    applicability =
      (
        [
          'configurationKey',
          'configurationHash',
          'packRevisionId',
          'packHash',
          'cohortId',
          'split',
          'holdout',
        ] as const
      ).every((key) => metadata[key] === target[key]) && dataset.cohort.cohortId === target.cohortId
        ? 'direct'
        : 'incompatible'
    if (applicability === 'incompatible') reasons.push('RESULT_CONDITIONS_MISMATCH')
    else {
      const requested = requirement.supplyChain
      const sameSlo =
        metadata.maximumE2eMs === null || requirement.maximumE2eMs === null
          ? metadata.maximumE2eMs === requirement.maximumE2eMs
          : Decimal.parse(metadata.maximumE2eMs).equals(Decimal.parse(requirement.maximumE2eMs))
      const sameQualityScore =
        metadata.qualityScoreThreshold === null || requirement.minimumQualityScore === null
          ? metadata.qualityScoreThreshold === requirement.minimumQualityScore
          : Decimal.parse(metadata.qualityScoreThreshold).equals(
              Decimal.parse(requirement.minimumQualityScore),
            )
      const attemptLimitConfirmed =
        requirement.maximumAttempts === definition.maxAttempts ||
        (dataset.measurementKind === 'outcome' &&
          dataset.records.length > 0 &&
          dataset.records.every(
            (row) => row.kind === 'outcome' && row.attemptNo <= requirement.maximumAttempts,
          ))
      const conditionMissing =
        requested &&
        (requested.languages.some((v) => !metadata.languages.includes(v)) ||
          requested.capabilities.some((v) => !metadata.capabilities.includes(v)) ||
          (requested.minimumContextTokens !== null &&
            (metadata.contextTokens === null ||
              metadata.contextTokens < requested.minimumContextTokens)))
      if (conditionMissing) missing.push('REQUIRED_CONDITIONS_NOT_TESTED')
      if (!sameSlo) missing.push('SLO_THRESHOLD_MISMATCH')
      if (!sameQualityScore) missing.push('QUALITY_SCORE_THRESHOLD_MISMATCH')
      if (!attemptLimitConfirmed) missing.push('ATTEMPT_LIMIT_NOT_CONFIRMED')
      if (metadata.basis === 'documented') missing.push('EVALUATION_CONDITIONS_NOT_OBSERVED')
      if (
        metadata.sampleCount === null ||
        metadata.missingCount === null ||
        metadata.sampleMethod === 'unknown'
      )
        missing.push('SAMPLE_SCOPE_UNKNOWN')
      if (
        !dataset.cohort.closed ||
        Date.parse(dataset.cohort.observedUntil) < Date.parse(definition.reworkDeadline)
      )
        missing.push('COHORT_NOT_CLOSED')
      if (dataset.cohort.basis !== 'cohort_complete') missing.push('COHORT_BASIS_NOT_COMPLETE')
      if (
        dataset.completeness.kind === 'partial' ||
        metadata.sampleMethod !== 'full_population' ||
        metadata.missingCount !== '0'
      )
        missing.push('MEASURED_SUBSET_ONLY')
      const populationSummary = summarizeOutcomeMeasurements(dataset, definition)
      if (
        populationSummary.status === 'unknown' &&
        ['COHORT_INCOMPLETE', 'SAMPLE_SCOPE_INCOMPLETE', 'EMPTY_SOURCE_UNKNOWN'].includes(
          populationSummary.reasonCode,
        )
      )
        missing.push('MEASURED_SUBSET_ONLY')
      const targetMeasured =
        !conditionMissing &&
        sameSlo &&
        sameQualityScore &&
        attemptLimitConfirmed &&
        metadata.basis !== 'documented'
      if (!targetMeasured) {
        applicability = 'related'
        quality = {
          status: 'unknown',
          reasonCode:
            missing.find((v) => v !== 'ENDPOINT_POLICY_NOT_CHECKED') ??
            'TARGET_CONDITIONS_NOT_MEASURED',
        }
      }
      {
        const row =
          dataset.records.length === 1 && dataset.records[0]?.kind === 'quality'
            ? dataset.records[0]
            : null
        let evaluated: bigint | null = null,
          joint: bigint | null = null,
          qualityPassed: bigint | null = null,
          sloPassed: bigint | null = null
        if (row && row.jointBasis === 'direct_joint' && row.jointPassedCount !== null) {
          evaluated = BigInt(row.eligibleCount) - BigInt(row.missingCount)
          joint = BigInt(row.jointPassedCount)
          qualityPassed = row.qualityPassedCount === null ? null : BigInt(row.qualityPassedCount)
          sloPassed = row.sloPassedCount === null ? null : BigInt(row.sloPassedCount)
          if (
            metadata.sampleMethod !== row.sampleMethod ||
            metadata.sampleCount !== evaluated.toString() ||
            metadata.missingCount !== row.missingCount
          )
            missing.push('SAMPLE_METADATA_MISMATCH')
        } else if (
          dataset.measurementKind === 'outcome' &&
          definition.outcomeKind === 'joint_quality_slo'
        ) {
          const last = new Map<
            string,
            Extract<MeasurementDatasetRevision['records'][number], { kind: 'outcome' }>
          >()
          for (const row of dataset.records)
            if (row.kind === 'outcome' && (last.get(row.outcomeId)?.attemptNo ?? 0) < row.attemptNo)
              last.set(row.outcomeId, row)
          if (
            [...last.values()].every(
              (row) =>
                !['arrived', 'processing', 'pending_review'].includes(row.status) &&
                row.jointBasis === 'direct_joint' &&
                row.qualityPassed !== null &&
                row.sloPassed !== null,
            )
          ) {
            evaluated = BigInt(last.size)
            joint = BigInt(
              [...last.values()].filter(
                (row) => row.status === 'accepted' && row.qualityPassed && row.sloPassed,
              ).length,
            )
            qualityPassed = BigInt([...last.values()].filter((row) => row.qualityPassed).length)
            sloPassed = BigInt([...last.values()].filter((row) => row.sloPassed).length)
            if (metadata.sampleCount !== evaluated.toString() || metadata.missingCount !== '0')
              missing.push('SAMPLE_METADATA_MISMATCH')
          }
        }
        if (
          evaluated !== null &&
          evaluated > 0n &&
          joint !== null &&
          !missing.includes('SAMPLE_METADATA_MISMATCH')
        ) {
          if (
            metadata.sampleMethod === 'full_population' &&
            (dataset.cohort.expectedPopulationCount === null ||
              BigInt(dataset.cohort.expectedPopulationCount) !== evaluated)
          )
            missing.push('MEASURED_SUBSET_ONLY')
          counts = {
            evaluated: evaluated.toString(),
            jointPassed: joint.toString(),
            missing: metadata.missingCount,
          }
          const basis =
            dataset.datumBasis === 'observed' &&
            !dataset.provenance.syntheticDependency &&
            metadata.basis === 'observed'
              ? ('observed' as const)
              : ('synthetic' as const)
          if (targetMeasured)
            quality = {
              status: 'calculated',
              value: ratio(joint, evaluated),
              metric: 'joint_quality_slo_pass_rate',
              scope: 'measured_subset',
              confidence: basis === 'observed' ? 'observed' : 'assumed',
            }
          if (targetMeasured && !missing.some((v) => v !== 'ENDPOINT_POLICY_NOT_CHECKED')) {
            checks[0] = {
              condition: 'quality',
              state:
                qualityPassed === null || requested?.minimumQualityPassRate === undefined
                  ? 'unknown'
                  : Decimal.parse(ratio(qualityPassed, evaluated)).compare(
                        Decimal.parse(requested.minimumQualityPassRate),
                      ) >= 0
                    ? 'pass'
                    : 'fail',
              basis,
              reason: '개별 점수 한도와 별도로 명시한 품질 합격률 기준만 비교합니다.',
            }
            checks[1] = {
              condition: 'slo',
              state:
                sloPassed === null || requested?.minimumSloPassRate === undefined
                  ? 'unknown'
                  : Decimal.parse(ratio(sloPassed, evaluated)).compare(
                        Decimal.parse(requested.minimumSloPassRate),
                      ) >= 0
                    ? 'pass'
                    : 'fail',
              basis,
              reason:
                '등록된 동일 SLO 한도에서 명시 합격률 기준만 비교합니다. 임의 100% 기준과 미래 보장은 없습니다.',
            }
            if (requested?.minimumQualityPassRate === undefined)
              missing.push('QUALITY_PASS_RATE_CRITERION_UNDECLARED')
            if (requested?.minimumSloPassRate === undefined)
              missing.push('SLO_PASS_RATE_CRITERION_UNDECLARED')
          }
        } else missing.push('JOINT_MEASUREMENT_UNAVAILABLE')
      }
      checks[2] = {
        condition: 'capability',
        state:
          requested && !conditionMissing && metadata.basis !== 'documented' ? 'pass' : 'unknown',
        basis: metadata.basis,
        reason:
          '등록 평가에 사용한 능력·언어·문맥 조건만 확인합니다. 모델 최대 문맥 보장이 아닙니다.',
      }
    }
  } else {
    reasons.push(
      resolved.kind === 'evidence' ? 'PROXY_NOT_WORKLOAD_QUALITY' : 'RESULT_METADATA_UNAVAILABLE',
    )
    if (resolved.kind === 'evidence') applicability = 'related'
    missing.push('RESULT_METADATA_UNAVAILABLE')
  }
  if (applicability === 'incompatible')
    quality = { status: 'unknown', reasonCode: 'RESULT_CONDITIONS_MISMATCH' }
  reasons.push(...missing)
  const binding: WorkloadResultBinding = {
    ...scope,
    format: 'workload-result-binding',
    version: 1,
    definitionRevisionId: definition.id,
    definitionHash: definition.payloadHash,
    requirementRevisionId: requirement.id,
    requirementHash: requirement.payloadHash,
    serviceId: definition.serviceId,
    period: definition.period,
    populationId: definition.populationId,
    unit: definition.unit,
    result,
    sourceHash,
    sourceRevisionId,
    sourceContext:
      resolved.kind === 'evidence'
        ? resolved.evidence.context
        : { ...scope, scope: 'organization' },
    target: targetFields(target),
    targetHash: await hashWorkloadResultTarget(hasher, target),
    metadataHash: metadata ? await hasher.sha256Hex(canonicalJson(metadata)) : null,
    rightsRevisionId: resolved.currentRights.id,
    rightsHash: resolved.currentRights.payloadHash,
    sourceStateRevisionId: resolved.sourceStateRevisionId,
    checkedAt: at,
    applicability,
    reasonCodes: [...new Set(reasons)],
  }
  assertWorkloadResultBinding(binding, scope)
  return {
    binding,
    applicability,
    quality,
    metadata,
    counts,
    checks,
    missingConditions: [...new Set(missing)],
    reasonCodes: binding.reasonCodes,
    provenance,
  }
}
