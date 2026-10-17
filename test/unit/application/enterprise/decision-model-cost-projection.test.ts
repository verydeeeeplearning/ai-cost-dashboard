import { expect, it } from 'vitest'
import { projectDecisionModelCandidateCosts } from '@/application/enterprise/project-decision-model-candidate-costs'
import type { DecisionAnalysisModel } from '@/domain/enterprise/decision-analysis-model'
import {
  sensitivityModel,
  sensitivityPolicy,
  sensitivityHasher,
} from '../../../support/decision-sensitivity'
import { uid } from '../../domain/enterprise/decision-fixtures'
import { assertCostLineRevision } from '@/domain/tca/cost-line'
import { costLineRevisionSchema } from '@/infrastructure/persistence/tca-ledger-schema'
import { projectDecisionModelCostsAtArtifact } from '@/infrastructure/enterprise/decision-analysis-engine-registry'
import type { DecisionAnalysisLaborBasis } from '@/domain/enterprise/decision-analysis-labor'
import { MoelPublishedLaborReference } from '@/infrastructure/enterprise/moel-published-labor-reference'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'

it('공개 임금의 원값으로 계산하고 미확인 사용자 부담을 원장의 부분 금액으로 보존한다', async () => {
  const m = model()
  const reader = new MoelPublishedLaborReference({
    bindings: { findSourceRevision: async () => uid(640) },
  })
  const input = await reader.readInput({
    kind: 'labor_statistics',
    revisionId: 'moel-labor-2025-2026-02-26',
    itemId: 'all-occupations-covered-industries-national',
  })
  if (!input) throw new Error('공식 임금 입력 없음')
  const alternative = m.model.segments[0]!.alternatives[0]!
  const selection = {
    alternativeRevisionId: alternative.id,
    reference: {
      revisionId: input.fixed.revisionId,
      itemId: input.fixed.itemId,
      normalizedHash: input.fixed.normalizedHash,
    },
    roleId: 'representative-role',
    population: input.reference.population,
    timeBasis: 'worked' as const,
    reason: '전체 직무 대표 역할의 명시 참조입니다.',
  }
  const basis: DecisionAnalysisLaborBasis = {
    selection,
    reference: input.reference,
    sourceRevisionId: uid(640),
    source: {} as DecisionAnalysisLaborBasis['source'],
    pinHash: input.sourcePinHash,
  }
  const changed = {
    ...m,
    version: 2 as const,
    modelPolicy: 'decision-analysis-model/2' as const,
    selection: { ...m.selection, laborSelections: [selection] },
    model: {
      ...m.model,
      segments: [
        {
          ...m.model.segments[0]!,
          alternatives: m.model.segments[0]!.alternatives.map((a) =>
            a.id === alternative.id
              ? {
                  ...a,
                  operating: {
                    ...a.operating!,
                    humanPricePerMinute: Money.of(Decimal.parse('400'), 'KRW'),
                    assumptions: { ...a.operating!.assumptions, operationsMinutes: '9228' },
                  },
                  laborBasis: basis,
                }
              : a,
          ),
        },
      ],
    },
  }
  const result = await projectDecisionModelCandidateCosts(
    changed,
    { recognitionBasis: 'period_cost', fixedCostClassifications: [] },
    sensitivityHasher,
  )
  const projected = result.alternatives[0]!
  expect(projected.eligibleForMaterialization).toBe(true)
  expect(projected.missingFields).toEqual(
    expect.arrayContaining(['employerBurden', 'fixedCostClassification']),
  )
  const labor = projected.rows.find((row) => row.sourceDecisionModel.rowKind === 'personnel')!
  expect(labor.originalAmount.status).toBe('unknown')
  if (labor.originalAmount.status !== 'unknown') throw new Error('총인건비 미확인')
  expect(labor.originalAmount.knownPartial?.amount.toString()).toBe('4205000')
  expect(projected.oracleTotal.status).toBe('unknown')
  expect(
    projected.total.status === 'unknown' && projected.total.knownPartial?.amount.toString(),
  ).toBe('382205000')
  expect(labor.sourceDecisionModel.version).toBe(2)
})

function model(): DecisionAnalysisModel {
  const m = sensitivityModel(),
    p = sensitivityPolicy(),
    ids = [uid(600), uid(601), uid(602)]
  const alternatives = m.segments[0]!.alternatives.map((a, i) => ({
    ...a,
    id: ids[i]!,
    operating: a.operating ? { ...a.operating, id: ids[i]! } : null,
    fixedCash: a.fixedCash ? { ...a.fixedCash, flows: a.fixedCash.flows.slice(0, 1) } : null,
  }))
  alternatives.push({ id: ids[2]!, operating: null, fixedCash: null, capacity: 'unknown' })
  return {
    ...m,
    format: 'ai-cost-dashboard/decision-analysis-model',
    version: 1,
    id: uid(603),
    createdAt: '2026-10-11T00:00:00.000Z',
    createdBy: uid(604),
    modelPolicy: 'decision-analysis-model/1',
    evaluationFingerprint: 'a'.repeat(64),
    sourceManifestHash: 'b'.repeat(64),
    payloadHash: 'c'.repeat(64),
    sourcePins: [],
    publicSnapshotHash: 'd'.repeat(64),
    publicSources: [],
    publicConversion: {
      quotedCurrency: 'KRW',
      reportCurrency: 'KRW',
      fixedRate: '1',
      appliedTo: 'token_prices_only',
      applicationCount: 0,
      roundingPolicy: 'decimal12_half_even',
      prices: [],
    },
    selection: {
      scope: { organizationId: m.organizationId, dataMode: m.dataMode },
      caseId: uid(605),
      caseRevisionId: uid(606),
      evaluationRunId: uid(607),
      temporalPolicy: 'snapshot_reference',
      fxRevisionId: null,
      demandDomain: { min: '0', max: '220000' },
      demandMultiplier: m.demandMultiplier,
      alternatives: ids.map((id, i) => ({
        alternativeRevisionId: id,
        operatingRevisionId: i < 2 ? uid(610 + i) : null,
        inputPriceRevisionId: null,
        outputPriceRevisionId: null,
      })),
    },
    model: { ...m, segments: [{ ...m.segments[0]!, max: '220000', alternatives }] },
    policy: { ...p, baselineAlternativeId: ids[0]!, alternativeIds: ids },
  }
}
function classifications(m: DecisionAnalysisModel) {
  return m.model.segments[0]!.alternatives.filter((a) => a.fixedCash).map((a) => ({
    alternativeRevisionId: a.id,
    categoryId: 'platform' as const,
    policyVersion: 'synthetic-platform-fixed-cost/1',
    reason: '합성 고정비를 비교기간 플랫폼 운영비로 분류하는 명시 가정입니다.',
    evidence: a.fixedCash!.flows[0]!.evidence[0]!,
  }))
}
it('기준수요의 네 비용 행을 기존 운영 계산 합계와 대사하며 GPU는 미확인으로 남긴다', async () => {
  const m = model(),
    p = await projectDecisionModelCandidateCosts(
      m,
      { recognitionBasis: 'period_cost', fixedCostClassifications: classifications(m) },
      sensitivityHasher,
    )
  expect(p.baseDemand).toMatchObject({ value: '150000', multiplier: '36', total: '5400000' })
  expect(p.alternatives[0]!.rows.map((r) => r.sourceDecisionModel.rowKind)).toEqual([
    'input_tokens',
    'output_tokens',
    'personnel',
    'fixed_cost',
  ])
  expect(p.alternatives[0]!.total).toEqual(p.alternatives[0]!.oracleTotal)
  expect(
    p.alternatives[0]!.total.status === 'calculated' &&
      p.alternatives[0]!.total.value.amount.toString(),
  ).toBe('381000000')
  expect(p.alternatives[2]).toMatchObject({
    status: 'unknown',
    rows: [],
    eligibleForMaterialization: false,
  })
  expect(p.claimEligibility).toEqual({ fullTca: false, avoidedCash: false, realizedSavings: false })
  const row = p.alternatives[0]!.rows[0]!
  const line = {
    ...row,
    organizationId: m.organizationId,
    dataMode: m.dataMode,
    id: uid(620),
    entityId: uid(621),
    revisionNo: 1,
    parentRevisionId: null,
    createdAt: m.createdAt,
    createdBy: m.createdBy,
    payloadHash: 'f'.repeat(64),
    boundaryRevisionId: uid(622),
    economicEventId: uid(623),
    ownerRole: '안건 담당자',
  }
  expect(() => assertCostLineRevision(line)).not.toThrow()
  expect(costLineRevisionSchema.parse(JSON.parse(JSON.stringify(line))).schemaVersion).toBe(4)
  expect(() => assertCostLineRevision({ ...line, origin: 'organization_record' })).toThrow()
  expect(() => assertCostLineRevision({ ...line, cashDate: m.createdAt })).toThrow()
})
it('고정비 분류는 미확인으로 남기고 확인된 부분만 저장하며 외부 근거나 현금 기준을 거부한다', async () => {
  const m = model(),
    p = await projectDecisionModelCandidateCosts(
      m,
      { recognitionBasis: 'period_cost', fixedCostClassifications: [] },
      sensitivityHasher,
    )
  expect(p.alternatives[0]).toMatchObject({
    status: 'incomplete',
    eligibleForMaterialization: true,
    missingFields: ['fixedCostClassification'],
  })
  expect(p.alternatives[0]!.unclassifiedFixedCost!.amount.toString()).toBe('3000000')
  expect(p.alternatives[0]!.rows).toHaveLength(3)
  expect(p.alternatives[0]!.total.status).toBe('unknown')
  expect(p.claimEligibility.fullTca).toBe(false)
  const bad = classifications(m).map((v) => ({
    ...v,
    evidence: { ...v.evidence, revisionId: 'not-in-model' },
  }))
  await expect(
    projectDecisionModelCandidateCosts(
      m,
      { recognitionBasis: 'period_cost', fixedCostClassifications: bad },
      sensitivityHasher,
    ),
  ).rejects.toMatchObject({ code: 'VALIDATION_REQUIRED' })
  await expect(
    projectDecisionModelCandidateCosts(
      m,
      { recognitionBasis: 'nominal_cash' as never, fixedCostClassifications: classifications(m) },
      sensitivityHasher,
    ),
  ).rejects.toMatchObject({ code: 'VALIDATION_REQUIRED' })
})

it('72a3의 원래 저장 자격과 금액을 현재 엔진으로 바꾸지 않고 재현한다', async () => {
  const native = await projectDecisionModelCostsAtArtifact(
    '2bfe763cd658eba67f9ddcd9f7219275b230ec6fd57b9dbc1442b35415f3c2cd',
    model(),
    { recognitionBasis: 'period_cost', fixedCostClassifications: [] },
    sensitivityHasher,
  )
  expect(native.alternatives[0]!.eligibleForMaterialization).toBe(true)
  expect(native.alternatives[0]!.rows.every((row) => row.sourceDecisionModel.version === 1)).toBe(
    true,
  )
  const old = await projectDecisionModelCostsAtArtifact(
    '72a3c78ba9f20c4ee9937c2e42553d0c4715097c24c2a3faec38e3e55d2d8ada',
    model(),
    { recognitionBasis: 'period_cost', fixedCostClassifications: [] },
    sensitivityHasher,
  )
  expect(old.alternatives[0]!.eligibleForMaterialization).toBe(false)
  expect(old.alternatives[0]!.unclassifiedFixedCost!.amount.toString()).toBe('3000000')
  expect(old.alternatives[0]!.rows).toHaveLength(3)
  expect(old.alternatives[0]!.rows[0]!.originalAmount.status).toBe('calculated')
  await expect(
    projectDecisionModelCostsAtArtifact(
      'f'.repeat(64),
      model(),
      { recognitionBasis: 'period_cost', fixedCostClassifications: [] },
      sensitivityHasher,
    ),
  ).rejects.toMatchObject({ code: 'ENGINE_VERSION_UNAVAILABLE' })
})

it('다중 역할 모델3은 각 공수 구성과 임금 근거를 보존하고 이전 엔진에 주입하지 않습니다', async () => {
  const m = model(),
    reader = new MoelPublishedLaborReference({
      bindings: { findSourceRevision: async () => uid(640) },
    })
  const input = await reader.readInput({
    kind: 'labor_statistics',
    revisionId: 'moel-labor-2025-2026-02-26',
    itemId: 'all-occupations-covered-industries-national',
  })
  if (!input) throw new Error('공식 임금 입력 없음')
  const alternative = m.model.segments[0]!.alternatives[0]!
  const role = (
    roleId: string,
    phases: readonly ('review' | 'accepted_adjustment' | 'fallback' | 'operations')[],
  ): DecisionAnalysisLaborBasis => ({
    selection: {
      alternativeRevisionId: alternative.id,
      roleId,
      phases,
      reference: {
        revisionId: input.fixed.revisionId,
        itemId: input.fixed.itemId,
        normalizedHash: input.fixed.normalizedHash,
      },
      population: input.reference.population,
      timeBasis: 'worked',
      reason: '고정 운영 역할의 명시 임금 참조입니다.',
    },
    reference: input.reference,
    sourceRevisionId: uid(640),
    source: {} as DecisionAnalysisLaborBasis['source'],
    pinHash: input.sourcePinHash,
  })
  const roles = [
    role('reviewer', ['review']),
    role('operator', ['accepted_adjustment', 'fallback', 'operations']),
  ]
  const binding = {
    organizationId: m.organizationId,
    dataMode: m.dataMode,
    serviceId: uid(641),
    period: m.policy.period,
    operatingRevisionId: uid(642),
    operatingHash: 'a'.repeat(64),
    phases: roles.flatMap((b) =>
      b.selection.phases!.map((phase) => ({ phase, roleId: b.selection.roleId })),
    ),
    syntheticDependency: true as const,
    sourcePin: { id: uid(643), payloadHash: 'b'.repeat(64) },
  }
  const changed: DecisionAnalysisModel = {
    ...m,
    version: 3,
    modelPolicy: 'decision-analysis-model/3',
    selection: {
      ...m.selection,
      laborSelections: roles.map((b) => b.selection),
      rolePhaseBindings: [binding],
    },
    model: {
      ...m.model,
      segments: [
        {
          ...m.model.segments[0]!,
          alternatives: m.model.segments[0]!.alternatives.map((a) =>
            a.id === alternative.id
              ? { ...a, roleLaborBases: roles, rolePhaseBinding: binding }
              : a,
          ),
        },
      ],
    },
  }
  const result = await projectDecisionModelCandidateCosts(
    changed,
    { recognitionBasis: 'period_cost', fixedCostClassifications: [] },
    sensitivityHasher,
  )
  const projected = result.alternatives[0]!
  expect(projected.roleLaborRows?.map((row) => row.roleId)).toEqual(['reviewer', 'operator'])
  expect(projected.total.status).toBe('unknown')
  expect(projected.missingFields).toContain('employerBurden')
  expect(
    projected.rows.find((row) => row.sourceDecisionModel.rowKind === 'personnel')
      ?.sourceDecisionModel,
  ).toMatchObject({ version: 3, projectionPolicyVersion: 'decision-model-costs/3' })
  await expect(
    projectDecisionModelCostsAtArtifact(
      'f999b2b86fae790ee6816cb1c06d5a212f4b433277effc0c01038d9c4a3d0d99',
      changed,
      { recognitionBasis: 'period_cost', fixedCostClassifications: [] },
      sensitivityHasher,
    ),
  ).rejects.toMatchObject({ code: 'COMPARISON_SCOPE_MISMATCH' })
})
