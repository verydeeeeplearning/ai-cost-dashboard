import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { CurrentPortfolioEvaluationDocument } from '@/application/enterprise/dtos/portfolio-evaluation'
import { PortfolioResultDetail } from '@/presentation/enterprise/portfolio-result-detail'
import { decisionPortfolioUiFixture } from '../../../support/decision-portfolio-ui'

/** 표시용 합성 DTO 사례이며 서버 계산·고정 저장의 유효성을 검증하지 않습니다. */
function displayDocument(
  result: Partial<CurrentPortfolioEvaluationDocument['result']> = {},
): CurrentPortfolioEvaluationDocument {
  const document = decisionPortfolioUiFixture().evaluation!.document
  if (document.version !== 2) throw new Error('현재 조합 평가 형식의 fixture가 필요합니다.')
  return { ...document, result: { ...document.result, ...result } }
}

/** 접힌 원문 자체는 보존하고, 처음 읽는 업무 본문만 별도로 검사합니다. */
function businessText(root: HTMLElement) {
  const copy = root.cloneNode(true) as HTMLElement
  for (const details of copy.querySelectorAll('details:not([open])')) {
    const summary = details.querySelector('summary')
    details.replaceChildren(...(summary ? [summary.cloneNode(true)] : []))
  }
  return copy.textContent ?? ''
}

function expectClosedRaw(root: HTMLElement, value: string) {
  const codes = Array.from(root.querySelectorAll('code')).filter(
    (code) => code.textContent === value,
  )
  expect(codes.length).toBeGreaterThan(0)
  for (const code of codes) {
    const details = code.closest('details')
    expect(details).not.toBeNull()
    expect(details!.open).toBe(false)
    expect(code).not.toBeVisible()
  }
  return codes
}

describe('고정 조합 제약의 여러 판정', () => {
  it('같은 후보의 비용·품질 판정을 모두 유지하며 중복 React key를 만들지 않습니다', () => {
    const document = decisionPortfolioUiFixture().evaluation!.document
    if (document.version !== 2) throw new Error('현재 조합 평가 형식의 fixture가 필요합니다.')
    const id = document.result.inputManifest.choices[0]!.id
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      render(
        <PortfolioResultDetail
          document={{
            ...document,
            result: {
              ...document.result,
              constraints: [
                { id, status: 'unknown', reasonCode: 'COST_BOUNDARY_UNCONFIRMED' },
                { id, status: 'unknown', reasonCode: 'QUALITY_REQUIREMENT_UNCONFIRMED' },
              ],
            },
          }}
        />,
      )
      const table = screen.getByRole('table', { name: '고정 조합 제약' })
      expect(within(table).getAllByRole('row')).toHaveLength(3)
      expect(table).toHaveTextContent('COST_BOUNDARY_UNCONFIRMED')
      expect(table).toHaveTextContent('QUALITY_REQUIREMENT_UNCONFIRMED')
      expect(errors.mock.calls.flatMap((args) => args.map(String)).join(' ')).not.toMatch(
        /same key/i,
      )
    } finally {
      errors.mockRestore()
    }
  })
})

describe('S 조합 결과의 업무 설명과 접힌 원문', () => {
  it.each([
    ['unknown', '미확인', 'unknown', '비용 범위 미확인'],
    ['feasible', '조건 충족', 'full_tca', '전체원가(TCA) 범위'],
    ['violated', '조건 위반', 'direct_only', '직접비 범위'],
  ] as const)(
    '%s 판정을 %s로 설명하고 비용 범위와 승인을 구분합니다',
    (status, statusLabel, costScope, scopeLabel) => {
      const base = displayDocument()
      const document = displayDocument({
        status,
        costScope,
        constraints: [{ id: base.result.inputManifest.choices[0]!.id, status, reasonCode: null }],
        humanMinutesByRole: {},
      })
      const before = structuredClone(document)
      render(<PortfolioResultDetail document={document} />)
      const result = screen.getByRole('region', { name: '고정 서버 조합 결과' })
      const statusLabels = within(result).getAllByText(statusLabel, { exact: true })
      expect(statusLabels).toHaveLength(2)
      for (const label of statusLabels) expect(label).toBeVisible()
      expect(within(result).getByText(scopeLabel, { exact: true })).toBeVisible()
      expect(businessText(result)).not.toMatch(
        /\b(?:unknown|feasible|violated|full_tca|direct_only)\b/,
      )
      expect(businessText(result)).toContain('선택과 승인·예산은 별도입니다.')
      expect(businessText(result)).not.toMatch(/승인 완료|지급 완료|최적 조합 확정/)
      expectClosedRaw(result, status)
      expectClosedRaw(result, costScope)
      expect(result).toHaveTextContent(document.fingerprint)
      expect(document).toEqual(before)
    },
  )

  it('전체원가 범위여도 미산정 금액은 확정하지 않으며 고정 비용 근거 부족을 설명합니다', () => {
    const base = displayDocument()
    const document = displayDocument({
      status: 'unknown',
      costScope: 'full_tca',
      costs: {
        ...base.result.costs,
        cash: {
          status: 'unknown',
          reasonCode: 'COST_SCOPE_UNCONFIRMED',
          missingFields: ['cash'],
          knownPartial: { amount: '125.50', currency: 'KRW' },
        },
      },
    })
    const before = structuredClone(document)
    render(<PortfolioResultDetail document={document} />)
    const result = screen.getByRole('region', { name: '고정 서버 조합 결과' })
    expect(within(result).getByText('전체원가(TCA) 범위', { exact: true })).toBeVisible()
    const row = within(screen.getByRole('table', { name: '고정 조합 비용' }))
      .getByRole('rowheader', { name: '현금 지출' })
      .closest('tr')!
    expect(businessText(row)).toContain('미산정')
    expect(businessText(row)).toContain('확인 부분 125.50 KRW')
    expect(
      within(row).getByText(
        '이 비용 기준에 필요한 고정 비용 근거가 모두 확인되지 않아 전체 금액을 확정할 수 없습니다.',
        { exact: true },
      ),
    ).toBeVisible()
    expect(businessText(row)).not.toContain('COST_SCOPE_UNCONFIRMED')
    expect(businessText(row)).not.toMatch(/(?:^|\s)0(?:\.0+)? KRW/)
    expectClosedRaw(row, 'COST_SCOPE_UNCONFIRMED')
    expect(document).toEqual(before)
  })

  it('미등록 사유와 사유 없음은 조건 충족을 만들지 않고 원문 제약 ID를 보존합니다', () => {
    const base = displayDocument()
    const id = base.result.inputManifest.choices[0]!.id
    const document = displayDocument({
      status: 'unknown',
      constraints: [
        { id, status: 'unknown', reasonCode: 'FUTURE_UNCONFIRMED_REASON' },
        { id, status: 'unknown', reasonCode: null },
      ],
    })
    const before = structuredClone(document)
    render(<PortfolioResultDetail document={document} />)
    const table = screen.getByRole('table', { name: '고정 조합 제약' })
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(2)
    expect(
      within(rows[0]!).getByText('확인할 조건이 남아 있습니다. 원문 근거를 확인하세요.', {
        exact: true,
      }),
    ).toBeVisible()
    expect(
      within(rows[1]!).getByText('별도 사유가 제공되지 않았습니다', { exact: true }),
    ).toBeVisible()
    for (const row of rows) {
      expect(within(row).getByText('미확인', { exact: true })).toBeVisible()
      expect(businessText(row)).not.toContain('조건 충족')
      expect(businessText(row)).not.toContain(id)
      expectClosedRaw(row, id)
    }
    expectClosedRaw(rows[0]!, 'FUTURE_UNCONFIRMED_REASON')
    expectClosedRaw(rows[1]!, 'null')
    expect(businessText(rows[0]!)).not.toContain('FUTURE_UNCONFIRMED_REASON')
    expect(document).toEqual(before)
  })

  it('기본으로 접힌 원문을 열면 상태·비용 범위·사유·제약 ID를 정확히 확인합니다', async () => {
    const base = displayDocument()
    const id = base.result.inputManifest.choices[0]!.id
    const document = displayDocument({
      status: 'unknown',
      costScope: 'unknown',
      constraints: [{ id, status: 'unknown', reasonCode: 'COST_SCOPE_UNCONFIRMED' }],
    })
    const before = structuredClone(document)
    render(<PortfolioResultDetail document={document} />)
    const result = screen.getByRole('region', { name: '고정 서버 조합 결과' })
    const originals = ['unknown', 'COST_SCOPE_UNCONFIRMED', id].flatMap((value) =>
      expectClosedRaw(result, value),
    )
    const details = new Set(originals.map((code) => code.closest('details')!))
    const user = userEvent.setup()
    for (const detail of details) {
      const summary = detail.querySelector('summary')!
      expect(summary).not.toBeNull()
      expect(summary).toBeVisible()
      await user.click(summary)
      expect(detail.open).toBe(true)
    }
    for (const original of originals) expect(original).toBeVisible()
    expect(result).toHaveTextContent(document.fingerprint)
    expect(document).toEqual(before)
  })

  it('계산값과 부분 금액의 0·음수·통화·소수를 보존하고 미산정을 전체 0으로 바꾸지 않습니다', () => {
    const document = displayDocument({
      costScope: 'full_tca',
      costs: {
        cash: { status: 'calculated', value: { amount: '1000.2500', currency: 'KRW' } },
        period_cost: {
          status: 'unknown',
          reasonCode: 'COST_BOUNDARY_UNCONFIRMED',
          missingFields: ['period_cost'],
          knownPartial: { amount: '0.0000', currency: 'USD' },
        },
        commitment: {
          status: 'unknown',
          reasonCode: 'COST_BOUNDARY_UNCONFIRMED',
          missingFields: ['commitment'],
          knownPartial: { amount: '-12.3400', currency: 'EUR' },
        },
        incremental: {
          status: 'unknown',
          reasonCode: 'COST_SCOPE_UNCONFIRMED',
          missingFields: ['incremental'],
        },
        avoidable: { status: 'not_applicable', reasonCode: 'FUTURE_NOT_APPLICABLE_REASON' },
      },
    })
    const before = structuredClone(document)
    render(<PortfolioResultDetail document={document} />)
    const table = screen.getByRole('table', { name: '고정 조합 비용' })
    const rowFor = (label: string) =>
      within(table).getByRole('rowheader', { name: label }).closest('tr')!
    expect(businessText(rowFor('현금 지출'))).toContain('1,000.2500 KRW')
    expect(businessText(rowFor('기간 원가'))).toContain('미산정')
    expect(businessText(rowFor('기간 원가'))).toContain('확인 부분 0.0000 USD')
    expect(businessText(rowFor('잔여 의무'))).toContain('미산정')
    expect(businessText(rowFor('잔여 의무'))).toContain('확인 부분 -12.3400 EUR')
    expect(businessText(rowFor('증분 비용'))).toContain('미산정')
    expect(businessText(rowFor('증분 비용'))).not.toMatch(/(?:^|\s)0(?:\.0+)? KRW/)
    expect(businessText(rowFor('회피 가능 비용'))).toContain('해당 없음')
    expectClosedRaw(rowFor('회피 가능 비용'), 'FUTURE_NOT_APPLICABLE_REASON')
    expect(document).toEqual(before)
    cleanup()
    const largeDocument = displayDocument({
      costs: {
        ...document.result.costs,
        cash: {
          status: 'calculated',
          value: { amount: '9007199254740994.2500', currency: 'KRW' },
        },
      },
    })
    const largeBefore = structuredClone(largeDocument)
    render(<PortfolioResultDetail document={largeDocument} />)
    const largeRow = within(screen.getByRole('table', { name: '고정 조합 비용' }))
      .getByRole('rowheader', { name: '현금 지출' })
      .closest('tr')!
    expect(businessText(largeRow)).toContain('9,007,199,254,740,994.2500 KRW')
    expect(largeDocument).toEqual(largeBefore)
  })

  it.each([
    [true, '예시 입력에 의존합니다'],
    [false, '원 평가에 예시 입력 의존 표시가 없습니다'],
  ] as const)(
    '예시 입력 의존 %s를 고객 실측으로 번역하지 않습니다',
    (syntheticDependency, label) => {
      const document = displayDocument({ syntheticDependency })
      const before = structuredClone(document)
      render(<PortfolioResultDetail document={document} />)
      const result = screen.getByRole('region', { name: '고정 서버 조합 결과' })
      expect(within(result).getByText(label, { exact: true })).toBeVisible()
      expect(businessText(result)).not.toMatch(/고객 실측 완료|고객 검증 완료|실현 ROI 확정/)
      expectClosedRaw(result, String(syntheticDependency))
      expect(document).toEqual(before)
    },
  )

  it('미리보기에서도 같은 설명과 원문을 유지하며 고정 저장으로 표시하지 않습니다', () => {
    const document = displayDocument({
      status: 'unknown',
      costScope: 'direct_only',
      constraints: [],
      humanMinutesByRole: {},
    })
    const before = structuredClone(document)
    render(<PortfolioResultDetail document={document} preview />)
    const result = screen.getByRole('region', { name: '저장 전 서버 조합 결과' })
    expect(within(result).getByText('미확인', { exact: true })).toBeVisible()
    expect(within(result).getByText('직접비 범위', { exact: true })).toBeVisible()
    expect(within(result).getByRole('table', { name: '조합 미리보기 비용' })).toBeVisible()
    expect(within(result).getByRole('table', { name: '조합 미리보기 제약' })).toBeVisible()
    expectClosedRaw(result, 'direct_only')
    expect(result).toHaveTextContent(document.fingerprint)
    expect(document).toEqual(before)
  })
})
