import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import {
  TCA_CATEGORIES,
  assertCostBoundaryRevision,
  type CostBoundaryRevision,
} from '@/domain/tca/cost-boundary-revision'
import { assertCostLineRevision, type CostLineRevision } from '@/domain/tca/cost-line'
import { evaluateCostLedger, type CostLedgerRevision } from '@/domain/tca/cost-ledger'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { enterpriseRevisionHash } from './revision-hash'
import { electricityProofTags } from './public-electricity-proof'
import type { FixedElectricityEvidence } from './dtos/public-electricity-profile'
import type { readPublicElectricityFixedInputs } from './public-electricity-fixed-inputs'

export async function projectPublicElectricityCost(
  c: RequestContext,
  scope: EnterpriseScope,
  fixed: Awaited<ReturnType<typeof readPublicElectricityFixedInputs>>,
  evidence: { profile: FixedElectricityEvidence; tariff: FixedElectricityEvidence },
  deps: { ids: IdGenerator; hasher: Hasher; userId: string },
) {
  const fixedScope = { organizationId: scope.organizationId, dataMode: scope.dataMode }
  if (!fixed.frame.materializable)
    throw new PlatformError('VALIDATION_REQUIRED', 'SUPPLIER_POWER_ADDITION_NOT_PERMITTED')
  const metadata = () => ({
    ...fixedScope,
    id: deps.ids.next(),
    entityId: deps.ids.next(),
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdBy: deps.userId,
    createdAt: c.now.toISOString(),
  })
  const sourceLineKey = `historical-electricity:${fixed.profile.alternativeRevisionId}`
  const rawBoundary: CostBoundaryRevision = {
    ...metadata(),
    target: {
      type: 'service',
      serviceId: fixed.profile.serviceId,
      serviceRevisionId: fixed.profile.serviceRevisionId,
    },
    period: fixed.profile.period,
    reportingCurrency: 'KRW',
    recognitionBasis: 'period_cost',
    taxonomyVersion: 'tca-taxonomy/1',
    taxPolicy: 'reported',
    fxPolicyRevisionId: null,
    allocationPolicyRevisionId: null,
    categoryScope: TCA_CATEGORIES.map((categoryId) => ({
      categoryId,
      status: categoryId === 'facility_energy' ? ('included' as const) : ('unknown' as const),
      reason:
        categoryId === 'facility_energy'
          ? null
          : '고정 시설·전력 부분만 확인했습니다. 다른 원가 범위와 금액은 미확인입니다.',
      ownerRole: '안건 담당자',
    })),
    expectedInputs: [{ key: sourceLineKey, categoryId: 'facility_energy', required: true }],
  }
  const boundary = {
    ...rawBoundary,
    payloadHash: await enterpriseRevisionHash(rawBoundary, deps.hasher),
  }
  assertCostBoundaryRevision(boundary)
  const eventHash = await deps.hasher.sha256Hex(
    canonicalJson({
      policy: 'synthetic-electricity-event/1',
      ...fixedScope,
      serviceId: fixed.profile.serviceId,
      period: fixed.profile.period,
      profileEvidenceId: evidence.profile.ref.revisionId,
    }),
  )
  const economicEventId = `${eventHash.slice(0, 8)}-${eventHash.slice(8, 12)}-8${eventHash.slice(13, 16)}-a${eventHash.slice(17, 20)}-${eventHash.slice(20, 32)}`
  const rawLine: CostLineRevision = {
    ...metadata(),
    boundaryRevisionId: boundary.id,
    economicEventId,
    sourceLineKey,
    categoryId: 'facility_energy',
    legacyComponent: 'facility',
    tags: electricityProofTags(evidence.profile, evidence.tariff),
    origin: 'manual_assumption',
    provenance: { sourceKind: 'official_price', syntheticDependency: true },
    evidenceLevel: 'mixed',
    chargeType: 'charge',
    originalAmount: fixed.frame.serviceCost,
    fx: null,
    quantity: null,
    rate: null,
    rateUnitQuantity: null,
    servicePeriod: fixed.profile.period,
    cashDate: null,
    recognitionPolicy: 'as_reported',
    recurrence: 'metered',
    inclusion: 'separate',
    includedInLineId: null,
    scope: { kind: 'unallocated' },
    ownerRole: '안건 담당자',
    taxRecoverable: null,
    evidence: [evidence.profile.ref, evidence.tariff.ref],
    assumptions: [
      fixed.profile.adoption.reason,
      `${fixed.frame.reference.sourceDate} 과거 공개 요금의 명시 참고이며 현재 요금·계약·실제 지급이 아닙니다.`,
      '합성 기업의 고정 계량·요금 선택 가정이며 지역 적용·기후·연료 조정·세금·반올림은 미확인입니다.',
      '서비스 배부 기본요금과 에너지 비용만 합산합니다. 원래 청구 기본요금을 다시 더하지 않습니다.',
    ],
  }
  const line = { ...rawLine, payloadHash: await enterpriseRevisionHash(rawLine, deps.hasher) }
  assertCostLineRevision(line)
  const rawLedger: CostLedgerRevision = {
    ...metadata(),
    boundaryRevisionId: boundary.id,
    lines: [line],
  }
  const ledger = { ...rawLedger, payloadHash: await enterpriseRevisionHash(rawLedger, deps.hasher) }
  return { boundary, line, ledger, cost: evaluateCostLedger(boundary, ledger) }
}
