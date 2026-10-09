import { describe, expect, it } from 'vitest'
import { evaluateContractTransitionTimeline } from '@/domain/enterprise/contract-transition-timeline'
import {
  timelineFixture,
  transitionId,
  transitionMoney,
} from '../../support/contract-transition-fixture'
import { calculatedCost } from '@/domain/value-objects/cost-value'

describe('같은 고정 계약의 전환 시점 타임라인', () => {
  it('전환 시점 변경으로 cash/period cost/obligations/overlap을 같은 구간에서 다시 계산한다', () => {
    const f = timelineFixture(),
      before = JSON.stringify(f)
    const a = evaluateContractTransitionTimeline(f),
      b = evaluateContractTransitionTimeline({ ...f, asOf: '2026-02-01T00:00:00Z' })
    expect(a.cash.switchOutflow).toEqual(transitionMoney('6100000'))
    expect(a.incrementalOutflow).toEqual(calculatedCost(transitionMoney('3100000')))
    expect(b.cash.switchOutflow).toEqual(transitionMoney('2100000'))
    expect(b.periodCost).toEqual(calculatedCost(transitionMoney('3050000')))
    expect(a.periodCost).toEqual(calculatedCost(transitionMoney('6100000')))
    expect(a.overlap.hours).toBe('1416')
    expect(b.overlap.hours).toBe('672')
    expect(b.changeObligations.hypothetical).toEqual(a.changeObligations.hypothetical)
    expect(b.changeObligations.futureHypothetical).toEqual(transitionMoney('2100000'))
    expect(JSON.stringify(f)).toBe(before)
  })
  it('기존 due를 전환 목록에서 빠뜨려도 잔여 의무는 남고 cash만 보류한다', () => {
    const f = timelineFixture(),
      value = evaluateContractTransitionTimeline({ ...f, change: f.change.slice(1) })
    expect(value.missingObligations).toContain(f.keep[0]!.contract.id + ':old-due')
    expect(value.changeObligations.hypothetical).toEqual(transitionMoney('2100000'))
    expect(value.cash.switchOutflow).toMatchObject({ status: 'unknown' })
  })
  it('미지급 과거 지급일을 새 날짜로 옮기지 않고 지급 시점 미산정을 유지한다', () => {
    const f = timelineFixture(),
      value = evaluateContractTransitionTimeline({ ...f, asOf: '2026-03-01T00:00:00Z' })
    expect(value.cash.switchOutflow).toMatchObject({ status: 'unknown' })
    expect(value.overdueObligations.change).toContain(f.keep[0]!.contract.id + ':old-due')
    expect(value.changeObligations.hypothetical).toEqual(transitionMoney('2100000'))
    expect(value.changeObligations.futureHypothetical).toEqual(transitionMoney('0'))
  })
  it('인식 정책 없음은 unknown이며 확인된 다른 계약 부분만 보존한다', () => {
    const f = timelineFixture(),
      value = evaluateContractTransitionTimeline({
        ...f,
        keep: f.keep.map((x) => ({ ...x, recognition: null })),
        change: f.change.map((x, i) => (i === 0 ? { ...x, recognition: null } : x)),
      })
    expect(value.periodCost.status).toBe('unknown')
    expect(value.periodCost.status === 'unknown' && value.periodCost.knownPartial).toEqual(
      transitionMoney('3100000'),
    )
  })
  it('해지 조건 미확인은 가격 인하만으로 절감을 만들지 않는다', () => {
    const f = timelineFixture(),
      keep = [
        { ...f.keep[0]!, contract: { ...f.keep[0]!.contract, termination: 'unknown' as const } },
      ]
    const value = evaluateContractTransitionTimeline({
      ...f,
      keep,
      change: [keep[0]!, f.change[1]!],
    })
    expect(value.incrementalOutflow.status).toBe('unknown')
  })
  it.each(['policy-ref', 'contract-ref', 'missing-event', 'duplicate-event', 'currency', 'scope'])(
    '%s 인식 위조·불일치를 거부한다',
    (kind) => {
      const f = timelineFixture(),
        base = f.change[1]!,
        recognition = base.recognition!
      const changed =
        kind === 'policy-ref'
          ? { ...recognition, id: transitionId(99) }
          : kind === 'contract-ref'
            ? {
                ...recognition,
                contractRevision: { ...recognition.contractRevision, revisionId: transitionId(99) },
              }
            : kind === 'missing-event'
              ? { ...recognition, lines: recognition.lines.slice(1) }
              : kind === 'duplicate-event'
                ? { ...recognition, lines: [...recognition.lines, recognition.lines[0]!] }
                : kind === 'scope'
                  ? { ...recognition, organizationId: transitionId(99) }
                  : recognition
      const contract = kind === 'currency' ? { ...base.contract, currency: 'USD' } : base.contract
      expect(() =>
        evaluateContractTransitionTimeline({
          ...f,
          change: [f.change[0]!, { contract, recognition: changed }],
        }),
      ).toThrow()
    },
  )
  it('잘못된 전환 시각을 거부하고 비교 기간 종료 뒤에는 적용 불가를 표시한다', () => {
    const f = timelineFixture()
    expect(() =>
      evaluateContractTransitionTimeline({ ...f, asOf: '2026-02-30T00:00:00Z' }),
    ).toThrow()
    expect(evaluateContractTransitionTimeline({ ...f, asOf: f.period.end }).periodCost.status).toBe(
      'not_applicable',
    )
  })
  it('equal_months는 월 중간 시점을 일할 금액으로 위조하지 않는다', () => {
    const f = timelineFixture(),
      value = evaluateContractTransitionTimeline({ ...f, asOf: '2026-01-15T00:00:00Z' })
    expect(value.periodCost).toMatchObject({
      status: 'unknown',
      reasonCode: 'TRANSITION_RECOGNITION_BOUNDARY_UNCONFIRMED',
    })
    expect(value.periodCost.status === 'unknown' && value.periodCost.knownPartial).toBeUndefined()
  })
  it('고정 calendar_days는 59일 중 28일을 인식하고 분할 반올림 후 전체 금액을 보존한다', () => {
    const f = timelineFixture()
    const keep = f.keep.map((p) => ({
      ...p,
      recognition: { ...p.recognition!, method: 'calendar_days' as const },
    }))
    const change = f.change.map((p) => ({
      ...p,
      recognition: { ...p.recognition!, method: 'calendar_days' as const },
    }))
    const before = evaluateContractTransitionTimeline({
      ...f,
      keep,
      change,
      period: { ...f.period, end: '2026-02-01T00:00:00Z' },
    })
    const after = evaluateContractTransitionTimeline({
      ...f,
      keep,
      change,
      asOf: '2026-02-01T00:00:00Z',
    })
    expect(before.periodCost).toEqual(calculatedCost(transitionMoney('3205084.745762711864')))
    expect(after.periodCost).toEqual(calculatedCost(transitionMoney('2894915.254237288136')))
    if (before.periodCost.status === 'calculated' && after.periodCost.status === 'calculated')
      expect(before.periodCost.value.plus(after.periodCost.value)).toEqual(
        transitionMoney('6100000'),
      )
  })
  it('as_reported는 전체 서비스 구간만 인식하고 부분 비교 구간은 미확인이다', () => {
    const f = timelineFixture()
    const keep = f.keep.map((p) => ({
        ...p,
        recognition: { ...p.recognition!, method: 'as_reported' as const },
      })),
      change = f.change.map((p) => ({
        ...p,
        recognition: { ...p.recognition!, method: 'as_reported' as const },
      }))
    expect(evaluateContractTransitionTimeline({ ...f, keep, change }).periodCost).toEqual(
      calculatedCost(transitionMoney('6100000')),
    )
    expect(
      evaluateContractTransitionTimeline({ ...f, keep, change, asOf: '2026-02-01T00:00:00Z' })
        .periodCost,
    ).toMatchObject({ status: 'unknown' })
  })
})
