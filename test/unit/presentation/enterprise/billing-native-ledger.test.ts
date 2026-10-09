import { describe, expect, it, vi } from 'vitest'
import { EnterpriseBillingLedgerApiClient } from '@/infrastructure/api-client/enterprise-billing-ledger-api-client'
import {
  billingLedgerInput,
  billingLedgerMatchesMapping,
  billingLedgerScenario,
} from '@/app/enterprise/server/billing-native-ledger'
import type { BillingMappingView } from '@/infrastructure/api-client/enterprise-billing-scope-api-client'
import type { BillingNativeLedgerView } from '@/infrastructure/api-client/enterprise-billing-ledger-api-client'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { parseTcaScenarioInput } from '@/infrastructure/persistence/tca-scenario-schema'
import type { ScenarioInput7 } from '@/application/tca/documents'
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const scope = { organizationId: id(201), dataMode: 'demo' as const }
const pin = { id: id(601), payloadHash: 'a'.repeat(64) }
const mapping = {
  mappingId: id(600),
  revision: { ...scope, ...pin, entityId: id(600), admissions: [pin] },
  generation: 1,
  sourceMode: 'synthetic',
} as unknown as BillingMappingView
const native = {
  ...scope,
  ledgerId: id(602),
  generation: 2,
  revision: { ...scope, id: id(603), payloadHash: 'b'.repeat(64), boundaryRevisionId: id(604) },
  boundary: { id: id(604), payloadHash: 'e'.repeat(64) },
  materialization: {
    ledgerRevisionId: id(603),
    boundaryRevisionId: id(604),
    binding: { mapping: mapping.revision },
  },
} as BillingNativeLedgerView
describe('청구 native 원장 명령과 고정 mapping 대사', () => {
  it('첫 저장과 정정 CAS에 고정 ID/hash만 제출하며 금액·권리를 만들지 않는다', () => {
    const first = billingLedgerInput(mapping, 'c'.repeat(64), 'cost_only', null)
    expect(first).toEqual({
      dataMode: 'demo',
      mappingRevisionId: pin.id,
      mappingHash: pin.payloadHash,
      admissions: [pin],
      join: 'cost_only',
      expectedFingerprint: 'c'.repeat(64),
      ledgerId: null,
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    expect(billingLedgerInput(mapping, 'd'.repeat(64), 'cost_outcome_value', native)).toMatchObject(
      { ledgerId: native.ledgerId, expectedRevisionId: native.revision.id, expectedGeneration: 2 },
    )
  })
  it('현재 mapping·scope·native 원장 proof가 다르면 결과 연결을 거부한다', () => {
    expect(billingLedgerMatchesMapping(native, mapping)).toBe(true)
    expect(billingLedgerMatchesMapping({ ...native, dataMode: 'customer' }, mapping)).toBe(false)
    expect(
      billingLedgerMatchesMapping(
        { ...native, revision: { ...native.revision, boundaryRevisionId: id(610) } },
        mapping,
      ),
    ).toBe(false)
    expect(
      billingLedgerMatchesMapping(native, {
        ...mapping,
        revision: { ...mapping.revision, payloadHash: 'f'.repeat(64) },
      }),
    ).toBe(false)
  })
  it('strict native POST/GET 경로와 UUID key를 사용하고 customer mode는 요청 전에 막는다', async () => {
    const request = vi.fn().mockResolvedValue(native)
    const client = new EnterpriseBillingLedgerApiClient({ request } as unknown as PlatformApiClient)
    const input = billingLedgerInput(mapping, 'c'.repeat(64), 'cost_only', null)
    await client.materialize(scope, mapping.mappingId, input, id(900))
    await client.read(scope, native.revision.id)
    expect(request.mock.calls[0]).toEqual([
      `/api/organizations/${scope.organizationId}/enterprise/billing-scope-mappings/${mapping.mappingId}/ledger-materializations`,
      { method: 'POST', body: input, idempotencyKey: id(900), signal: undefined },
    ])
    expect(request.mock.calls[1]?.[0]).toBe(
      `/api/organizations/${scope.organizationId}/enterprise/billing-ledger-materializations/${native.revision.id}?dataMode=demo`,
    )
    expect(() => client.read({ ...scope, dataMode: 'customer' }, native.revision.id)).toThrow()
    expect(() => client.materialize(scope, mapping.mappingId, input, 'invalid')).toThrow()
    expect(request).toHaveBeenCalledTimes(2)
  })
})

it('청구 원장을 연결한 새 TC도 strict 입력7의 업무 묶음 식별자를 보존한다', () => {
  const initial: ScenarioInput7 = {
    schemaVersion: 7,
    releaseId: 'synthetic-release',
    pricingCondition: 'reserved_1_year',
    periods: [],
    selection: {},
    baselineSelection: {},
    workloadSetId: 'synthetic-billing',
    workloads: [],
    tca: {
      ...scope,
      boundaryRevisionId: id(610),
      boundaryHash: 'f'.repeat(64),
      ledgerRevisionId: id(611),
      ledgerHash: 'c'.repeat(64),
      policyVersion: 'tca-recognition/1',
      outcomeDefinitionRevisionId: null,
      outcome: { status: 'unknown', reasonCode: 'OUTCOME_NOT_MEASURED' },
    },
  }
  const scenario = billingLedgerScenario(initial, native, undefined, null)
  expect(() => parseTcaScenarioInput(scenario)).not.toThrow()
  expect(scenario.workloadSetId).toBe(initial.workloadSetId)
  expect(scenario.tca.ledgerRevisionId).toBe(native.revision.id)
})
