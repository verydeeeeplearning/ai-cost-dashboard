import { describe, expect, it } from 'vitest'
import { resolveBillingEconomicEvent } from '@/application/tca/fixed-economic-events'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { fixture } from '../../domain/tca/ledger-fixture'

const hasher = new Sha256Hasher()
function input() {
  const { boundary, ledger } = fixture()
  const line = ledger.lines[0]!
  return {
    scope: { organizationId: line.organizationId, dataMode: line.dataMode },
    serviceId: '00000000-0000-4000-8000-000000000901',
    provider: 'synthetic-provider',
    externalAccountId: 'synthetic-account',
    period: boundary.period,
    component: 'charge' as const,
    mappedEconomicEventId: line.economicEventId,
    planLines: [line],
  }
}
describe('고정 원천의 동일 경제 사건 대사', () => {
  it('계획 projection과 청구가 고정 사건 UUID를 명시하면 같은 사건을 반환한다', async () => {
    const i = input()
    const actual = await resolveBillingEconomicEvent(i, hasher)
    expect(actual.economicEventId).toBe(i.planLines[0]!.economicEventId)
    expect(actual.identity.kind).toBe('fixed_cost_line')
    expect(actual.identity.references).toEqual([
      { id: i.planLines[0]!.id, payloadHash: i.planLines[0]!.payloadHash },
    ])
  })
  it('포함 GPU 설명과 부모 API 행은 고정 사건을 함께 참조하며 UUID를 새로 만들지 않는다', async () => {
    const i = input(),
      parent = i.planLines[0]!
    const child = {
      ...parent,
      id: '00000000-0000-4000-8000-000000000902',
      entityId: '00000000-0000-4000-8000-000000000903',
      inclusion: 'included_in_other' as const,
      includedInLineId: parent.entityId,
      categoryId: 'compute' as const,
    }
    const actual = await resolveBillingEconomicEvent({ ...i, planLines: [child, parent] }, hasher)
    expect(actual.economicEventId).toBe(parent.economicEventId)
    expect(actual.identity.references).toHaveLength(2)
  })
  it('같은 명시 alias의 청구 정정과 별도 매핑은 동일 기간 사건을 유지한다', async () => {
    const i = { ...input(), mappedEconomicEventId: 'declared-api-event' }
    const first = await resolveBillingEconomicEvent(i, hasher)
    const corrected = await resolveBillingEconomicEvent({ ...i, planLines: [] }, hasher)
    expect(corrected).toEqual(first)
    expect(first.identity.kind).toBe('declared_billing_alias')
    expect(first.identity.references).toEqual([])
  })
  it('서로 다른 조직·자료 모드·계정·기간·성분의 alias는 같은 사건으로 묶지 않는다', async () => {
    const i = { ...input(), mappedEconomicEventId: 'declared-api-event', planLines: [] }
    const first = await resolveBillingEconomicEvent(i, hasher)
    const others = await Promise.all(
      [
        { ...i, scope: { ...i.scope, organizationId: '00000000-0000-4000-8000-000000000904' } },
        { ...i, scope: { ...i.scope, dataMode: 'customer' as const } },
        { ...i, externalAccountId: 'other-account' },
        {
          ...i,
          period: {
            ...i.period,
            start: '2026-11-01T00:00:00.000Z',
            end: '2026-12-01T00:00:00.000Z',
          },
        },
        { ...i, component: 'tax' as const },
      ].map((v) => resolveBillingEconomicEvent(v, hasher)),
    )
    expect(new Set([first, ...others].map((v) => v.economicEventId)).size).toBe(6)
  })
  it('금액이 같거나 이름이 비슷해도 다른 선언 사건을 자동 결합하지 않는다', async () => {
    const i = input()
    const a = await resolveBillingEconomicEvent(
      { ...i, mappedEconomicEventId: 'api-event-A' },
      hasher,
    )
    const b = await resolveBillingEconomicEvent(
      { ...i, mappedEconomicEventId: 'api-event-B' },
      hasher,
    )
    expect(a.economicEventId).not.toBe(b.economicEventId)
  })
  it('현재 선택 범위에 없는 고정 UUID 및 다른 조직 계획 참조를 거부한다', async () => {
    const i = input()
    await expect(
      resolveBillingEconomicEvent(
        { ...i, mappedEconomicEventId: '00000000-0000-4000-8000-000000000905' },
        hasher,
      ),
    ).rejects.toThrow()
    await expect(
      resolveBillingEconomicEvent(
        {
          ...i,
          planLines: [
            { ...i.planLines[0]!, organizationId: '00000000-0000-4000-8000-000000000906' },
          ],
        },
        hasher,
      ),
    ).rejects.toThrow()
  })
  it('과금 기간 또는 charge/tax 성분이 다른 고정 행을 같은 사건으로 채택하지 않는다', async () => {
    const i = input()
    await expect(resolveBillingEconomicEvent({ ...i, component: 'tax' }, hasher)).rejects.toThrow()
    await expect(
      resolveBillingEconomicEvent(
        {
          ...i,
          period: {
            ...i.period,
            start: '2026-11-01T00:00:00.000Z',
            end: '2026-12-01T00:00:00.000Z',
          },
        },
        hasher,
      ),
    ).rejects.toThrow()
  })
})
