import { describe, expect, it, vi } from 'vitest'
import {
  projectRegisteredScenarioCosts,
  projectRegisteredScenarioCash,
} from '@/application/enterprise/registered-supply-chain-scenario-money'
import type { RegisteredScenarioCosts } from '@/application/enterprise/registered-supply-chain-scenarios'
import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import type { SupplyChainScenarioCapacity } from '@/domain/enterprise/supply-chain-capacity'
import { caseRevision, uid } from '../../domain/enterprise/decision-fixtures'
import { createHash } from 'node:crypto'

const hasher = {
  sha256Hex: async (value: string) => createHash('sha256').update(value).digest('hex'),
}
const context = {
  actor: { kind: 'system' },
  now: new Date('2026-10-13T00:00:00Z'),
} as unknown as RequestContext
const scenario = {
  scenarioId: uid(500),
  alternativeRevisionId: uid(8),
  sourceHash: 'a'.repeat(64),
  sourceRef: {
    scope: 'organization',
    organizationId: caseRevision.organizationId,
    dataMode: 'demo',
    dataType: 'synthetic_fixture',
    revisionId: uid(500),
    applicabilityRevisionId: uid(501),
  },
  evaluation: {
    inputManifest: {
      basis: {
        ...caseRevision,
        serviceKey: 'support',
        populationId: 'roots',
        cohortId: 'october',
        configurationKey: 'recipe-a',
        definitionKey: 'joint',
        unit: 'item',
      },
    },
    alternatives: [
      { sizing: { status: 'calculated', provisionedPhysicalChips: '4', billableHours: '3' } },
    ],
  },
} as unknown as SupplyChainScenarioCapacity
const input = (): RegisteredScenarioCosts => ({
  asOf: '2026-10-13',
  fxRefs: [],
  gpu: null,
  electricity: null,
  labor: [],
  fixedFees: [{ id: 'fixed-adjustment', amount: '500', currency: 'KRW', inclusion: 'additional' }],
  capital: null,
})
const tx = {} as EnterpriseReadPorts
describe('등록 선언안의 원가·현금 선택 소비', () => {
  it('고정 500원은 30→60kWh에도 그대로이며 전체 국내 요금 미확인은 제공부분만 남깁니다', async () => {
    for (const kwh of ['30', '60']) {
      const value = await projectRegisteredScenarioCosts(
        context,
        caseRevision,
        tx,
        scenario,
        {
          ...input(),
          electricity: {
            tariffRefs: [],
            kwh,
            boundary: 'it',
            pue: '1.5',
            powerInSupplierPrice: 'excluded',
            costScope: 'full_invoice',
            holidays: [],
          },
        },
        'process',
        hasher,
      )
      expect(value).toMatchObject({
        knownSubtotal: '500',
        totalCost: null,
        valueStatus: 'partial',
        unitCost: null,
        costScope: 'provided_records_and_declared_components',
      })
    }
  })
  it('공개 GPU 권리 source 연결이 없으면 해당 비용만 unknown이며 이미 알려진 500원을 버리지 않습니다', async () => {
    const ref = {
      kind: 'gpu_price' as const,
      revisionId: 'public-fixed/1',
      itemId: 'h100',
      expectedNormalizedHash: 'b'.repeat(64),
    }
    const readInput = vi.fn()
    const ports = {
      publicEconomicInputs: {
        readFixed: vi.fn(async () => ({
          ...ref,
          normalizedHash: ref.expectedNormalizedHash,
          sourceRevisionId: null,
        })),
        readInput,
      },
    } as unknown as EnterpriseReadPorts
    const value = await projectRegisteredScenarioCosts(
      context,
      caseRevision,
      ports,
      scenario,
      { ...input(), gpu: { priceRef: ref, gpusPerInstance: 4, inclusion: 'additional' } },
      'process',
      hasher,
    )
    expect(value).toMatchObject({ knownSubtotal: '500', totalCost: null, valueStatus: 'partial' })
    expect(readInput).not.toHaveBeenCalled()
  })
  it('고정 fee만 있어도 회사 합격 단가·전체 TCA·실제 비용 절감으로 주장하지 않습니다', async () => {
    const value = await projectRegisteredScenarioCosts(
      context,
      caseRevision,
      tx,
      scenario,
      input(),
      'process',
      hasher,
    )
    expect(value).toMatchObject({
      knownSubtotal: '500',
      totalCost: '500',
      jointAccepted: null,
      unitCost: null,
      denominatorReason: 'OUTCOME_SCOPE_UNCONFIRMED',
      evidenceKind: 'synthetic',
    })
    expect(Object.keys(value.context).sort()).toEqual(
      [
        'organizationId',
        'dataMode',
        'period',
        'serviceKey',
        'populationId',
        'cohortId',
        'configurationKey',
        'definitionKey',
        'unit',
      ].sort(),
    )
  })
  it('합성 선언만 있고 제공 원가가 비어 있으면 관측 원가나 확인된 0으로 표시하지 않습니다', async () => {
    const value = await projectRegisteredScenarioCosts(
      context,
      caseRevision,
      tx,
      scenario,
      { ...input(), fixedFees: [] },
      'process',
      hasher,
    )
    expect(value).toMatchObject({
      knownSubtotal: null,
      totalCost: null,
      valueStatus: 'unknown',
      evidenceKind: 'synthetic',
      syntheticDependency: true,
    })
  })
  it('명시 계약 refs가 비어 있으면 추가 현금 0으로 추정하지 않습니다', async () => {
    const ports = {
      currentAccess: { requireReadAccess: vi.fn() },
      commercialContracts: { getRevision: vi.fn() },
    } as unknown as EnterpriseReadPorts
    const value = await projectRegisteredScenarioCash(
      context,
      caseRevision,
      ports,
      {
        asOf: context.now.toISOString(),
        keepAlternativeRevisionId: uid(6),
        changeAlternativeRevisionId: uid(8),
        keep: [],
        change: [],
        capital: null,
        allocations: null,
        paymentSubsets: [],
      },
      'process',
      hasher,
    )
    expect(value.futureCash.change).toMatchObject({
      status: 'unknown',
      reasonCode: 'REGISTERED_CASH_INPUT_UNAVAILABLE',
    })
    expect(ports.commercialContracts.getRevision).not.toHaveBeenCalled()
  })
})
