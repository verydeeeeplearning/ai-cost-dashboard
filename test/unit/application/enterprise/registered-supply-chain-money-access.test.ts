import { createHash } from 'node:crypto'
import { expect, it, vi } from 'vitest'
import {
  projectRegisteredScenarioCash,
  projectRegisteredScenarioCosts,
  requireRegisteredScenarioMoneyReportAccess,
} from '@/application/enterprise/registered-supply-chain-scenario-money'
import { enterpriseRevisionHash } from '@/application/enterprise/revision-hash'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseDataReference } from '@/application/enterprise/access'
import type { CommercialContractRevision } from '@/domain/enterprise/commercial-contract'
import type { ResourcePoolRevision } from '@/domain/enterprise/resource-pool'
import type { ResourceAllocationRevision } from '@/domain/enterprise/resource-allocation-revision'
import type { EnterpriseSourceRightsRevision } from '@/domain/enterprise/source-rights'
import type { PublicEconomicReferenceMetadata } from '@/domain/enterprise/public-economic-reference'
import type { SupplyChainScenarioCapacity } from '@/domain/enterprise/supply-chain-capacity'
import type { RegisteredScenarioCosts } from '@/application/enterprise/registered-supply-chain-scenarios'
import { timelineFixture } from '../../../support/contract-transition-fixture'
import {
  caseRevision,
  makeAlternative,
  metadata,
  uid,
} from '../../domain/enterprise/decision-fixtures'

const hasher = {
  sha256Hex: async (value: string) => createHash('sha256').update(value).digest('hex'),
}
const scope = { organizationId: caseRevision.organizationId, dataMode: caseRevision.dataMode }
const context: RequestContext = {
  actor: {
    kind: 'user',
    userId: uid(101),
    verifiedEmail: null,
    memberships: [{ organizationId: scope.organizationId, roles: ['viewer'] }],
    platformRoles: [],
  },
  requestId: 'supply-chain-money-access',
  now: new Date('2026-10-13T00:00:00Z'),
}
async function contract() {
  const original = timelineFixture().keep[0]!.contract
  const value: CommercialContractRevision = {
    ...original,
    ...scope,
    effectivePeriod: caseRevision.period,
    paymentEvents: original.paymentEvents.map((event) => ({
      ...event,
      ...scope,
      at: caseRevision.period.start,
    })),
  }
  return { ...value, payloadHash: await enterpriseRevisionHash(value, hasher) }
}
const comparison = (value: CommercialContractRevision) => ({
  asOf: caseRevision.period.start,
  keepAlternativeRevisionId: uid(6),
  changeAlternativeRevisionId: uid(8),
  keep: [{ revisionId: value.id, payloadHash: value.payloadHash, recognition: null }],
  change: [{ revisionId: value.id, payloadHash: value.payloadHash, recognition: null }],
  capital: null,
  allocations: null,
  paymentSubsets: [],
})

type PublicMoneyKind = 'gpu_price' | 'exchange_rate' | 'korean_electricity' | 'labor_statistics'
function publicCostFixture(
  internalReport: 'allowed' | 'denied',
  kind: PublicMoneyKind = 'gpu_price',
) {
  const ref = {
    kind,
    revisionId: `${kind}-fixed/1`,
    itemId: 'fixed-row',
    expectedNormalizedHash: 'b'.repeat(64),
  }
  const sourceRevisionId = uid(921)
  const sourceKind =
    kind === 'labor_statistics' || kind === 'exchange_rate'
      ? ('public_statistics' as const)
      : ('official_price' as const)
  const value: PublicEconomicReferenceMetadata = {
    kind: ref.kind,
    revisionId: ref.revisionId,
    itemId: ref.itemId,
    sourceRevisionId,
    sourceKind,
    publisher: '고정 공개 시험 출처',
    sourceLocation: `document:${kind}-fixed/1`,
    timestamps: { retrievedAt: context.now.toISOString(), publishedAt: null, observedAt: null },
    effectivePeriod: null,
    sourcePeriod: null,
    normalizedHash: ref.expectedNormalizedHash,
    rawBytesHash: 'c'.repeat(64),
    parserVersion: 'public-fixed/1',
    unit: kind,
    currency: 'USD',
    syntheticDependency: false,
    conditions: {},
    coverage: 'partial',
    missingScope: ['availability_unconfirmed'],
  }
  const rights: EnterpriseSourceRightsRevision = {
    ...metadata(922, 923),
    sourceRevisionId,
    sourceKind,
    checkedAt: context.now.toISOString(),
    evidenceLocation: 'document:public-price-terms',
    validFrom: null,
    validUntil: null,
    attribution: null,
    restrictions: [],
    permissions: {
      read: 'allowed',
      store: 'allowed',
      process: 'denied',
      internal_report: internalReport,
      external_report: 'denied',
      redistribute: 'denied',
    },
  }
  const readInput = vi.fn(async () => null)
  const requireCurrentRights = vi.fn(async () => rights)
  const ports = {
    publicEconomicInputs: { readFixed: vi.fn(async () => value), readInput },
    evidence: {
      getSourceControl: vi.fn(async () => ({
        state: 'available',
        currentRightsRevisionId: rights.id,
      })),
      getRightsRevision: vi.fn(async () => rights),
      requireCurrentRights,
    },
  } as unknown as EnterpriseReadPorts
  const costs: RegisteredScenarioCosts = {
    asOf: '2026-10-13',
    fxRefs: kind === 'exchange_rate' ? [ref] : [],
    gpu:
      kind === 'gpu_price' ? { priceRef: ref, gpusPerInstance: 4, inclusion: 'additional' } : null,
    electricity:
      kind === 'korean_electricity'
        ? {
            tariffRefs: [ref],
            kwh: null,
            boundary: 'it',
            pue: null,
            powerInSupplierPrice: 'excluded',
            costScope: 'full_invoice',
            holidays: [],
          }
        : null,
    labor:
      kind === 'labor_statistics'
        ? [
            {
              reference: ref,
              roleId: 'registered-role',
              minutes: null,
              timeBasis: 'paid',
              inclusion: 'additional',
              selectionReason: '권리 경계 시험의 고정 직종',
            },
          ]
        : [],
    fixedFees: [],
    capital: null,
  }
  return {
    ports,
    costs,
    rights,
    readInput,
    requireCurrentRights,
    sourceRevisionId: value.sourceRevisionId,
  }
}

it('일반 공개 원가 읽기는 허용해도 현재 internal_report가 거부되면 전체 보고를 차단합니다', async () => {
  const f = publicCostFixture('denied')
  await expect(
    requireRegisteredScenarioMoneyReportAccess(
      context,
      caseRevision,
      f.ports,
      { costs: f.costs, cashComparison: null },
      hasher,
    ),
  ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
  expect(f.readInput).not.toHaveBeenCalled()
  const scenario = {
    sourceRef: {
      ...scope,
      scope: 'organization',
      dataType: 'synthetic_fixture',
      revisionId: uid(930),
      applicabilityRevisionId: uid(931),
    },
    evaluation: {
      inputManifest: {
        basis: {
          ...scope,
          period: caseRevision.period,
          serviceKey: uid(1),
          populationId: 'roots',
          cohortId: 'cohort',
          configurationKey: 'recipe',
          definitionKey: 'joint',
          unit: 'request',
        },
      },
      alternatives: [],
    },
  } as unknown as SupplyChainScenarioCapacity
  await expect(
    projectRegisteredScenarioCosts(
      context,
      caseRevision,
      f.ports,
      scenario,
      f.costs,
      'read',
      hasher,
    ),
  ).resolves.toBeDefined()
  expect(f.requireCurrentRights).toHaveBeenCalledWith(
    { scope: 'public' },
    f.sourceRevisionId,
    ['read'],
    context.now.toISOString(),
  )
})

it('viewer 보고는 read와 internal_report만 확인하고 지급·원가를 재계산하거나 process를 요구하지 않습니다', async () => {
  const f = publicCostFixture('allowed')
  const before = JSON.stringify(f.costs)
  await expect(
    requireRegisteredScenarioMoneyReportAccess(
      context,
      caseRevision,
      f.ports,
      { costs: f.costs, cashComparison: null },
      hasher,
    ),
  ).resolves.toBeUndefined()
  expect(f.requireCurrentRights).toHaveBeenCalledWith(
    { scope: 'public' },
    f.sourceRevisionId,
    ['read', 'internal_report'],
    context.now.toISOString(),
  )
  expect(f.readInput).not.toHaveBeenCalled()
  expect(JSON.stringify(f.costs)).toBe(before)
})

it.each<PublicMoneyKind>(['exchange_rate', 'korean_electricity', 'labor_statistics'])(
  '공개 국내 원가 %s의 read는 허용돼도 internal_report만 회수되면 실제 source 계보에서 보고를 막습니다',
  async (kind) => {
    const f = publicCostFixture('denied', kind)
    const before = JSON.stringify(f.costs)
    await expect(
      requireRegisteredScenarioMoneyReportAccess(
        context,
        caseRevision,
        f.ports,
        { costs: f.costs, cashComparison: null },
        hasher,
      ),
    ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
    expect(f.ports.evidence.getSourceControl).toHaveBeenCalledWith(
      { scope: 'public' },
      f.sourceRevisionId,
    )
    expect(f.ports.evidence.getRightsRevision).toHaveBeenCalledWith(
      { scope: 'public' },
      f.rights.id,
    )
    expect(f.readInput).not.toHaveBeenCalled()
    expect(JSON.stringify(f.costs)).toBe(before)
  },
)

it('계약의 근거가 허용돼도 지급 사건만의 현재 근거가 철회되면 현금을 읽지 못합니다', async () => {
  const original = await contract()
  const eventRef = {
    ...scope,
    scope: 'organization' as const,
    dataType: 'commercial_contract' as const,
    revisionId: uid(901),
    applicabilityRevisionId: uid(902),
  }
  const value = {
    ...original,
    paymentEvents: original.paymentEvents.map((event) => ({ ...event, evidence: [eventRef] })),
  }
  const fixed = { ...value, payloadHash: await enterpriseRevisionHash(value, hasher) }
  const readFixedEvidenceBinding = vi.fn(async () => {
    throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
  })
  const ports = {
    currentAccess: { requireReadAccess: vi.fn(async () => {}) },
    commercialContracts: { getRevision: vi.fn(async () => fixed) },
    evidence: { readFixedEvidenceBinding },
  } as unknown as EnterpriseReadPorts
  await expect(
    projectRegisteredScenarioCash(context, caseRevision, ports, comparison(fixed), 'read', hasher),
  ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
  expect(readFixedEvidenceBinding).toHaveBeenCalled()
})

it('계약 조회가 허용돼도 독립 자원 배부의 청구 원천 읽기 권한이 철회되면 현금 비교를 차단합니다', async () => {
  const fixed = await contract()
  const sourceLine = makeAlternative(6).components[0]!.costLines[0]!
  const poolValue: ResourcePoolRevision = {
    ...metadata(910, 911),
    ...scope,
    name: '독립 합성 청구 자원',
    lifecycle: 'available',
    kind: 'gpu',
    period: caseRevision.period,
    unit: 'request',
    populationId: 'registered-pool',
    capacity: null,
    currency: 'KRW',
    costLines: [
      {
        ...sourceLine,
        provenance: { sourceKind: 'organization_invoice', syntheticDependency: true },
      },
    ],
  }
  const pool = { ...poolValue, payloadHash: await enterpriseRevisionHash(poolValue, hasher) }
  const allocationValue: ResourceAllocationRevision = {
    ...metadata(912, 913),
    ...scope,
    poolRevisionId: pool.id,
    sourceCostLineId: sourceLine.id,
    policy: { kind: 'fixed_ratio', minorUnit: '1' },
    recipients: [{ serviceRevisionId: uid(2), weight: '1' }],
  }
  const allocation = {
    ...allocationValue,
    payloadHash: await enterpriseRevisionHash(allocationValue, hasher),
  }
  const requireReadAccess = vi.fn(
    async (request: { references?: readonly EnterpriseDataReference[] }) => {
      if (
        request.references?.some((ref) => ref.kind === 'organization' && ref.dataKind === 'billing')
      )
        throw new PlatformError('FORBIDDEN')
    },
  )
  const ports = {
    currentAccess: { requireReadAccess },
    commercialContracts: { getRevision: vi.fn(async () => fixed) },
    allocations: { getAllocationRevision: vi.fn(async () => allocation) },
    resources: { getRevision: vi.fn(async () => pool) },
  } as unknown as EnterpriseReadPorts
  const declared = {
    ...comparison(fixed),
    allocations: {
      keep: null,
      change: { revisionId: allocation.id, payloadHash: allocation.payloadHash },
    },
  }
  await expect(
    projectRegisteredScenarioCash(context, caseRevision, ports, declared, 'read', hasher),
  ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  expect(requireReadAccess).toHaveBeenCalledWith(
    expect.objectContaining({
      action: 'enterprise.read',
      references: expect.arrayContaining([
        { kind: 'organization', organizationId: scope.organizationId, dataKind: 'billing' },
      ]),
    }),
  )
  requireReadAccess.mockResolvedValue()
  await expect(
    projectRegisteredScenarioCash(context, caseRevision, ports, declared, 'read', hasher),
  ).resolves.toBeDefined()
})
