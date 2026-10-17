import { describe, expect, it } from 'vitest'
import {
  evaluateSupplyChainContractCash,
  type SupplyChainContractCashInput,
} from '@/domain/enterprise/supply-chain-contract-cash'
import type { CashEvent } from '@/domain/enterprise/contract-cash-schedule'
import type { CapitalPlanRevision } from '@/domain/enterprise/investment-plan-revisions'
import { calculatedCost, unknownCost } from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import {
  timelineFixture,
  transitionId,
  transitionMoney as money,
} from '../../../support/contract-transition-fixture'

function fixture(): SupplyChainContractCashInput {
  const base = timelineFixture()
  const period = { ...base.period, end: '2026-04-01T00:00:00Z' }
  const packet = (source: (typeof base.keep)[number], old: boolean) => {
    const payment = source.contract.paymentEvents[0]!
    const events: CashEvent[] = old
      ? [
          { ...payment, id: 'old-paid', at: '2025-12-01T00:00:00Z', amount: money('-500') },
          ...['2026-01-01', '2026-02-01', '2026-03-01'].map((at, index) => ({
            ...payment,
            id: 'minimum-' + index,
            at: at + 'T00:00:00Z',
            amount: money('-100'),
            paymentStatus: 'due' as const,
          })),
        ]
      : [
          ...['2026-01-01', '2026-02-01', '2026-03-01'].map((at, index) => ({
            ...payment,
            id: 'new-' + index,
            at: at + 'T00:00:00Z',
            amount: money('-40'),
            paymentStatus: 'due' as const,
          })),
          {
            ...payment,
            id: 'transition',
            at: period.start,
            amount: money('-30'),
            paymentStatus: 'due' as const,
          },
        ]
    return {
      contract: { ...source.contract, effectivePeriod: period, paymentEvents: events },
      recognition: {
        ...source.recognition,
        lines: events.map((event) => ({
          cashEventId: event.id,
          servicePeriod: period,
          inclusion: event.id === 'old-paid' ? ('excluded' as const) : ('included' as const),
          exclusionReason: event.id === 'old-paid' ? '과거 지급' : null,
        })),
      },
    }
  }
  const old = packet(base.keep[0]!, true),
    next = packet(base.change[1]!, false)
  return {
    timeline: { ...base, period, keep: [old], change: [old, next] },
    prepayments: [],
    capital: null,
    allocatedPeriodCost: null,
    paymentSubsets: [
      { category: 'transition', contractRevisionId: next.contract.id, cashEventId: 'transition' },
    ],
  }
}
function capital(request = fixture()): CapitalPlanRevision {
  const base = request.timeline.keep[0]!.contract
  const id = transitionId(50),
    entityId = transitionId(150)
  return {
    ...base,
    id,
    entityId,
    name: '합성 구매 계획',
    period: request.timeline.period,
    recognitionMonths: 3,
    managementPolicy: 'straight_line_management',
    payments: [],
    quotedSale: null,
    plan: {
      organizationId: base.organizationId,
      dataMode: base.dataMode,
      revision: { entityId, revisionId: id },
      kind: 'purchase',
      startsAt: request.timeline.period.start,
      confidence: 'hypothesis',
      evidence: base.evidence,
      purchasePrice: money('1200'),
      lifeMonths: 12,
      residualValue: money('0'),
      monthlyOperatingCost: money('0'),
    },
  }
}
const cost = (amount: string) => calculatedCost(money(amount))

describe('공급 약정·잔여 의무·추가 현금 투영', () => {
  it('E07의 유지300·전환450·증분150·절감-150과 과거500을 구분합니다', () => {
    const input = fixture(),
      before = JSON.stringify(input)
    const result = evaluateSupplyChainContractCash(input)
    expect(result.futureCash).toEqual({
      keep: cost('300'),
      change: cost('450'),
      incrementalOutflow: cost('150'),
      cashSavings: cost('-150'),
    })
    expect(result.contract.sunk.keep).toEqual(money('500'))
    expect(result.contract.keepObligations.hypothetical).toEqual(money('300'))
    expect(result.paymentSubsets.transition).toEqual(cost('30'))
    expect(result.claimEligibility.realizedSavings).toBe(false)
    expect(result.syntheticDependency).toBe(true)
    expect(JSON.stringify(input)).toBe(before)
  })

  it('E06 배부30→0이 고정 공유 지급100의 현금 절감30을 만들지 않습니다', () => {
    const input = fixture()
    const shared = input.timeline.keep[0]!
    const event = { ...shared.contract.paymentEvents[1]!, amount: money('-100') }
    const recognition = shared.recognition
    if (recognition === null) throw new Error('공유 지급의 고정 인식 정책이 필요합니다.')
    const line = recognition.lines.find((row) => row.cashEventId === event.id)
    if (!line) throw new Error('공유 지급과 대응하는 인식 행이 필요합니다.')
    const packet = {
      ...shared,
      contract: { ...shared.contract, paymentEvents: [event] },
      recognition: { ...recognition, lines: [line] },
    }
    const result = evaluateSupplyChainContractCash({
      ...input,
      timeline: { ...input.timeline, keep: [packet], change: [packet] },
      paymentSubsets: [],
      allocatedPeriodCost: { keep: cost('30'), change: cost('0') },
    })
    expect(result.allocatedPeriodCostChange).toEqual(cost('-30'))
    expect(result.futureCash.keep).toEqual(cost('100'))
    expect(result.futureCash.change).toEqual(cost('100'))
    expect(result.futureCash.cashSavings).toEqual(cost('0'))
  })

  it('선납 미사용300과 환급불가0은 잔여 의무나 자동 지급 절감이 아닙니다', () => {
    const input = fixture(),
      contract = input.timeline.keep[0]!.contract
    const prepayment = {
      organizationId: contract.organizationId,
      dataMode: contract.dataMode,
      contractRevision: { entityId: contract.entityId, revisionId: contract.id },
      confidence: 'hypothesis' as const,
      evidence: contract.evidence,
      servicePeriod: { ...input.timeline.period, end: '2026-06-01T00:00:00Z' },
      prepaid: money('500'),
      serviceMonths: 5,
      elapsedMonths: 2,
      asOf: '2026-03-01T00:00:00Z',
      futurePayments: [],
      refund: { kind: 'non_refundable' as const },
    }
    const paidBefore = (packet: (typeof input.timeline.keep)[number]) => ({
      ...packet,
      recognition:
        packet.recognition === null
          ? null
          : {
              ...packet.recognition,
              lines: packet.recognition.lines.map((line) => ({
                ...line,
                servicePeriod: prepayment.servicePeriod,
              })),
            },
      contract: {
        ...packet.contract,
        effectivePeriod: prepayment.servicePeriod,
        paymentEvents: packet.contract.paymentEvents.map((event) =>
          Date.parse(event.at) < Date.parse(prepayment.asOf)
            ? { ...event, paymentStatus: 'paid' as const }
            : event,
        ),
      },
    })
    const result = evaluateSupplyChainContractCash({
      ...input,
      timeline: {
        ...input.timeline,
        period: prepayment.servicePeriod,
        asOf: prepayment.asOf,
        keep: input.timeline.keep.map(paidBefore),
        change: input.timeline.change.map(paidBefore),
      },
      prepayments: [prepayment],
    })
    expect(result.prepayments[0]).toMatchObject({ unused: money('300'), refundable: cost('0') })
    expect(result.futureCash).toEqual({
      keep: cost('100'),
      change: cost('140'),
      incrementalOutflow: cost('40'),
      cashSavings: cost('-40'),
    })
  })

  it('해지 unknown과 잔여 의무 누락은 알려진 지급을 보존하고 확정 절감을 막습니다', () => {
    const input = fixture()
    const unknown = evaluateSupplyChainContractCash({
      ...input,
      timeline: {
        ...input.timeline,
        change: input.timeline.change.map((packet, index) =>
          index === 0
            ? packet
            : {
                ...packet,
                contract: { ...packet.contract, termination: 'unknown' },
              },
        ),
      },
    })
    expect(unknown.futureCash.change).toMatchObject({
      status: 'unknown',
      knownPartial: money('450'),
    })
    expect(unknown.futureCash.cashSavings.status).toBe('unknown')
    const omitted = evaluateSupplyChainContractCash({
      ...input,
      timeline: { ...input.timeline, change: [input.timeline.change[1]!] },
    })
    expect(omitted.contract.missingObligations).toHaveLength(3)
    expect(omitted.futureCash.incrementalOutflow).toMatchObject({ status: 'unknown' })
  })

  it('이중 운영 지급은 총현금의 부분집합이며 다시 더하지 않습니다', () => {
    const input = fixture(),
      old = input.timeline.change[0]!.contract
    const result = evaluateSupplyChainContractCash({
      ...input,
      paymentSubsets: [
        ...input.paymentSubsets,
        { category: 'dual_operation', contractRevisionId: old.id, cashEventId: 'minimum-0' },
      ],
    })
    expect(result.paymentSubsets.dual_operation).toEqual(cost('100'))
    expect(result.futureCash.change).toEqual(cost('450'))
    expect(result.contract.overlap.actualExecution).toBe(false)
  })

  it('장비 초기1200은 미래 현금에 한 번 포함하고 3개월 원가300과 구분합니다', () => {
    const input = fixture(),
      plan = capital(input)
    const result = evaluateSupplyChainContractCash({
      ...input,
      capital: { keep: null, change: plan },
    })
    expect(result.capital?.change).toMatchObject({
      periodCost: cost('300'),
      initialCash: cost('1200'),
      futureOutflow: cost('1200'),
    })
    expect(result.futureCash.change).toEqual(cost('1650'))
    expect(result.futureCash.incrementalOutflow).toEqual(cost('1350'))
    const overdue = evaluateSupplyChainContractCash({
      ...input,
      timeline: { ...input.timeline, asOf: '2026-02-01T00:00:00Z' },
      capital: { keep: null, change: plan },
    })
    expect(overdue.capital?.change?.initialCash).toEqual(cost('0'))
    expect(overdue.futureCash.change).toMatchObject({
      status: 'unknown',
      knownPartial: money('280'),
    })
  })

  it('다른 조직·통화·기간 자본과 중복 지급 부분집합을 거부합니다', () => {
    const input = fixture(),
      plan = capital(input)
    expect(() =>
      evaluateSupplyChainContractCash({
        ...input,
        capital: { keep: null, change: { ...plan, organizationId: transitionId(99) } },
      }),
    ).toThrow()
    expect(() =>
      evaluateSupplyChainContractCash({
        ...input,
        capital: {
          keep: null,
          change: {
            ...plan,
            plan: { ...plan.plan, monthlyOperatingCost: money('1') },
            period: { ...plan.period, end: '2026-05-01T00:00:00Z' },
          },
        },
      }),
    ).toThrow()
    expect(() =>
      evaluateSupplyChainContractCash({
        ...input,
        allocatedPeriodCost: {
          keep: cost('1'),
          change: calculatedCost(Money.of(Decimal.ONE, 'USD')),
        },
      }),
    ).toThrow()
    expect(() =>
      evaluateSupplyChainContractCash({
        ...input,
        paymentSubsets: [...input.paymentSubsets, input.paymentSubsets[0]!],
      }),
    ).toThrow()
  })

  it('미확인 배부·만료한 비교 구간은 현금0과 배부unknown을 구분합니다', () => {
    const input = fixture()
    const paid = (packet: (typeof input.timeline.keep)[number]) => ({
      ...packet,
      contract: {
        ...packet.contract,
        paymentEvents: packet.contract.paymentEvents.map((event) => ({
          ...event,
          paymentStatus: 'paid' as const,
        })),
      },
    })
    const result = evaluateSupplyChainContractCash({
      ...input,
      timeline: {
        ...input.timeline,
        asOf: input.timeline.period.end,
        keep: input.timeline.keep.map(paid),
        change: input.timeline.change.map(paid),
      },
      allocatedPeriodCost: {
        keep: cost('30'),
        change: unknownCost('ALLOCATION_UNCONFIRMED', ['allocation']),
      },
    })
    expect(result.allocatedPeriodCostChange?.status).toBe('unknown')
    expect(result.futureCash.cashSavings).toEqual(cost('0'))
    expect(result.paymentSubsets.transition).toEqual(cost('0'))
  })
})
