import { describe, expect, it } from 'vitest'
import {
  summarizePaymentClassification,
  requirePaymentClassificationEvents,
  type PaymentClassificationDocument,
} from '@/domain/enterprise/payment-classification'
import {
  timelineFixture,
  transitionId,
  transitionMoney,
} from '../../../support/contract-transition-fixture'
const fixture = timelineFixture()
const classification = (): PaymentClassificationDocument => ({
  ...fixture,
  id: transitionId(70),
  schemaVersion: 1,
  policyVersion: 'fixed-payment-classification/1',
  caseRevisionId: transitionId(71),
  evaluationRunId: transitionId(72),
  evaluationFingerprint: 'a'.repeat(64),
  parentClassificationId: null,
  payloadHash: 'b'.repeat(64),
  createdAt: fixture.asOf,
  createdBy: transitionId(2),
  syntheticDependency: true,
  lines: fixture.change.flatMap(({ contract }) =>
    contract.paymentEvents.map((event) => ({
      contractRevisionId: contract.id,
      cashEventId: event.id,
      phase: event.id.endsWith('paid') ? ('initial' as const) : ('ongoing' as const),
      nature: 'capital' as const,
      evidence: event.evidence,
      reason: '합성 구매 일정의 고정 초기 단계와 자본 성격입니다.',
    })),
  ),
})
describe('고정 지급의 초기 단계와 자본 성격', () => {
  it('초기와 자본 지급을 독립적으로 계산하고 같은 지급의 중첩을 유지합니다', () => {
    const doc = classification(),
      contracts = fixture.change.map((packet) => packet.contract)
    requirePaymentClassificationEvents(doc, contracts)
    const result = summarizePaymentClassification(
      fixture,
      fixture.period,
      fixture.currency,
      contracts,
      doc,
    )
    expect(result.initialExpenditure).toMatchObject({
      status: 'calculated',
      value: transitionMoney('4000000'),
    })
    expect(result.capitalExpenditure).toMatchObject({
      status: 'calculated',
      value: transitionMoney('6100000'),
    })
    expect(result.dimensionsMayOverlap).toBe(true)
    expect(
      result.events.filter((event) => event.phase === 'initial' && event.nature === 'capital'),
    ).toHaveLength(2)
  })
  it('한 차원만 누락되면 다른 차원을 유지하고 미확인 지급을 0원으로 완료하지 않습니다', () => {
    const doc = classification(),
      last = doc.lines.at(-1)!,
      partial = {
        ...doc,
        lines: doc.lines.map((line) =>
          line === last ? { ...line, phase: 'unknown' as const } : line,
        ),
      }
    const result = summarizePaymentClassification(
      fixture,
      fixture.period,
      fixture.currency,
      fixture.change.map((packet) => packet.contract),
      partial,
    )
    expect(result.initialExpenditure).toMatchObject({
      status: 'unknown',
      knownPartial: transitionMoney('4000000'),
    })
    expect(result.capitalExpenditure).toMatchObject({
      status: 'calculated',
      value: transitionMoney('6100000'),
    })
    expect(result.missingPhaseEventRefs).toEqual([
      { contractRevisionId: last.contractRevisionId, cashEventId: last.cashEventId },
    ])
    expect(
      summarizePaymentClassification(
        fixture,
        fixture.period,
        fixture.currency,
        fixture.change.map((packet) => packet.contract),
        null,
      ).capitalExpenditure.status,
    ).toBe('unknown')
  })
  it('분류에 지급금액을 복사하지 않으며 중복과 평가 밖 사건을 거부합니다', () => {
    const doc = classification(),
      contracts = fixture.change.map((packet) => packet.contract)
    expect(() =>
      requirePaymentClassificationEvents(
        { ...doc, lines: [...doc.lines, doc.lines[0]!] },
        contracts,
      ),
    ).toThrow()
    expect(() =>
      requirePaymentClassificationEvents(
        { ...doc, lines: [{ ...doc.lines[0]!, cashEventId: 'foreign' }] },
        contracts,
      ),
    ).toThrow()
    expect(doc.lines[0]).not.toHaveProperty('amount')
    expect(() =>
      summarizePaymentClassification(fixture, fixture.period, fixture.currency, contracts, {
        ...doc,
        organizationId: transitionId(99),
      }),
    ).toThrow()
  })
  it('환급·매각·음수 운영 현금은 자본 지급으로 합성하지 않습니다', () => {
    const contracts = fixture.change.map((packet) => packet.contract),
      event = contracts[0]!.paymentEvents[0]!
    const mixed = [
      {
        ...contracts[0]!,
        paymentEvents: [
          ...contracts[0]!.paymentEvents,
          { ...event, id: 'refund', kind: 'refund' as const, amount: transitionMoney('1000000') },
          { ...event, id: 'sale', kind: 'sale' as const, amount: transitionMoney('1000000') },
          {
            ...event,
            id: 'operating',
            kind: 'operating_net' as const,
            amount: transitionMoney('-500000'),
          },
        ],
      },
      contracts[1]!,
    ]
    const result = summarizePaymentClassification(
      fixture,
      fixture.period,
      fixture.currency,
      mixed,
      classification(),
    )
    expect(result.events).toHaveLength(4)
    expect(result.capitalExpenditure).toMatchObject({
      status: 'calculated',
      value: transitionMoney('6100000'),
    })
    expect(result.supportedCashKinds).toEqual(['payment'])
    expect(() =>
      requirePaymentClassificationEvents(
        {
          ...classification(),
          lines: [{ ...classification().lines[0]!, cashEventId: 'operating' }],
        },
        mixed,
      ),
    ).toThrow()
  })
  it('기간 밖 지급과 미선택에는 확인 부분 0원을 만들지 않습니다', () => {
    const contracts = fixture.change.map((packet) => packet.contract)
    const empty = summarizePaymentClassification(
      fixture,
      { ...fixture.period, start: '2027-01-01T00:00:00Z', end: '2027-02-01T00:00:00Z' },
      fixture.currency,
      contracts,
      classification(),
    )
    expect(empty.initialExpenditure).toMatchObject({
      status: 'unknown',
      reasonCode: 'FIXED_PAYMENT_SCHEDULE_UNAVAILABLE',
    })
    expect(empty.initialExpenditure).not.toHaveProperty('knownPartial')
    expect(
      summarizePaymentClassification(fixture, fixture.period, fixture.currency, contracts, null)
        .initialExpenditure,
    ).not.toHaveProperty('knownPartial')
    expect(
      summarizePaymentClassification(fixture, fixture.period, 'USD', contracts, classification())
        .capitalExpenditure,
    ).toMatchObject({ status: 'unknown', reasonCode: 'PAYMENT_CLASSIFICATION_CURRENCY_MISMATCH' })
  })
})
