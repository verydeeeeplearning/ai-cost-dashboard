import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { ServerReadableState } from '@/presentation/enterprise/server-readable-state'
import { CostValueCell } from '@/presentation/components/cost-value-cell'
import type { EnterpriseCostValueDto } from '@/application/enterprise/dtos/context'
import {
  InvestmentFieldsEditor,
  type InvestmentDraft,
} from '@/presentation/enterprise/investment-fields-editor'
import { decisionPeriod } from '../../domain/enterprise/decision-fixtures'

describe('S 화면의 업무·계약·비용 상태 설명', () => {
  it('실제 계약 초안 편집기에서도 가정 설명과 기술 원문을 구분하고 통화·기간을 보존합니다', () => {
    const draft: InvestmentDraft = {
      name: '서비스 사용 가정',
      counterparty: '가상 공급자',
      status: 'hypothesis',
      currency: 'KRW',
      effectivePeriod: decisionPeriod,
      publicPriceReleaseId: 'public-prices-v1',
      executedAt: null,
      renewalNoticeAt: null,
      renewalNoticeTimeZone: null,
      termination: 'unknown',
      recognitionPolicyRevisionId: null,
      paymentEvents: [],
      evidence: [
        {
          scope: 'public',
          dataType: 'official_price',
          revisionId: 'prices-v1',
          applicabilityRevisionId: 'plan-v1',
        },
      ],
    }
    const before = structuredClone(draft)
    const { container } = render(
      <InvestmentFieldsEditor draft={draft} busy={false} onChange={() => {}} />,
    )
    expect(screen.getByText('가정 · 계약 체결 아님', { exact: true })).toBeVisible()
    const details = Array.from(container.querySelectorAll('details')).find(
      (node) => node.querySelector('code')?.textContent === 'hypothesis',
    )
    expect(details).toBeDefined()
    expect(details!.open).toBe(false)
    expect(details!.querySelector('summary')?.textContent).toBe('상태 원문')
    expect(container).toHaveTextContent(`KRW · ${decisionPeriod.start} ~ ${decisionPeriod.end}`)
    expect(screen.getByLabelText('계약 시작 시각', { exact: true })).toHaveValue(
      decisionPeriod.start,
    )
    expect(screen.getByLabelText('계약 종료 시각', { exact: true })).toHaveValue(decisionPeriod.end)
    expect(draft).toEqual(before)
  })
  it('제안 업무를 활성 업무와 구분하고 원래 proposed는 기술 상세에 보존합니다', async () => {
    const { container } = render(<ServerReadableState kind="service" value="proposed" />)
    expect(screen.getByText(/제안/)).toBeVisible()
    expect(screen.getByText(/활성화 전/)).toBeVisible()
    const details = container.querySelector('details')!
    expect(details).not.toBeNull()
    expect(details.open).toBe(false)
    expect(details.querySelector('code')?.textContent).toBe('proposed')
    expect(container.querySelector('span')?.textContent).not.toContain('proposed')
    await userEvent.setup().click(within(details).getByText('상태 원문', { exact: true }))
    expect(screen.getByText('proposed', { exact: true })).toBeVisible()
  })

  it.each(['hypothesis', 'quote'] as const)(
    '%s를 계약 체결로 표시하지 않고 원문을 보존합니다',
    (value) => {
      const { container } = render(<ServerReadableState kind="contract" value={value} />)
      expect(screen.getByText(/계약 체결 아님/)).toBeVisible()
      expect(screen.getByText(value === 'hypothesis' ? /가정/ : /견적/)).toBeVisible()
      expect(container.querySelector('details code')?.textContent).toBe(value)
      expect(container.querySelector('span')?.textContent).not.toContain(value)
    },
  )

  it('비용 범위 unknown은 미확인이며 direct_only와 full_tca를 같은 총원가로 합치지 않습니다', () => {
    const { container } = render(
      <>
        <ServerReadableState kind="costCoverage" value="unknown" />
        <ServerReadableState kind="costCoverage" value="direct_only" />
        <ServerReadableState kind="costCoverage" value="full_tca" />
      </>,
    )
    expect(screen.getByText('비용 범위 미확인', { exact: true })).toBeVisible()
    expect(screen.getByText('직접비 범위', { exact: true })).toBeVisible()
    expect(screen.getByText('전체 TCA 범위', { exact: true })).toBeVisible()
    expect(
      Array.from(container.querySelectorAll('details code')).map((code) => code.textContent),
    ).toEqual(['unknown', 'direct_only', 'full_tca'])
  })

  it('설명을 추가해도 실제0·음수·미확인과 부분합의 금액·통화·상태를 바꾸지 않습니다', () => {
    const costs: readonly EnterpriseCostValueDto[] = [
      { status: 'calculated', value: { amount: '0', currency: 'KRW' } },
      { status: 'calculated', value: { amount: '-120000.5', currency: 'USD' } },
      {
        status: 'unknown',
        reasonCode: 'COST_FIELDS_MISSING',
        missingFields: ['human_review'],
        knownPartial: { amount: '12345.678901234567', currency: 'KRW' },
      },
    ]
    const original = structuredClone(costs)
    const before = render(
      <>
        {costs.map((cost, index) => (
          <CostValueCell key={index} cost={cost} />
        ))}
      </>,
    )
    const markup = Array.from(before.container.querySelectorAll('[data-status]')).map(
      (node) => node.outerHTML,
    )
    before.unmount()
    const after = render(
      <>
        <ServerReadableState kind="costCoverage" value="unknown" />
        {costs.map((cost, index) => (
          <CostValueCell key={index} cost={cost} />
        ))}
      </>,
    )
    expect(
      Array.from(after.container.querySelectorAll('[data-status]')).map((node) => node.outerHTML),
    ).toEqual(markup)
    expect(costs).toEqual(original)
    expect(
      Array.from(after.container.querySelectorAll('[data-status]')).map((node) =>
        node.getAttribute('data-status'),
      ),
    ).toEqual(['calculated', 'calculated', 'unknown'])
  })
})
