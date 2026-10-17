import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { createSupplyChainComparison } from '@/application/enterprise/supply-chain-comparison'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { RegisteredWorkloadResultPacket } from '@/application/enterprise/registered-workload-result'
import type { WorkloadEligibilityCheck } from '@/domain/enterprise/workload-requirement'
import { createDecisionFactObservation } from '@/domain/enterprise/decision-fact-observation'
import { evaluateSupplyChainObservationCosts } from '@/domain/enterprise/token-supply-chain-cost'
import {
  evaluateSupplyChainCapacity,
  type SupplyChainCapacityBasis,
} from '@/domain/enterprise/supply-chain-capacity'
import { caseRevision, makeAlternative, uid } from '../../domain/enterprise/decision-fixtures'

const hasher = {
  sha256Hex: async (text: string) => createHash('sha256').update(text).digest('hex'),
}
const input = () => ({
  contractVersion: 'token-supply-chain/1' as const,
  caseRevision,
  alternatives: [makeAlternative(6), makeAlternative(8, '0')],
  evidence: [],
  publicEvidence: [],
  observationCosts: [],
  registeredResults: [],
  capacity: null,
  contractCash: null,
})
const measured = (): RegisteredWorkloadResultPacket => {
  const target = {
    configurationKey: 'config-1',
    configurationHash: 'a'.repeat(64),
    packRevisionId: 'rubric/1',
    packHash: 'b'.repeat(64),
    cohortId: 'october',
    split: 'test',
    holdout: true,
  }
  const checks: WorkloadEligibilityCheck[] = (
    ['quality', 'slo', 'capability', 'policy'] as const
  ).map((condition) => ({
    condition,
    state: 'pass',
    basis: 'synthetic',
    reason: '같은 등록 평가 조건',
  }))
  return {
    binding: {
      ...caseRevision,
      format: 'workload-result-binding',
      version: 1,
      definitionRevisionId: uid(20),
      definitionHash: 'a'.repeat(64),
      requirementRevisionId: uid(21),
      requirementHash: 'b'.repeat(64),
      serviceId: uid(1),
      populationId: 'completed-inquiries',
      unit: 'item',
      result: { kind: 'dataset', revisionId: uid(250), payloadHash: 'c'.repeat(64) },
      sourceHash: 'd'.repeat(64),
      sourceRevisionId: uid(251),
      sourceContext: {
        organizationId: caseRevision.organizationId,
        dataMode: 'demo',
        scope: 'organization',
      },
      target,
      targetHash: createHash('sha256').update(canonicalJson(target)).digest('hex'),
      metadataHash: 'e'.repeat(64),
      rightsRevisionId: uid(252),
      rightsHash: 'f'.repeat(64),
      sourceStateRevisionId: uid(253),
      checkedAt: '2026-10-13T00:00:00Z',
      applicability: 'direct',
      reasonCodes: [],
    },
    applicability: 'direct',
    quality: {
      status: 'calculated',
      value: '0.8',
      metric: 'joint_quality_slo_pass_rate',
      scope: 'measured_subset',
      confidence: 'assumed',
    },
    metadata: {
      ...target,
      format: 'registered-workload-result-metadata',
      version: 1,
      sourceHash: 'd'.repeat(64),
      sampleMethod: 'full_population',
      sampleCount: '10000',
      missingCount: '0',
      languages: ['ko'],
      capabilities: [],
      contextTokens: 16000,
      maximumE2eMs: '1000',
      qualityScoreThreshold: '0.9',
      basis: 'synthetic',
    },
    counts: { evaluated: '10000', jointPassed: '8000', missing: '0' },
    checks,
    missingConditions: [],
    reasonCodes: [],
    provenance: { sourceKind: 'synthetic_fixture', syntheticDependency: true },
  }
}

describe('공통 공급망 비교 fragment', () => {
  it('업무 QA를 통과해도 필수 예산 제약을 위반한 대안을 적격 순위로 만들지 않습니다', async () => {
    const packet = measured(),
      value = input()
    const document = await createSupplyChainComparison(hasher, {
      ...value,
      caseRevision: {
        ...value.caseRevision,
        constraints: [
          {
            id: uid(195),
            kind: 'budget',
            operator: 'lte',
            threshold: '1',
            required: true,
            costScope: 'full_tca',
          },
        ],
      },
      alternatives: value.alternatives.map((row) => ({
        ...row,
        workloadResultBindings: [packet.binding!],
      })),
      registeredResults: value.alternatives.map((row) => ({
        alternativeRevisionId: row.id,
        packet,
      })),
    })
    expect(document.rows[0]).toMatchObject({
      eligibility: 'excluded',
      executionEligible: false,
      rank: null,
    })
    expect(document.rows[1]).toMatchObject({ eligibility: 'eligible', rank: 1 })
  })
  it('과거 direct binding이 있어도 현재 대상 적합성이 바뀌면 단가·선택으로 재사용하지 않습니다', async () => {
    const packet: RegisteredWorkloadResultPacket = {
      ...measured(),
      applicability: 'related',
      quality: { status: 'unknown', reasonCode: 'TARGET_CONDITIONS_NOT_MEASURED' },
    }
    const value = input()
    const document = await createSupplyChainComparison(hasher, {
      ...value,
      alternatives: value.alternatives.map((row) => ({
        ...row,
        workloadResultBindings: [packet.binding!],
      })),
      registeredResults: value.alternatives.map((row) => ({
        alternativeRevisionId: row.id,
        packet,
      })),
    })
    expect(document.rows[0]).toMatchObject({
      eligibility: 'pending_validation',
      unitCost: null,
      rank: null,
    })
  })
  it('같은 기간의 다른 모집단 비용을 현재 binding에 귀속하지 않습니다', async () => {
    const value = input(),
      packet = measured()
    const cost = evaluateSupplyChainObservationCosts({
      observation: createDecisionFactObservation({
        context: {
          organizationId: caseRevision.organizationId,
          dataMode: 'demo',
          period: caseRevision.period,
          serviceKey: 'support',
          populationId: 'different-population',
          cohortId: 'october',
          configurationKey: 'config-1',
          definitionKey: 'inquiries',
          unit: 'item',
        },
        records: [],
        selectedAttempts: [],
        tokenSemantics: [],
      }),
      currency: 'KRW',
      costBasis: 'period_cost',
      adjustmentPolicy: 'separate_events',
      eventRelations: [],
      additionalComponents: [],
      missingComponents: [],
    })
    await expect(
      createSupplyChainComparison(hasher, {
        ...value,
        alternatives: value.alternatives.map((row) => ({
          ...row,
          workloadResultBindings: [packet.binding!],
        })),
        registeredResults: value.alternatives.map((row) => ({
          alternativeRevisionId: row.id,
          packet,
        })),
        observationCosts: [{ alternativeRevisionId: value.alternatives[0]!.id, value: cost }],
      }),
    ).rejects.toMatchObject({ code: 'COMPARISON_SCOPE_MISMATCH' })
  })
  it('새 명시 버전의 표와 근거는 같은 고정 manifest·projection을 사용합니다', async () => {
    const document = await createSupplyChainComparison(hasher, input())
    expect(document).toMatchObject({
      format: 'ai-cost-dashboard/token-supply-chain-comparison',
      version: 1,
      context: { caseRevisionId: uid(4) },
      selectionRecommended: false,
      syntheticDependency: true,
      requiresCurrentAccessCheck: true,
    })
    expect(document.rows.map((row) => row.alternativeRevisionId)).toEqual([uid(6), uid(8)])
    expect(document.projectionHash).toMatch(/^[a-f0-9]{64}$/)
    expect(document.sourceManifestHash).toMatch(/^[a-f0-9]{64}$/)
    expect(await createSupplyChainComparison(hasher, input())).toEqual(document)
    expect(JSON.parse(JSON.stringify(document))).toEqual(document)
  })
  it('알려진 0원과 품질·결과의 미확인을 분리하며 구형 품질 가정으로 순위를 만들지 않습니다', async () => {
    const document = await createSupplyChainComparison(hasher, input())
    expect(document.rows[1]).toMatchObject({
      cost: { status: 'calculated', value: { amount: '0', currency: 'KRW' } },
      quality: null,
      unitCost: null,
      rank: null,
      eligibility: 'pending_validation',
      executionEligible: false,
    })
    expect(document.actions.freezeForReview).toBe(true)
  })
  it('저가 후보의 명시 품질 실패는 비용과 별도로 제외하며 원값은 남습니다', async () => {
    const value = input()
    const document = await createSupplyChainComparison(hasher, {
      ...value,
      evidence: [
        {
          alternativeRevisionId: uid(8),
          checks: [
            { condition: 'quality', state: 'fail', basis: 'observed', reason: '필수 품질 미달' },
          ],
        },
      ],
    })
    expect(document.rows[1]).toMatchObject({
      eligibility: 'excluded',
      executionEligible: false,
      rank: null,
    })
    expect(document.rows[1]!.cost).toMatchObject({ status: 'calculated', value: { amount: '0' } })
  })
  it('지원하지 않는 버전·중복 또는 다른 대안 sidecar를 거부합니다', async () => {
    await expect(
      createSupplyChainComparison(hasher, { ...input(), contractVersion: 'token-supply-chain/2' }),
    ).rejects.toThrow()
    const row = { alternativeRevisionId: uid(99), checks: [] }
    await expect(
      createSupplyChainComparison(hasher, { ...input(), evidence: [row] }),
    ).rejects.toThrow()
    await expect(
      createSupplyChainComparison(hasher, { ...input(), evidence: [row, row] }),
    ).rejects.toThrow()
  })
  it('source hash가 바뀌면 공통 원값은 새 manifest로 구분됩니다', async () => {
    const evidence = {
      id: 'aa/model-1',
      sourceKey: 'artificial-analysis',
      snapshotId: 'aa-20261012',
      snapshotHash: 'a'.repeat(64),
      sourceRecordKey: 'model-1',
      metric: 'intelligence_index',
      value: '50',
      low: null,
      high: null,
      unit: 'index',
      conditions: {},
      attribution: 'AA',
      permittedUses: ['reference'],
    }
    const a = await createSupplyChainComparison(hasher, { ...input(), publicEvidence: [evidence] })
    const b = await createSupplyChainComparison(hasher, {
      ...input(),
      publicEvidence: [{ ...evidence, snapshotHash: 'b'.repeat(64) }],
    })
    expect(a.rows).toEqual(b.rows)
    expect(a.sourceManifestHash).not.toBe(b.sourceManifestHash)
    expect(a.projectionHash).not.toBe(b.projectionHash)
    expect(a.publicEvidence[0]!.value).toBe('50')
  })
  it('같은 고정 원문에 연결한 정책 문서는 결합 행의 미확인을 해소하며 QA packet을 덮어쓰지 않습니다', async () => {
    const packet = {
        ...measured(),
        missingConditions: ['ENDPOINT_POLICY_NOT_CHECKED', 'MEASURED_SUBSET_ONLY'],
      },
      value = input()
    const document = await createSupplyChainComparison(hasher, {
      ...value,
      alternatives: value.alternatives.map((row) => ({
        ...row,
        workloadResultBindings: [packet.binding!],
      })),
      registeredResults: value.alternatives.map((row) => ({
        alternativeRevisionId: row.id,
        packet,
      })),
      evidence: value.alternatives.map((row) => ({
        alternativeRevisionId: row.id,
        checks: [
          {
            condition: 'policy',
            state: 'pass',
            basis: 'synthetic',
            reason: '등록된 endpoint 정책 문서를 같은 요구와 대사했습니다.',
          },
        ],
      })),
    })
    expect(document.rows[0]?.missingEvidence).not.toContain('ENDPOINT_POLICY_NOT_CHECKED')
    expect(document.rows[0]?.missingEvidence).toContain('MEASURED_SUBSET_ONLY')
    expect(packet.missingConditions).toEqual([
      'ENDPOINT_POLICY_NOT_CHECKED',
      'MEASURED_SUBSET_ONLY',
    ])
    expect(document.rows[0]?.unitCost).toBeNull()
  })
  it('동일 전모집단 결과와 전체 TCA만 단가·순위에 쓰며 공동 합격은 100%가 아니어도 됩니다', async () => {
    const packet = measured()
    const value = input()
    const document = await createSupplyChainComparison(hasher, {
      ...value,
      alternatives: value.alternatives.map((row) => ({
        ...row,
        workloadResultBindings: [packet.binding!],
      })),
      registeredResults: value.alternatives.map((row) => ({
        alternativeRevisionId: row.id,
        packet,
      })),
    })
    expect(document.rows[0]).toMatchObject({
      eligibility: 'eligible',
      executionEligible: true,
      unitCost: { amount: '1250', currency: 'KRW', unit: 'item' },
      rank: 2,
    })
    expect(document.rows[1]).toMatchObject({ unitCost: { amount: '0' }, rank: 1 })
  })
  it('닫히지 않은 모집단의 관측값은 보존하지만 전체 단가·순위는 미확인입니다', async () => {
    const packet = { ...measured(), missingConditions: ['COHORT_NOT_CLOSED'] }
    const value = input()
    const document = await createSupplyChainComparison(hasher, {
      ...value,
      alternatives: value.alternatives.map((row) => ({
        ...row,
        workloadResultBindings: [packet.binding!],
      })),
      registeredResults: value.alternatives.map((row) => ({
        alternativeRevisionId: row.id,
        packet,
      })),
    })
    expect(document.rows[0]).toMatchObject({
      counts: { jointPassed: '8000' },
      unitCost: null,
      rank: null,
    })
  })
  it('같은 대안의 복수 공급 조건은 임의로 하나를 골라 실행 적격으로 표시하지 않습니다', async () => {
    const packet = measured(),
      binding = packet.binding!
    const value = input()
    const basis: SupplyChainCapacityBasis = {
      organizationId: caseRevision.organizationId,
      dataMode: caseRevision.dataMode,
      serviceKey: 'support',
      period: caseRevision.period,
      populationId: binding.populationId,
      cohortId: binding.target.cohortId,
      configurationKey: binding.target.configurationKey,
      definitionKey: 'joint',
      unit: binding.unit,
      definitionRevisionId: binding.definitionRevisionId,
      definitionHash: binding.definitionHash,
      requirementRevisionId: binding.requirementRevisionId,
      requirementHash: binding.requirementHash,
      resultBinding: {
        result: binding.result,
        metadataHash: binding.metadataHash,
        targetHash: binding.targetHash,
        applicability: binding.applicability,
      },
      modelKey: 'model',
      engineKey: 'api',
      precisionKey: 'native',
      inputTokens: 1000,
      outputTokens: 100,
      concurrency: 1,
    }
    const scenario = (number: number, mode: 'realtime' | 'batch') => ({
      scenarioId: uid(number),
      alternativeRevisionId: uid(6),
      sourceRef: {
        scope: 'organization' as const,
        organizationId: caseRevision.organizationId,
        dataMode: caseRevision.dataMode,
        dataType: 'synthetic_fixture' as const,
        revisionId: uid(number),
        applicabilityRevisionId: uid(950),
      },
      sourceHash: 'a'.repeat(64),
      costs: null,
      evaluation: evaluateSupplyChainCapacity({
        basis,
        demand: '100',
        hours: '24',
        deadlineRequirement: null,
        alternatives: [
          {
            id: uid(6),
            mode,
            checks: packet.checks,
            capacity: null,
            deadline: null,
            technicalTail: null,
            failureDomainKeys: [],
            reserveFailureDomainKeys: [],
          },
        ],
      }),
    })
    const common = {
      ...value,
      alternatives: value.alternatives.map((row) => ({
        ...row,
        workloadResultBindings: [binding],
      })),
      registeredResults: value.alternatives.map((row) => ({
        alternativeRevisionId: row.id,
        packet,
      })),
    }
    expect(
      (
        await createSupplyChainComparison(hasher, {
          ...common,
          capacity: [scenario(900, 'realtime')],
        })
      ).rows[0]?.executionEligible,
    ).toBe(true)
    const ambiguous = await createSupplyChainComparison(hasher, {
      ...common,
      capacity: [scenario(900, 'realtime'), scenario(901, 'batch')],
    })
    expect(ambiguous.rows[0]).toMatchObject({
      eligibility: 'pending_validation',
      executionEligible: false,
    })
    expect(ambiguous.rows[0]?.capacity).toHaveLength(2)
  })
})
