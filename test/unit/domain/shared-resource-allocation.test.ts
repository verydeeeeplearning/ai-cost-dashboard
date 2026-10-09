import { describe, expect, it } from 'vitest'
import {
  reconcileSharedResourceAllocation,
  sumSharedResourceOriginals,
} from '@/domain/tca/shared-resource-allocation'
import { unknownCost, calculatedCost } from '@/domain/value-objects/cost-value'
import {
  sharedFixture,
  sharedId,
  sharedMoney,
} from '../../support/shared-resource-allocation-fixture'

describe('고정 공유 자원 배부와 조직 원천 보존', () => {
  it('T05/T12: 200만원의 60/30/미배분10을 모두 보존한다', () => {
    const f = sharedFixture(),
      value = reconcileSharedResourceAllocation(f)
    expect(
      value.allocations.map(
        (r) => r.cost.status === 'calculated' && r.cost.value.amount.toString(),
      ),
    ).toEqual(['1200000', '600000'])
    expect(value.unallocated).toEqual(calculatedCost(sharedMoney('200000')))
    expect(value.original).toEqual(calculatedCost(sharedMoney('2000000')))
    expect(value.economicEventId).toBe(f.pool.costLines[0]!.economicEventId)
    expect(value.capacityStatus).toBe('unknown')
    expect(value.realizedSavings).toBe(false)
  })
  it('EE-MODEL-09: 두 서비스가 같은 원천을 참조해도 조직에는 한 번만 집계한다', () => {
    const f = sharedFixture(),
      value = reconcileSharedResourceAllocation(f)
    expect(sumSharedResourceOriginals(f.pool, [f, f]).total).toEqual(value.original)
  })
  it('같은 사건의 다른 원천·개정·배부 정책을 조용히 합치지 않는다', () => {
    const f = sharedFixture()
    expect(() =>
      sumSharedResourceOriginals(f.pool, [
        f,
        { ...f, allocation: { ...f.allocation, id: sharedId(99) } },
      ]),
    ).toThrow()
  })
  it('원천 미산정은 배부·미배분에도 미산정을 유지하며 0원을 만들지 않는다', () => {
    const f = sharedFixture()
    const value = reconcileSharedResourceAllocation({
      ...f,
      pool: {
        ...f.pool,
        costLines: [{ ...f.pool.costLines[0]!, cost: unknownCost('SOURCE_MISSING', ['invoice']) }],
      },
    })
    expect(
      value.allocations.every(
        (r) => r.cost.status === 'unknown' && r.cost.knownPartial === undefined,
      ),
    ).toBe(true)
    expect(value.unallocated).toEqual(unknownCost('SOURCE_MISSING', ['invoice']))
  })
  it('미산정의 확인 부분도 같은 60/30/10으로 보존한다', () => {
    const f = sharedFixture(),
      cost = unknownCost('SOURCE_PARTIAL', ['invoice'], sharedMoney('2000000'))
    const value = reconcileSharedResourceAllocation({
      ...f,
      pool: { ...f.pool, costLines: [{ ...f.pool.costLines[0]!, cost }] },
    })
    expect(value.allocations[0]!.cost).toEqual(
      unknownCost('SOURCE_PARTIAL', ['invoice'], sharedMoney('1200000')),
    )
    expect(value.unallocated).toEqual(
      unknownCost('SOURCE_PARTIAL', ['invoice'], sharedMoney('200000')),
    )
  })
  it('음수 크레딧도 원금과 배부·미배분 합이 일치한다', () => {
    const f = sharedFixture()
    const value = reconcileSharedResourceAllocation({
      ...f,
      pool: {
        ...f.pool,
        costLines: [{ ...f.pool.costLines[0]!, cost: calculatedCost(sharedMoney('-2000000')) }],
      },
    })
    expect(value.unallocated).toEqual(calculatedCost(sharedMoney('-200000')))
  })
  it('가중치가 전부 0이면 임의 균등 배부 없이 전액 미배분이다', () => {
    const f = sharedFixture()
    const value = reconcileSharedResourceAllocation({
      ...f,
      allocation: {
        ...f.allocation,
        policy: { kind: 'weighted', minorUnit: '1' },
        recipients: f.allocation.recipients.map((r) => ({ ...r, weight: '0' })),
      },
    })
    expect(value.unallocated).toEqual(value.original)
    expect(
      value.allocations.every((r) => r.cost.status === 'calculated' && r.cost.value.isZero()),
    ).toBe(true)
  })
  it('100원 균등 가중치의 잔여 1원은 고정 ID 순서로 34/33/33이다', () => {
    const f = sharedFixture(),
      services = [...f.services, { ...f.services[1]!, id: sharedId(22), entityId: sharedId(1022) }]
    const value = reconcileSharedResourceAllocation({
      ...f,
      services,
      pool: {
        ...f.pool,
        costLines: [{ ...f.pool.costLines[0]!, cost: calculatedCost(sharedMoney('100')) }],
      },
      allocation: {
        ...f.allocation,
        policy: { kind: 'weighted', minorUnit: '1' },
        recipients: services.toReversed().map((s) => ({ serviceRevisionId: s.id, weight: '1' })),
      },
    })
    expect(
      value.allocations.map(
        (row) => row.cost.status === 'calculated' && row.cost.value.amount.toString(),
      ),
    ).toEqual(['34', '33', '33'])
    expect(value.unallocated).toEqual(calculatedCost(sharedMoney('0')))
  })
  it.each([
    'organization',
    'mode',
    'service',
    'period',
    'source',
    'parent',
    'weight',
    'duplicate-service',
  ])('%s 불일치·중복 원천을 거부한다', (kind) => {
    const f = sharedFixture()
    const changed =
      kind === 'organization'
        ? { ...f, allocation: { ...f.allocation, organizationId: sharedId(98) } }
        : kind === 'mode'
          ? { ...f, allocation: { ...f.allocation, dataMode: 'customer' as const } }
          : kind === 'service'
            ? { ...f, services: f.services.slice(0, 1) }
            : kind === 'period'
              ? {
                  ...f,
                  services: [
                    {
                      ...f.services[0]!,
                      effectivePeriod: { ...f.pool.period, end: '2026-10-15T00:00:00Z' },
                    },
                    f.services[1]!,
                  ],
                }
              : kind === 'source'
                ? { ...f, allocation: { ...f.allocation, sourceCostLineId: sharedId(97) } }
                : kind === 'parent'
                  ? {
                      ...f,
                      pool: {
                        ...f.pool,
                        costLines: [
                          { ...f.pool.costLines[0]!, includedInEconomicEventId: sharedId(96) },
                        ],
                      },
                    }
                  : kind === 'weight'
                    ? {
                        ...f,
                        allocation: {
                          ...f.allocation,
                          recipients: f.allocation.recipients.map((r) => ({ ...r, weight: '0.8' })),
                        },
                      }
                    : {
                        ...f,
                        services: [
                          f.services[0]!,
                          { ...f.services[1]!, entityId: f.services[0]!.entityId },
                        ],
                      }
    expect(() => reconcileSharedResourceAllocation(changed)).toThrow()
  })
})
