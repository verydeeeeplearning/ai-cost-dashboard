import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { ActualsSummaryDto } from '@/application/platform/dtos/actuals'
import {
  BudgetActualsScreen,
  type ActualsBaselineOption,
  type BudgetActualsScreenProps,
} from '@/presentation/components/platform/budget-actuals'
import {
  ACTUALS_BASELINE_ID,
  ACTUALS_MAPPING_ID,
  ACTUALS_PROJECT_ID,
  actualsSummary,
  periodActuals,
  periodMapping,
} from '../../../support/actuals'

const BASELINE: ActualsBaselineOption = {
  id: ACTUALS_BASELINE_ID,
  label: '기본안 개정 1 · 승인',
  periods: [
    { periodId: 'Y1', label: '1년차' },
    { periodId: 'Y2', label: '2년차' },
  ],
  calculationCurrency: 'USD',
  displayCurrency: 'KRW',
}

function renderScreen(overrides: Partial<BudgetActualsScreenProps> = {}) {
  const onSelect = vi.fn()
  const onCreatePeriods = vi.fn(async () => undefined)
  render(
    <BudgetActualsScreen
      projectId={ACTUALS_PROJECT_ID}
      projectName="도입 검토"
      baselines={[BASELINE]}
      selection={{
        baselineId: ACTUALS_BASELINE_ID,
        periodMappingId: ACTUALS_MAPPING_ID,
        costKind: 'reported_cost',
      }}
      periodMappings={[periodMapping()]}
      summary={actualsSummary()}
      canCreatePeriods
      onSelect={onSelect}
      onCreatePeriods={onCreatePeriods}
      {...overrides}
    />,
  )
  return { onSelect, onCreatePeriods }
}

describe('예산 대비 실적 화면(2C 7-9, Test 7.25)', () => {
  it('요약에 같은 범위의 예산·실적·차이·증감률·미배분을 표시하고, 기간 표와 내려받기가 같은 선택을 사용한다', () => {
    // Act
    renderScreen()

    // Assert
    const summary = screen.getByRole('region', { name: '실적 요약' })
    expect(within(summary).getByText('$100')).toBeInTheDocument()
    expect(within(summary).getByText('$80')).toBeInTheDocument()
    expect(within(summary).getByText('-$20')).toBeInTheDocument()
    expect(within(summary).getByText('-20%')).toBeInTheDocument()
    expect(within(summary).getByText('USD 5')).toBeInTheDocument()
    expect(
      screen.getByText(/완전한 자료 · 공급업체 보고 비용 · 사용 요금, 크레딧/),
    ).toBeInTheDocument()
    const table = screen.getByRole('table', { name: '기간별 예산 대비 실적' })
    const row = within(table).getByRole('row', { name: /1년차/ })
    expect(within(row).getByText('완료')).toBeInTheDocument()
    expect(within(row).getByText('2026-07-01 ~ 2026-07-31')).toBeInTheDocument()
    const query = `baselineId=${ACTUALS_BASELINE_ID}&periodMappingId=${ACTUALS_MAPPING_ID}&costKind=reported_cost`
    expect(screen.getByRole('link', { name: 'CSV 내려받기' })).toHaveAttribute(
      'href',
      `/api/projects/${ACTUALS_PROJECT_ID}/actuals?${query}&format=csv`,
    )
    expect(screen.getByRole('link', { name: 'JSON 내려받기' })).toHaveAttribute(
      'href',
      `/api/projects/${ACTUALS_PROJECT_ID}/actuals?${query}&format=json`,
    )
  })

  it('자료 없음·일부 자료·기간 중은 0원으로 표시하지 않고 상태와 사유를 표시하며, 합계 차이는 비교할 수 없음으로 표시한다', () => {
    // Arrange
    const summary: ActualsSummaryDto = actualsSummary({
      periods: [
        periodActuals({
          status: 'no_data',
          actuals: [],
          converted: null,
          difference: null,
          changeRate: null,
          reasons: ['NO_DATA'],
        }),
        periodActuals({
          periodId: 'Y2',
          label: '2년차',
          start: '2026-08-01',
          end: '2026-09-01',
          status: 'partial_data',
          converted: '30',
          actuals: [{ currency: 'USD', amount: '30' }],
          difference: null,
          changeRate: null,
          missingDays: 2,
          reasons: ['MISSING_DAYS'],
        }),
      ],
      total: {
        budget: '200',
        converted: '30',
        difference: null,
        changeRate: null,
        reasons: ['NO_DATA', 'MISSING_DAYS'],
      },
      completeness: 'partial',
      unallocated: [],
    })

    // Act
    renderScreen({ summary })

    // Assert
    const table = screen.getByRole('table', { name: '기간별 예산 대비 실적' })
    const empty = within(table).getByRole('row', { name: /1년차/ })
    expect(within(empty).getByText('자료 없음')).toBeInTheDocument()
    expect(within(empty).getByText('확정 실적 없음')).toBeInTheDocument()
    expect(within(empty).queryByText('$0')).not.toBeInTheDocument()
    const partial = within(table).getByRole('row', { name: /2년차/ })
    expect(within(partial).getByText('자료가 없는 날 2일')).toBeInTheDocument()
    const summaryRegion = screen.getByRole('region', { name: '실적 요약' })
    expect(within(summaryRegion).getAllByText('비교할 수 없음').length).toBeGreaterThan(0)
    expect(within(summaryRegion).getByText('미배분 없음')).toBeInTheDocument()
  })

  it('기간 대응이 없으면 Y1을 실제 연도로 바꾸지 않고, 예산 기간마다 날짜를 입력해 비용 범위·예산 금액과 함께 저장한다', async () => {
    // Arrange
    const user = userEvent.setup()
    const { onCreatePeriods } = renderScreen({
      periodMappings: [],
      summary: null,
      selection: {
        baselineId: ACTUALS_BASELINE_ID,
        periodMappingId: null,
        costKind: 'reported_cost',
      },
    })

    // Act
    expect(screen.getByText(/1년차·2년차 같은 예산 기간은 실제 날짜가 아니다/)).toBeInTheDocument()
    await user.type(screen.getByLabelText('1년차 시작일'), '2026-07-01')
    await user.type(screen.getByLabelText('1년차 종료일(제외)'), '2027-07-01')
    await user.type(screen.getByLabelText('2년차 시작일'), '2027-07-01')
    await user.type(screen.getByLabelText('2년차 종료일(제외)'), '2028-07-01')
    await user.click(screen.getByRole('checkbox', { name: '세금' }))
    await user.click(screen.getByRole('radio', { name: '예산의 일부 항목' }))
    await user.selectOptions(screen.getByLabelText('비교할 예산 금액'), 'display')
    await user.type(screen.getByLabelText('1 USD당 KRW'), '1400')
    await user.type(screen.getByLabelText('환율 기준일'), '2026-09-30')
    await user.click(screen.getByRole('button', { name: '기간 날짜 저장' }))

    // Assert
    expect(onCreatePeriods).toHaveBeenCalledWith({
      baselineId: ACTUALS_BASELINE_ID,
      expectedMappingId: null,
      periods: [
        { periodId: 'Y1', start: '2026-07-01', end: '2027-07-01' },
        { periodId: 'Y2', start: '2027-07-01', end: '2028-07-01' },
      ],
      costScope: { components: ['charge', 'credit', 'tax'], coverage: 'partial' },
      conversionPolicy: {
        budgetAmounts: 'display',
        rate: { from: 'USD', to: 'KRW', rate: '1400', asOf: '2026-09-30' },
      },
    })
  })

  it('날짜가 빠진 기간 입력은 저장하지 않고 오류를 알린다', async () => {
    // Arrange
    const user = userEvent.setup()
    const { onCreatePeriods } = renderScreen({ periodMappings: [], summary: null })

    // Act
    await user.click(screen.getByRole('button', { name: '기간 날짜 저장' }))

    // Assert
    expect(screen.getByRole('alert')).toHaveTextContent(
      '모든 예산 기간에 시작일과 종료일을 입력한다',
    )
    expect(onCreatePeriods).not.toHaveBeenCalled()
  })

  it('예산 승인 권한이 없으면 기간 입력 대신 필요한 역할을 안내한다', () => {
    // Act
    renderScreen({ periodMappings: [], summary: null, canCreatePeriods: false })

    // Assert
    expect(screen.getByText(/예산 승인자 또는 관리자가 지정해야 한다/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '기간 날짜 저장' })).not.toBeInTheDocument()
  })

  it('비용 종류를 바꾸면 현재 예산·기간 대응과 함께 선택을 전달한다', async () => {
    // Arrange
    const user = userEvent.setup()
    const { onSelect } = renderScreen()

    // Act
    await user.selectOptions(screen.getByLabelText('비용 종류'), 'invoiced_cost')

    // Assert
    expect(onSelect).toHaveBeenCalledWith({
      baselineId: ACTUALS_BASELINE_ID,
      periodMappingId: ACTUALS_MAPPING_ID,
      costKind: 'invoiced_cost',
    })
  })

  it('승인 예산이 없으면 예산 승인 화면 링크를 표시한다', () => {
    // Act
    renderScreen({
      baselines: [],
      periodMappings: [],
      summary: null,
      selection: { baselineId: null, periodMappingId: null, costKind: 'reported_cost' },
    })

    // Assert
    expect(screen.getByRole('link', { name: '승인 예산 화면' })).toHaveAttribute(
      'href',
      `/projects/${ACTUALS_PROJECT_ID}/budget`,
    )
  })
})
