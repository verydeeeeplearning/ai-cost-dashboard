import { describe, expect, it } from 'vitest'
import { evaluateCostLedger } from '@/domain/tca/cost-ledger'
import { calculatedCost, unknownCost } from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import { fixture, id, money } from './ledger-fixture'
import { costInclusionGraph } from '@/domain/tca/inclusion-graph'
const amountOf = (result: ReturnType<typeof evaluateCostLedger>) => {
  const value = result.total
  return value.status === 'calculated'
    ? value.value.amount.toString()
    : value.status === 'unknown'
      ? value.knownPartial?.amount.toString()
      : null
}

describe('TCA 비용 경계와 원장', () => {
  it('달력 일수와 고정 환율을 함께 적용한 분해의 부분합을 부모와 맞춘다', () => {
    const { boundary, ledger } = fixture()
    const parent = {
      ...ledger.lines[0]!,
      originalAmount: calculatedCost(Money.of(Decimal.ONE, 'USD')),
      servicePeriod: {
        start: '2024-02-01T00:00:00Z',
        end: '2024-03-01T00:00:00Z',
        timeZone: 'UTC',
      },
      recognitionPolicy: 'calendar_days' as const,
      fx: { revisionId: id(888), fromCurrency: 'USD', toCurrency: 'KRW', rate: '1400' },
    }
    const children = ['0.4', '0.6'].map((amount, index) => ({
      ...parent,
      id: id(900 + index),
      entityId: id(1900 + index),
      sourceLineKey: `calendar-fx-${index}`,
      inclusion: 'allocation_decomposition' as const,
      includedInLineId: parent.entityId,
      originalAmount: calculatedCost(Money.of(Decimal.parse(amount), 'USD')),
    }))
    const result = evaluateCostLedger(
      {
        ...boundary,
        period: { ...parent.servicePeriod, start: '2024-02-11T00:00:00Z' },
        fxPolicyRevisionId: id(888),
      },
      { ...ledger, lines: [parent, ...ledger.lines.slice(1), ...children] },
    )
    const sum = result.rows
      .filter((row) => children.some((child) => child.id === row.lineRevisionId))
      .reduce(
        (total, row) => (row.cost.status === 'calculated' ? total.plus(row.cost.value) : total),
        money('0'),
      )
    expect(result.rows.find((row) => row.lineRevisionId === parent.id)?.cost).toEqual(
      calculatedCost(sum),
    )
    const changed = { ...children[0]!, fx: { ...parent.fx, rate: '1399' } }
    expect(() =>
      evaluateCostLedger(
        { ...boundary, fxPolicyRevisionId: id(888) },
        { ...ledger, lines: [parent, ...ledger.lines.slice(1), changed, children[1]!] },
      ),
    ).toThrow()
  })
  it('포함 여부가 미확인인 부모를 분해해도 완전한 합계로 바꾸지 않는다', () => {
    const { boundary, ledger } = fixture()
    const parent = {
      ...ledger.lines[0]!,
      inclusion: 'unresolved' as const,
      originalAmount: calculatedCost(money('100')),
    }
    const child = {
      ...parent,
      id: id(890),
      entityId: id(1890),
      sourceLineKey: 'uncertain-parent',
      inclusion: 'allocation_decomposition' as const,
      includedInLineId: parent.entityId,
    }
    const result = evaluateCostLedger(
      {
        ...boundary,
        expectedInputs: boundary.expectedInputs.map((input) => ({ ...input, required: false })),
      },
      { ...ledger, lines: [parent, ...ledger.lines.slice(1), child] },
    )
    expect(result.total.status).toBe('unknown')
    for (const inclusion of ['excluded', 'included_in_other'] as const)
      expect(() =>
        evaluateCostLedger(boundary, {
          ...ledger,
          lines: [{ ...parent, inclusion }, ...ledger.lines.slice(1), child],
        }),
      ).toThrow()
  })
  it('연간 원금 분해는 월 합계와 연간 합계·행 순서가 모두 일치한다', () => {
    const { boundary, ledger } = fixture()
    const parent = {
      ...ledger.lines[0]!,
      originalAmount: calculatedCost(money('100')),
      servicePeriod: {
        start: '2026-01-01T00:00:00Z',
        end: '2027-01-01T00:00:00Z',
        timeZone: 'UTC',
      },
      recognitionPolicy: 'equal_months' as const,
    }
    const children = [33, 33, 34].map((value, index) => ({
      ...parent,
      id: id(850 + index),
      entityId: id(1850 + index),
      sourceLineKey: `annual-${index}`,
      inclusion: 'allocation_decomposition' as const,
      includedInLineId: parent.entityId,
      originalAmount: calculatedCost(money(String(value))),
    }))
    const totals = new Map<string, Money>()
    const lines = [parent, ...ledger.lines.slice(1), ...children]
    for (let month = 1; month <= 12; month++) {
      const start = new Date(Date.UTC(2026, month - 1, 1)).toISOString(),
        end = new Date(Date.UTC(2026, month, 1)).toISOString()
      const monthly = { ...boundary, period: { start, end, timeZone: 'UTC' } }
      const result = evaluateCostLedger(monthly, { ...ledger, lines })
      const reverse = evaluateCostLedger(monthly, { ...ledger, lines: [...lines].reverse() })
      for (const child of children) {
        const cost = result.rows.find((row) => row.lineRevisionId === child.id)!.cost
        expect(reverse.rows.find((row) => row.lineRevisionId === child.id)?.cost).toEqual(cost)
        if (cost.status === 'calculated')
          totals.set(child.id, (totals.get(child.id) ?? money('0')).plus(cost.value))
      }
    }
    const annual = evaluateCostLedger(
      { ...boundary, period: parent.servicePeriod },
      { ...ledger, lines },
    )
    for (const child of children) {
      expect(totals.get(child.id)?.equals(child.originalAmount.value)).toBe(true)
      expect(annual.rows.find((row) => row.lineRevisionId === child.id)?.cost).toEqual(
        child.originalAmount,
      )
    }
  })
  it('상계 원금 0의 양수 청구·음수 크레딧 분해를 누적 보존한다', () => {
    const { boundary, ledger } = fixture()
    const parent = {
      ...ledger.lines[0]!,
      chargeType: 'adjustment' as const,
      originalAmount: calculatedCost(money('0')),
      servicePeriod: { ...boundary.period, end: '2027-01-01T00:00:00Z' },
      recognitionPolicy: 'equal_months' as const,
    }
    const children = [100, -100].map((value, index) => ({
      ...parent,
      id: id(860 + index),
      entityId: id(1860 + index),
      sourceLineKey: `offset-${index}`,
      chargeType: index === 0 ? ('charge' as const) : ('credit' as const),
      inclusion: 'allocation_decomposition' as const,
      includedInLineId: parent.entityId,
      originalAmount: calculatedCost(money(String(value))),
    }))
    const result = evaluateCostLedger(boundary, {
      ...ledger,
      lines: [parent, ...ledger.lines.slice(1), ...children],
    })
    expect(
      result.rows
        .filter((row) => children.some((child) => child.id === row.lineRevisionId))
        .reduce(
          (sum, row) => (row.cost.status === 'calculated' ? sum.plus(row.cost.value) : sum),
          money('0'),
        )
        .isZero(),
    ).toBe(true)
  })
  it('미확인 분해도 확인된 부분합이 원금 보존을 이미 넘으면 거부한다', () => {
    const { boundary, ledger } = fixture()
    const parent = { ...ledger.lines[0]!, originalAmount: calculatedCost(money('100')) }
    const children = [
      calculatedCost(money('101')),
      unknownCost('SOURCE_MISSING', ['split.amount']),
    ].map((value, index) => ({
      ...parent,
      id: id(870 + index),
      entityId: id(1870 + index),
      sourceLineKey: `over-${index}`,
      inclusion: 'allocation_decomposition' as const,
      includedInLineId: parent.entityId,
      originalAmount: value,
    }))
    expect(() =>
      evaluateCostLedger(boundary, {
        ...ledger,
        lines: [parent, ...ledger.lines.slice(1), ...children],
      }),
    ).toThrow()
    const unknownParent = {
      ...parent,
      originalAmount: unknownCost('PARENT_MISSING', ['parent.amount']),
    }
    const knownChildren = children.map((child, index) => ({
      ...child,
      originalAmount: calculatedCost(money(index === 0 ? '60' : '40')),
    }))
    const result = evaluateCostLedger(boundary, {
      ...ledger,
      lines: [unknownParent, ...ledger.lines.slice(1), ...knownChildren],
    })
    expect(result.total.status).toBe('unknown')
    expect(amountOf(result)).toBe('42500100')
  })
  it('분해가 없는 제외 행은 확인하지 않은 환산값 때문에 채택하지 않는다', () => {
    const { boundary, ledger } = fixture()
    const line = {
      ...ledger.lines[0]!,
      inclusion: 'excluded' as const,
      originalAmount: calculatedCost(Money.of(Decimal.ONE, 'USD')),
    }
    const result = evaluateCostLedger(boundary, {
      ...ledger,
      lines: [line, ...ledger.lines.slice(1)],
    })
    expect(result.rows[0]?.cost.status).toBe('not_applicable')
  })
  it('실제 입력한 선택 비용을 분류 누락으로 바꾸지 않는다', () => {
    const { boundary, ledger } = fixture()
    const result = evaluateCostLedger(
      {
        ...boundary,
        expectedInputs: boundary.expectedInputs.map((input) => ({ ...input, required: false })),
      },
      ledger,
    )
    expect(result.total.status).toBe('calculated')
    expect(result.completeness).toMatchObject({ status: 'complete', requiredCount: 0 })
  })
  it('중첩 분해는 매월 부모와 같고 전체 기간에는 각 자식 원금을 보존한다', () => {
    const { boundary, ledger } = fixture()
    const parent = {
      ...ledger.lines[0]!,
      originalAmount: calculatedCost(money('100')),
      servicePeriod: { ...boundary.period, end: '2027-01-01T00:00:00Z' },
      recognitionPolicy: 'equal_months' as const,
    }
    const children = [50, 50].map((amount, index) => ({
      ...parent,
      id: id(800 + index),
      entityId: id(1800 + index),
      sourceLineKey: `monthly-${index}`,
      inclusion: 'allocation_decomposition' as const,
      includedInLineId: parent.entityId,
      originalAmount: calculatedCost(money(String(amount))),
    }))
    const grandchildren = [25, 25].map((amount, index) => ({
      ...children[0]!,
      id: id(810 + index),
      entityId: id(1810 + index),
      sourceLineKey: `nested-${index}`,
      includedInLineId: children[0]!.entityId,
      originalAmount: calculatedCost(money(String(amount))),
    }))
    const lines = [parent, ...ledger.lines.slice(1), ...children, ...grandchildren]
    const accumulated = new Map<string, Money>()
    for (const month of [10, 11, 12]) {
      const start = `2026-${month}-01T00:00:00Z`
      const end = month === 12 ? '2027-01-01T00:00:00Z' : `2026-${month + 1}-01T00:00:00Z`
      const result = evaluateCostLedger(
        { ...boundary, period: { ...boundary.period, start, end } },
        { ...ledger, lines },
      )
      const parentRow = result.rows.find((row) => row.lineRevisionId === parent.id)!
      const leafRows = result.rows.filter((row) =>
        [children[1]!, ...grandchildren].some((line) => line.id === row.lineRevisionId),
      )
      const sum = leafRows.reduce(
        (value, row) => (row.cost.status === 'calculated' ? value.plus(row.cost.value) : value),
        money('0'),
      )
      expect(parentRow.cost.status === 'calculated' && parentRow.cost.value.equals(sum)).toBe(true)
      for (const row of result.rows)
        if (row.cost.status === 'calculated')
          accumulated.set(
            row.lineRevisionId,
            (accumulated.get(row.lineRevisionId) ?? money('0')).plus(row.cost.value),
          )
    }
    for (const child of [...children, ...grandchildren])
      expect(accumulated.get(child.id)?.equals(child.originalAmount.value)).toBe(true)
  })
  it('알 수 없는 분해 금액을 부모와 형제의 차액으로 역산하지 않는다', () => {
    const { boundary, ledger } = fixture()
    const parent = { ...ledger.lines[0]!, originalAmount: calculatedCost(money('100')) }
    const children = [
      calculatedCost(money('60')),
      unknownCost('SOURCE_MISSING', ['split.amount']),
    ].map((value, index) => ({
      ...parent,
      id: id(820 + index),
      entityId: id(1820 + index),
      sourceLineKey: `unknown-${index}`,
      inclusion: 'allocation_decomposition' as const,
      includedInLineId: parent.entityId,
      originalAmount: value,
    }))
    const result = evaluateCostLedger(boundary, {
      ...ledger,
      lines: [parent, ...ledger.lines.slice(1), ...children],
    })
    expect(result.total.status).toBe('unknown')
    expect(amountOf(result)).toBe('42500060')
    expect(result.rows.find((row) => row.lineRevisionId === children[1]!.id)?.cost).toMatchObject({
      status: 'unknown',
    })
  })
  it('원금 분해가 달력 기간·현금일·환산 정책을 바꾸면 거부한다', () => {
    const { boundary, ledger } = fixture()
    const parent = { ...ledger.lines[0]!, originalAmount: calculatedCost(money('100')) }
    const children = [60, 40].map((value, index) => ({
      ...parent,
      id: id(830 + index),
      entityId: id(1830 + index),
      sourceLineKey: `metadata-${index}`,
      inclusion: 'allocation_decomposition' as const,
      includedInLineId: parent.entityId,
      originalAmount: calculatedCost(money(String(value))),
    }))
    for (const change of [
      { cashDate: '2026-10-02T00:00:00Z' },
      { recognitionPolicy: 'calendar_days' as const },
      { servicePeriod: { ...parent.servicePeriod, end: '2026-12-01T00:00:00Z' } },
      { fx: { revisionId: id(880), fromCurrency: 'KRW', toCurrency: 'KRW', rate: '1' } },
    ])
      expect(() =>
        evaluateCostLedger(boundary, {
          ...ledger,
          lines: [parent, ...ledger.lines.slice(1), children[0]!, { ...children[1]!, ...change }],
        }),
      ).toThrow()
  })
  it('음수 환불의 월 분해도 전체 기간 원금을 보존한다', () => {
    const { boundary, ledger } = fixture()
    const parent = {
      ...ledger.lines[0]!,
      chargeType: 'refund' as const,
      originalAmount: calculatedCost(money('-100')),
      servicePeriod: { ...boundary.period, end: '2027-01-01T00:00:00Z' },
      recognitionPolicy: 'equal_months' as const,
    }
    const children = [-50, -50].map((value, index) => ({
      ...parent,
      id: id(840 + index),
      entityId: id(1840 + index),
      sourceLineKey: `refund-${index}`,
      inclusion: 'allocation_decomposition' as const,
      includedInLineId: parent.entityId,
      originalAmount: calculatedCost(money(String(value))),
    }))
    const result = evaluateCostLedger(boundary, {
      ...ledger,
      lines: [parent, ...ledger.lines.slice(1), ...children],
    })
    expect(
      result.rows
        .filter((row) => children.some((line) => line.id === row.lineRevisionId))
        .reduce(
          (sum, row) => (row.cost.status === 'calculated' ? sum.plus(row.cost.value) : sum),
          money('0'),
        )
        .amount.toString(),
    ).toBe('-33.333333333333')
    const totals = new Map<string, Money>()
    for (let month = 10; month <= 12; month++) {
      const monthly = evaluateCostLedger(
        {
          ...boundary,
          period: {
            start: new Date(Date.UTC(2026, month - 1, 1)).toISOString(),
            end: new Date(Date.UTC(2026, month, 1)).toISOString(),
            timeZone: 'UTC',
          },
        },
        { ...ledger, lines: [parent, ...ledger.lines.slice(1), ...children] },
      )
      for (const child of children) {
        const cost = monthly.rows.find((row) => row.lineRevisionId === child.id)!.cost
        if (cost.status === 'calculated')
          totals.set(child.id, (totals.get(child.id) ?? money('0')).plus(cost.value))
      }
    }
    for (const child of children)
      expect(totals.get(child.id)?.equals(child.originalAmount.value)).toBe(true)
  })
  it('허용한 만 개 행의 역순 포함 관계를 재귀 스택 없이 검사한다', () => {
    const source = fixture().ledger.lines[0]!
    const lines = Array.from({ length: 10000 }, (_, index) => ({
      ...source,
      id: id(10000 + index),
      entityId: id(30000 + index),
      includedInLineId: index === 0 ? null : id(29999 + index),
      inclusion: index === 0 ? ('separate' as const) : ('allocation_decomposition' as const),
    })).reverse()
    expect(() => costInclusionGraph(lines)).not.toThrow()
  })
  it('월 인식의 최소 소수 잔액 때문에 유효한 원금 분해를 거부하지 않는다', () => {
    const { boundary, ledger } = fixture()
    const parent = {
      ...ledger.lines[0]!,
      originalAmount: calculatedCost(money('100')),
      servicePeriod: { ...boundary.period, end: '2027-01-01T00:00:00Z' },
      recognitionPolicy: 'equal_months' as const,
    }
    const children = [50, 50].map((amount, index) => ({
      ...parent,
      id: id(750 + index),
      entityId: id(1750 + index),
      sourceLineKey: `third-${index}`,
      inclusion: 'allocation_decomposition' as const,
      includedInLineId: parent.entityId,
      originalAmount: calculatedCost(money(String(amount))),
    }))
    const evaluated = evaluateCostLedger(boundary, {
      ...ledger,
      lines: [parent, ...ledger.lines.slice(1), ...children],
    })
    const portions = evaluated.rows.filter((row) =>
      children.some((child) => child.id === row.lineRevisionId),
    )
    const total = portions.reduce(
      (sum, row) => (row.cost.status === 'calculated' ? sum.plus(row.cost.value) : sum),
      money('0'),
    )
    expect(total.amount.toString()).toBe('33.333333333333')
  })
  it('원금 100의 원가 80·세금 20 분해를 검증한 뒤 세금을 제외한다', () => {
    const { boundary, ledger } = fixture()
    const parent = { ...ledger.lines[0]!, originalAmount: calculatedCost(money('100')) }
    const children = [80, 20].map((amount, index) => ({
      ...parent,
      id: id(760 + index),
      entityId: id(1760 + index),
      sourceLineKey: `tax-${index}`,
      chargeType: index === 1 ? ('tax' as const) : ('charge' as const),
      inclusion: 'allocation_decomposition' as const,
      includedInLineId: parent.entityId,
      originalAmount: calculatedCost(money(String(amount))),
    }))
    const evaluated = evaluateCostLedger(
      { ...boundary, taxPolicy: 'exclude' },
      { ...ledger, lines: [parent, ...ledger.lines.slice(1), ...children] },
    )
    expect(amountOf(evaluated)).toBe('42500080')
  })
  it('명시적 분해의 자식이 부모를 대체하고 원금보다 크거나 작으면 거부한다', () => {
    const { boundary, ledger } = fixture()
    const parent = ledger.lines[0]!
    const children = [5000000, 7000000].map((amount, index) => ({
      ...parent,
      id: id(700 + index),
      entityId: id(1700 + index),
      sourceLineKey: `split-${index}`,
      inclusion: 'allocation_decomposition' as const,
      includedInLineId: parent.entityId,
      originalAmount: calculatedCost(money(String(amount))),
    }))
    expect(
      amountOf(evaluateCostLedger(boundary, { ...ledger, lines: [...ledger.lines, ...children] })),
    ).toBe('54500000')
    expect(() =>
      evaluateCostLedger(boundary, { ...ledger, lines: [...ledger.lines, children[0]!] }),
    ).toThrow()
    expect(
      evaluateCostLedger(boundary, { ...ledger, lines: [...ledger.lines, ...children] }).rows.find(
        (row) => row.lineRevisionId === parent.id,
      )?.includedInTotal,
    ).toBe(false)
  })
  it('같은 원천 행과 다른 조직·자료 모드의 내부 행을 거부한다', () => {
    const { boundary, ledger } = fixture()
    for (const change of [
      { organizationId: id(900) },
      { dataMode: 'customer' as const },
      { sourceLineKey: ledger.lines[1]!.sourceLineKey },
    ]) {
      expect(() =>
        evaluateCostLedger(boundary, {
          ...ledger,
          lines: [{ ...ledger.lines[0]!, ...change }, ...ledger.lines.slice(1)],
        }),
      ).toThrow()
    }
  })
  it('음수 환불은 순비용에 반영하되 보장 절감이나 투자 순위를 생성하지 않는다', () => {
    const { boundary, ledger } = fixture()
    const source = ledger.lines[0]!
    const refund = {
      ...source,
      id: id(705),
      entityId: id(1705),
      sourceLineKey: 'refund',
      economicEventId: id(2705),
      chargeType: 'refund' as const,
      originalAmount: calculatedCost(money('-55000000')),
    }
    const result = evaluateCostLedger(boundary, { ...ledger, lines: [...ledger.lines, refund] })
    expect(amountOf(result)).toBe('-500000')
    expect(result.claimEligibility.realizedSavings).toBe(false)
  })
  it('가격 단위 분모를 반영하고 수량·단가와 원금 불일치를 거부한다', () => {
    const { boundary, ledger } = fixture()
    const line = {
      ...ledger.lines[0]!,
      quantity: { value: '2000000', unit: 'token' },
      rate: money('6000000'),
      rateUnitQuantity: '1000000',
    }
    expect(
      amountOf(
        evaluateCostLedger(boundary, { ...ledger, lines: [line, ...ledger.lines.slice(1)] }),
      ),
    ).toBe('54500000')
    expect(() =>
      evaluateCostLedger(boundary, {
        ...ledger,
        lines: [{ ...line, rateUnitQuantity: '1000' }, ...ledger.lines.slice(1)],
      }),
    ).toThrow()
  })
  it('현금 8,200만 원과 월 기간 원가 5,450만 원을 같은 사건에서 따로 계산한다', () => {
    const { boundary, ledger } = fixture()
    expect(amountOf(evaluateCostLedger(boundary, ledger))).toBe('54500000')
    expect(
      amountOf(evaluateCostLedger({ ...boundary, recognitionBasis: 'nominal_cash' }, ledger)),
    ).toBe('82000000')
    expect(evaluateCostLedger(boundary, ledger).completeness).toMatchObject({
      status: 'complete',
      requiredCount: 11,
      resolvedCount: 11,
    })
  })
  it('교육비 미입수는 알려진 부분합 5,400만 원이며 전체 합계와 0원으로 바꾸지 않는다', () => {
    const { boundary, ledger } = fixture()
    const changed = {
      ...ledger,
      lines: ledger.lines.map((line) =>
        line.sourceLineKey === 'training'
          ? { ...line, originalAmount: unknownCost('TRAINING_AMOUNT_MISSING', ['training.amount']) }
          : line,
      ),
    }
    const result = evaluateCostLedger(boundary, changed)
    expect(result.total.status).toBe('unknown')
    expect(amountOf(result)).toBe('54000000')
    expect(result.completeness).toMatchObject({
      status: 'partial',
      requiredCount: 11,
      resolvedCount: 10,
    })
  })
  it('포함 관계의 부모 누락·순환·부모와 같은 경제적 사건의 별도 합산을 거부한다', () => {
    const { boundary, ledger } = fixture()
    const detail = ledger.lines.at(-1)!
    for (const changed of [
      { ...detail, includedInLineId: id(999) },
      { ...detail, includedInLineId: detail.entityId },
      {
        ...detail,
        inclusion: 'separate' as const,
        includedInLineId: null,
        originalAmount: calculatedCost(money('100')),
      },
    ])
      expect(() =>
        evaluateCostLedger(boundary, { ...ledger, lines: [...ledger.lines.slice(0, -1), changed] }),
      ).toThrow()
  })
  it('필수 행을 삭제하거나 포함 여부를 모른다고 하면 완전 합계로 표시하지 않는다', () => {
    const { boundary, ledger } = fixture()
    expect(
      evaluateCostLedger(boundary, {
        ...ledger,
        lines: ledger.lines.filter((line) => line.sourceLineKey !== 'labor'),
      }).total.status,
    ).toBe('unknown')
    expect(
      evaluateCostLedger(boundary, {
        ...ledger,
        lines: ledger.lines.map((line) =>
          line.sourceLineKey === 'labor' ? { ...line, inclusion: 'unresolved' as const } : line,
        ),
      }).total.status,
    ).toBe('unknown')
  })
  it('태그·표시 행 순서는 합계에 영향을 주지 않는다', () => {
    const { boundary, ledger } = fixture()
    expect(
      amountOf(
        evaluateCostLedger(boundary, {
          ...ledger,
          lines: [...ledger.lines].reverse().map((line) => ({ ...line, tags: ['보안', '중요'] })),
        }),
      ),
    ).toBe('54500000')
  })
  it('양수 charge의 음수 입력과 환산 근거 없는 다른 통화를 거부한다', () => {
    const { boundary, ledger } = fixture()
    expect(() =>
      evaluateCostLedger(boundary, {
        ...ledger,
        lines: [
          { ...ledger.lines[0]!, originalAmount: calculatedCost(money('-1')) },
          ...ledger.lines.slice(1),
        ],
      }),
    ).toThrow()
    expect(() =>
      evaluateCostLedger(boundary, {
        ...ledger,
        lines: [
          { ...ledger.lines[0]!, originalAmount: calculatedCost(Money.of(Decimal.ONE, 'USD')) },
          ...ledger.lines.slice(1),
        ],
      }),
    ).toThrow()
  })
})
