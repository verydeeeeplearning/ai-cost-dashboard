import { Decimal } from '@/domain/value-objects/decimal'
import { expect, it, vi } from 'vitest'
import { readDecisionModelApiDriverBasis } from '@/application/enterprise/read-decision-model-api-drivers'
import { projectDecisionModelCandidateCosts } from '@/application/enterprise/project-decision-model-candidate-costs'
import {
  sensitivityModel,
  sensitivityPolicy,
  sensitivityHasher,
  sensitivityPeriod,
} from '../../../support/decision-sensitivity'
import { fixture as ledgerFixture, id } from '../../domain/tca/ledger-fixture'
import { priceRevisionInput } from '../../../support/price-revision'
import type { DecisionAnalysisModel } from '@/domain/enterprise/decision-analysis-model'
import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { DecisionAnalysisPublicInputs } from '@/application/enterprise/ports/decision-analysis-public-inputs'
import type { DecisionCaseRevision } from '@/domain/enterprise/decision-case'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
async function sourceFixture() {
  const demand = sensitivityModel(),
    policy = sensitivityPolicy(),
    ids = [id(700), id(701)]
  const prices = ids.map((_id, index) => ({
    id: `synthetic-catalog:model-${index}:input`,
    price: priceRevisionInput({
      id: `synthetic-price-${index}`,
      currency: 'KRW',
      unitQuantity: '1000000',
      rate: index === 0 ? '70' : '20',
    }),
  }))
  const fixed: DecisionAnalysisModel = {
    ...demand,
    format: 'ai-cost-dashboard/decision-analysis-model',
    version: 1,
    id: id(702),
    createdAt: '2026-10-07T00:00:00Z',
    createdBy: id(2),
    modelPolicy: 'decision-analysis-model/1',
    evaluationFingerprint: 'a'.repeat(64),
    sourceManifestHash: 'b'.repeat(64),
    payloadHash: 'c'.repeat(64),
    sourcePins: prices.map(({ id, price }) => ({
      kind: 'public_price',
      id,
      hash: price.contentHash,
    })),
    publicSnapshotHash: 'd'.repeat(64),
    publicSources: [],
    publicConversion: {
      quotedCurrency: 'KRW',
      reportCurrency: 'KRW',
      fixedRate: '1',
      appliedTo: 'token_prices_only',
      applicationCount: 0,
      roundingPolicy: 'decimal12_half_even',
      prices: prices.map(({ id, price }) => ({
        id,
        originalRate: price.rate,
        unitQuantity: price.unitQuantity,
        currency: price.currency,
        convertedPerMillion: price.rate,
      })),
    },
    selection: {
      scope: { organizationId: demand.organizationId, dataMode: demand.dataMode },
      caseId: id(703),
      caseRevisionId: id(704),
      evaluationRunId: id(705),
      temporalPolicy: 'snapshot_reference',
      fxRevisionId: null,
      demandDomain: { min: '0', max: '220000' },
      demandMultiplier: demand.demandMultiplier,
      alternatives: ids.map((id, index) => ({
        alternativeRevisionId: id,
        operatingRevisionId: id,
        inputPriceRevisionId: prices[index]!.id,
        outputPriceRevisionId: null,
      })),
    },
    model: {
      ...demand,
      segments: demand.segments.map((segment) => ({
        ...segment,
        alternatives: segment.alternatives.map((alternative, index) => ({
          ...alternative,
          id: ids[index]!,
          operating: { ...alternative.operating!, id: ids[index]! },
        })),
      })),
    },
    policy: { ...policy, baselineAlternativeId: ids[0]!, alternativeIds: ids },
  }
  const projection = await projectDecisionModelCandidateCosts(
    fixed,
    { recognitionBasis: 'period_cost', fixedCostClassifications: [] },
    sensitivityHasher,
  )
  const original = ledgerFixture(),
    boundary = {
      ...original.boundary,
      organizationId: fixed.organizationId,
      dataMode: fixed.dataMode,
      period: sensitivityPeriod,
    }
  const lines = projection.alternatives[0]!.rows.filter(
    (row) => row.categoryId === 'model_api',
  ).map((row, index) => ({
    ...original.ledger.lines[0]!,
    ...row,
    organizationId: fixed.organizationId,
    dataMode: fixed.dataMode,
    id: id(710 + index),
    entityId: id(720 + index),
    boundaryRevisionId: boundary.id,
  }))
  const ledger = {
    ...original.ledger,
    organizationId: fixed.organizationId,
    dataMode: fixed.dataMode,
    lines,
  }
  const source = {
    revisionId: 'synthetic-catalog',
    sourceRevisionId: id(730),
    publisher: '합성 단위 시험',
    sourceLocation: 'document:synthetic-api-quote',
    attribution: '합성 시험',
    licenseEvidenceLocation: 'document:synthetic-policy',
    licenseLocation: 'document:synthetic-policy',
    licenseName: '합성 내부 가정',
    observedAt: '2026-10-01T00:00:00Z',
    retrievedAt: '2026-10-01T00:00:00Z',
    effectivePeriod: null,
    excludedCostComponents: [],
    restrictions: ['SYNTHETIC_ONLY'],
  }
  const read = vi.fn<DecisionAnalysisPublicInputs['read']>(async () => ({
      prices,
      fx: null,
      snapshotHash: fixed.publicSnapshotHash,
      sources: [source],
    })),
    access = vi.fn(async () => {})
  const tx = {
    analysisModels: { getByManifestHash: vi.fn(async () => fixed) },
    decisionModelCostAccess: { requireAccess: access },
  } as unknown as EnterpriseReadPorts
  const context = { actor: {}, requestId: 'test', now: new Date(fixed.createdAt) } as RequestContext
  return {
    input: { context, boundary, ledger, tx, hasher: sensitivityHasher, publicReferences: { read } },
    read,
    access,
    fixed,
    prices,
  }
}
it('정상 projection의 명시 고정 model/price와 retry/demand를 같은 읽기 권리로 소비한다', async () => {
  const f = await sourceFixture(),
    result = await readDecisionModelApiDriverBasis(f.input)
  expect(result).toMatchObject({
    requests: '5400000',
    retryRequests: '0',
    inputPerMillion: '70',
    cacheBasis: 'not_in_fixed_model',
    unit: 'request',
    populationId: 'support-requests',
  })
  expect(f.access).toHaveBeenCalledWith(
    f.input.context,
    f.input.boundary,
    expect.any(Array),
    'read',
  )
  expect(f.read).toHaveBeenCalledWith(
    f.input.context,
    expect.objectContaining({
      priceIds: f.prices.map(({ id }) => id),
      purpose: 'read',
      temporalPolicy: 'snapshot_reference',
    }),
    f.input.tx,
  )
})
it('현재 모델 권리 회수와 다른 공개 hash는 고정 숫자를 반환하지 않는다', async () => {
  const f = await sourceFixture()
  f.access.mockRejectedValueOnce(new PlatformError('EVIDENCE_ACCESS_REVOKED'))
  await expect(readDecisionModelApiDriverBasis(f.input)).rejects.toMatchObject({
    code: 'EVIDENCE_ACCESS_REVOKED',
  })
  expect(f.read).not.toHaveBeenCalled()
  f.read.mockResolvedValueOnce({
    prices: f.prices,
    fx: null,
    snapshotHash: 'e'.repeat(64),
    sources: [],
  })
  await expect(readDecisionModelApiDriverBasis(f.input)).rejects.toMatchObject({
    code: 'INTEGRITY_VIOLATION',
  })
})
it('일부 native API 행·공유 배부·공개 reader가 없으면 차이를 임의 계산하지 않는다', async () => {
  const f = await sourceFixture()
  expect(
    await readDecisionModelApiDriverBasis({
      context: f.input.context,
      boundary: f.input.boundary,
      ledger: f.input.ledger,
      tx: f.input.tx,
      hasher: f.input.hasher,
    }),
  ).toBeNull()
  expect(
    await readDecisionModelApiDriverBasis({ ...f.input, ledger: { ...f.input.ledger, lines: [] } }),
  ).toBeNull()
  expect(
    await readDecisionModelApiDriverBasis({
      ...f.input,
      ledger: {
        ...f.input.ledger,
        lines: f.input.ledger.lines.map((line) => ({
          ...line,
          scope: { kind: 'shared_pool', resourceId: id(800), resourceRevisionId: id(801) },
        })),
      },
    }),
  ).toBeNull()
})

it('기준 대안 native 행이 없어도 exact 고정 모델과 같은 서비스·정의·수요를 읽으며 다른 범위는 닫습니다', async () => {
  const f = await sourceFixture()
  const total = f.fixed.model.template.demand.value
  const fixed = {
    ...f.fixed,
    policy: {
      ...f.fixed.policy,
      parameters: f.fixed.policy.parameters.map((p) =>
        p.id === 'demand'
          ? {
              ...p,
              values: {
                ...p.values,
                base: Decimal.parse(total)
                  .dividedBy(Decimal.parse(f.fixed.model.demandMultiplier))
                  .toString(),
              },
            }
          : p,
      ),
    },
  }
  const serviceId = id(900),
    definitionId = id(901)
  const c: DecisionCaseRevision = {
    ...f.input.boundary,
    name: '합성 고정 기준',
    purpose: '조건부 분해 검증',
    decisionType: 'operating_model',
    ownerRole: 'reviewer',
    state: 'reviewing',
    alternativeRevisionIds: fixed.policy.alternativeIds,
    currency: 'KRW',
    costBasis: 'period_cost',
    requirementRevisionId: null,
    costBoundaryRevisionId: f.input.boundary.id,
    deadline: null,
    reviewPolicyRevisionId: null,
    constraints: [],
    id: fixed.selection.caseRevisionId,
    entityId: fixed.selection.caseId,
    baselineAlternativeRevisionId: fixed.policy.baselineAlternativeId,
    period: sensitivityPeriod,
    outcomeDefinitionRevisionId: definitionId,
    targets: [
      {
        type: 'service',
        organizationId: fixed.organizationId,
        dataMode: fixed.dataMode,
        serviceId,
        serviceRevisionId: id(902),
      },
    ],
  }
  const op = {
    kind: 'operating_model',
    serviceId,
    serviceRevisionId: id(902),
    model: { period: sensitivityPeriod },
    assisted: { demand: fixed.model.template.demand },
  }
  const definition = {
    serviceId,
    period: sensitivityPeriod,
    unit: fixed.model.template.demand.unit,
    populationId: fixed.model.template.demand.populationId,
  }
  const getDefinition = vi.fn(async () => definition)
  const requireFixedAccess = vi.fn(async () => fixed)
  const tx = {
    ...f.input.tx,
    analysisModels: { getByEvaluation: vi.fn(async () => fixed) },
    operations: { getRevision: vi.fn(async () => op) },
    measurements: { getOutcomeDefinition: getDefinition },
  } as unknown as EnterpriseReadPorts
  const input = {
    ...f.input,
    ledger: { ...f.input.ledger, lines: [] },
    tx,
    modelReferences: { requireFixedAccess },
    reference: {
      evaluationRunId: fixed.selection.evaluationRunId,
      evaluationFingerprint: fixed.evaluationFingerprint,
      caseRevision: c,
    },
  }
  expect(await readDecisionModelApiDriverBasis(input)).toMatchObject({
    requests: total,
    cacheBasis: 'not_in_fixed_model',
  })
  expect(requireFixedAccess).toHaveBeenCalledWith(f.input.context, fixed, tx, 'read')
  getDefinition.mockResolvedValueOnce({ ...definition, serviceId: id(903) })
  expect(await readDecisionModelApiDriverBasis(input)).toBeNull()
  getDefinition.mockResolvedValueOnce({ ...definition, unit: 'item' })
  expect(await readDecisionModelApiDriverBasis(input)).toBeNull()
  getDefinition.mockResolvedValueOnce({
    ...definition,
    period: { ...sensitivityPeriod, end: '2030-01-01T00:00:00Z' },
  })
  expect(await readDecisionModelApiDriverBasis(input)).toBeNull()
  requireFixedAccess.mockRejectedValueOnce(new PlatformError('EVIDENCE_ACCESS_REVOKED'))
  await expect(readDecisionModelApiDriverBasis(input)).rejects.toMatchObject({
    code: 'EVIDENCE_ACCESS_REVOKED',
  })
  await expect(
    readDecisionModelApiDriverBasis({
      ...input,
      reference: { ...input.reference, evaluationFingerprint: 'f'.repeat(64) },
    }),
  ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
})
