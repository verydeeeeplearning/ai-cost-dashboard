import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { DecisionPortfolioScreen } from '@/presentation/enterprise/decision-portfolio-screen'
import { decisionPortfolioUiFixture, uid } from '../../../support/decision-portfolio-ui'

const actions = () => ({
  busy: false,
  onSelect: vi.fn(),
  onCompare: vi.fn(),
  onRefresh: vi.fn(),
  onCheckAccess: vi.fn().mockResolvedValue(undefined),
})
describe('저장된 투자 조합 그래프', () => {
  it('X01 선택 후보와 근거 상세는 같은 고정 안건·대안 이름을 표시합니다', async () => {
    const dto = decisionPortfolioUiFixture()
    const before = JSON.stringify(dto.evaluation!.document)
    render(<DecisionPortfolioScreen dto={dto} {...actions()} />)
    const table = screen.getByRole('table', { name: '조합의 선택 후보와 포함 조건' })
    for (const choice of dto.evaluation!.choices) {
      expect(table).toHaveTextContent(choice.display.caseName)
      expect(table).toHaveTextContent(choice.display.alternativeName)
    }
    await userEvent.setup().click(
      within(screen.getByRole('figure', { name: '비용 기준별 계획 총액' })).getByRole('button', {
        name: '고정 원천·제약 근거 보기',
      }),
    )
    const details = await screen.findByRole('table', { name: '고정 후보 의존과 배제' })
    for (const choice of dto.evaluation!.choices) {
      expect(details).toHaveTextContent(choice.display.caseName)
      expect(details).toHaveTextContent(choice.display.alternativeName)
      expect(details).toHaveTextContent(choice.evaluationFingerprint)
    }
    expect(JSON.stringify(dto.evaluation!.document)).toBe(before)
  })
  it('평가 목록은 고정 당시 이름·기간·개정으로 구분하고 목록 순번으로 이름을 만들지 않습니다', () => {
    const dto = decisionPortfolioUiFixture()
    render(
      <DecisionPortfolioScreen
        dto={{
          ...dto,
          evaluations: {
            ...dto.evaluations,
            items: dto.evaluations.items.map((item) => ({
              ...item,
              display: {
                ...item.display,
                portfolioName: '과거 고정 조합 이름',
                portfolioRevisionNo: 7,
              },
            })),
          },
        }}
        {...actions()}
      />,
    )
    const options = within(screen.getByRole('combobox', { name: '고정 조합 평가' })).getAllByRole(
      'option',
    )
    expect(options[1]).toHaveTextContent('과거 고정 조합 이름')
    expect(options[1]).toHaveTextContent('개정 7')
    expect(options[1]).toHaveTextContent(dto.evaluations.items[0]!.display.period.start)
    expect(options[1]).not.toHaveTextContent('저장 평가 1')
  })
  it('선택 후보와 고정 제약을 먼저 보여주고 현재 승인 기록은 별도 상세로 둡니다', () => {
    render(<DecisionPortfolioScreen dto={decisionPortfolioUiFixture()} {...actions()} />)
    expect(screen.getByRole('table', { name: '조합의 선택 후보와 포함 조건' })).toBeTruthy()
    expect(screen.getByRole('table', { name: '고정 제약 판정' })).toBeTruthy()
    expect(
      screen.getByText('현재 선택·승인·예산 배정 기록').closest('details')!.hasAttribute('open'),
    ).toBe(false)
  })
  it('고정 제약과 선택 대안을 한국어로 설명하고 원문은 근거에 보존합니다', async () => {
    const dto = decisionPortfolioUiFixture(),
      evaluation = dto.evaluation!,
      document = evaluation.document
    if (document.version !== 2) throw new Error('이 시험은 v2 고정 평가입니다.')
    const choice = evaluation.choices.find((row) => row.selected)!,
      cashId = uid(800),
      unknownId = uid(801)
    const constraints = [
      { id: cashId, status: 'violated' as const, reasonCode: null },
      { id: choice.id, status: 'unknown' as const, reasonCode: 'COST_BOUNDARY_UNCONFIRMED' },
      { id: choice.id, status: 'unknown' as const, reasonCode: 'QUALITY_REQUIREMENT_UNCONFIRMED' },
      { id: unknownId, status: 'unknown' as const, reasonCode: 'FUTURE_REASON' },
    ]
    render(
      <DecisionPortfolioScreen
        dto={{
          ...dto,
          evaluation: {
            ...evaluation,
            document: {
              ...document,
              result: {
                ...document.result,
                inputManifest: {
                  ...document.result.inputManifest,
                  constraints: [
                    { id: cashId, kind: 'cash', period: evaluation.g08.period, limit: null },
                  ],
                },
              },
            },
            g08: { ...evaluation.g08, constraints },
          },
        }}
        {...actions()}
      />,
    )
    const table = screen.getByRole('table', { name: '고정 제약 판정' })
    expect(table).toHaveTextContent('현금 한도')
    expect(table).toHaveTextContent('선택 대안 2의 비용 범위')
    expect(table).toHaveTextContent('선택 대안 2의 품질 기준')
    expect(table).toHaveTextContent('고정한 한도 또는 기준을 충족하지 못했습니다.')
    expect(table).toHaveTextContent('판정에 필요한 조건을 확인해야 합니다.')
    expect(table).not.toHaveTextContent(choice.id)
    expect(table).not.toHaveTextContent('COST_BOUNDARY_UNCONFIRMED')
    await userEvent.setup().click(
      within(screen.getByRole('figure', { name: '비용 기준별 계획 총액' })).getByRole('button', {
        name: '고정 원천·제약 근거 보기',
      }),
    )
    expect(await screen.findByRole('table', { name: '고정 제약 원문' })).toHaveTextContent(
      'COST_BOUNDARY_UNCONFIRMED',
    )
    expect(screen.getByRole('table', { name: '고정 제약 원문' })).toHaveTextContent(choice.id)
  })
  it.each([
    ['COMPARISON_PERIOD_MISMATCH', '기간 또는 시간대가 달라 직접 비교할 수 없습니다.'],
    ['COMPARISON_CURRENCY_MISMATCH', '통화가 달라 직접 비교할 수 없습니다.'],
    ['COMPARISON_COST_SCOPE_MISMATCH', '비용에 포함한 범위가 달라 직접 비교할 수 없습니다.'],
    ['COMPARISON_COST_SCOPE_UNCONFIRMED', '비용 범위가 확정되지 않아 직접 비교할 수 없습니다.'],
  ])('비교 제한 %s를 한국어로 설명합니다', (reasonCode, text) => {
    const dto = decisionPortfolioUiFixture()
    render(
      <DecisionPortfolioScreen
        dto={{
          ...dto,
          comparison: {
            status: 'limited',
            reasonCode,
            evaluation: { ...dto.evaluation!, id: dto.evaluations.items[1]!.id },
          },
        }}
        {...actions()}
      />,
    )
    expect(screen.getByText(text, { exact: false })).toBeInTheDocument()
    expect(screen.queryByText(reasonCode)).toBeNull()
  })
  it('조회 링크가 현재 선택을 보존하고 선택을 초기화하는 조합 self link는 제공하지 않습니다', () => {
    const dto = decisionPortfolioUiFixture(),
      selected = dto.evaluation!
    render(<DecisionPortfolioScreen dto={dto} {...actions()} />)
    expect(screen.queryByRole('link', { name: '기존 투자 조합 화면' })).toBeNull()
    expect(screen.getByRole('combobox', { name: '고정 조합 평가' })).toHaveValue(selected.id)
    expect(screen.getByRole('link', { name: '같은 고정 평가 링크' })).toHaveAttribute(
      'href',
      `/enterprise/${dto.organizationId}/portfolios/${dto.portfolio.identity.id}/decision?dataMode=${dto.dataMode}&evaluationId=${selected.id}&fingerprint=${selected.document.fingerprint}`,
    )
  })
  it('선택과 승인 일치를 각각 표시하고 승인 한도와 배정 잔액을 대사한다', () => {
    render(<DecisionPortfolioScreen dto={decisionPortfolioUiFixture()} {...actions()} />)
    expect(screen.getByText('선택 기록과 고정 평가의 일치 미확인')).toBeInTheDocument()
    expect(screen.getByText('승인 기록이 선택한 고정 평가를 참조합니다.')).toBeInTheDocument()
    expect(screen.getByRole('table', { name: '승인 한도와 배정 대사' })).toHaveTextContent(
      '6,000,000 KRW',
    )
  })
  it('평가 미선택과 빈 저장 목록에서 금액이나 최신 평가를 만들지 않는다', () => {
    const dto = decisionPortfolioUiFixture()
    render(
      <DecisionPortfolioScreen
        dto={{
          ...dto,
          evaluation: null,
          evaluations: { items: [], nextCursor: null },
          current: { ...dto.current, authorization: null, budget: null },
        }}
        {...actions()}
      />,
    )
    expect(
      screen.getByText('현재 목록에서 조회할 수 있는 저장 평가가 없습니다.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('figure', { name: '비용 기준별 계획 총액' })).not.toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: '명시적으로 비교할 평가' })).toBeDisabled()
  })
  it('미확인 전체와 확인 부분을 구분하고 같은 그래프의 표와 고정 근거를 연다', async () => {
    const dto = decisionPortfolioUiFixture(),
      evaluation = dto.evaluation!,
      user = userEvent.setup(),
      handlers = actions()
    render(
      <DecisionPortfolioScreen
        dto={{
          ...dto,
          evaluation: {
            ...evaluation,
            g08: {
              ...evaluation.g08,
              costs: {
                ...evaluation.g08.costs,
                cash: {
                  status: 'unknown',
                  reasonCode: 'PARTIAL',
                  missingFields: ['license'],
                  knownPartial: { amount: '123', currency: 'KRW' },
                },
              },
            },
          },
        }}
        {...handlers}
      />,
    )
    const figure = screen.getByRole('figure', { name: '비용 기준별 계획 총액' })
    expect(figure).toHaveTextContent('전체 미확인 · 확인 부분 123 KRW')
    await user.click(within(figure).getByRole('button', { name: '표로 보기' }))
    expect(within(figure).getByRole('table')).toHaveTextContent('전체 미확인 · 확인 부분 123 KRW')
    await user.click(within(figure).getByRole('button', { name: '고정 원천·제약 근거 보기' }))
    expect(handlers.onCheckAccess).toHaveBeenCalledOnce()
    expect(await screen.findByRole('dialog', { name: '고정 조합 원천과 조건' })).toHaveTextContent(
      '필수',
    )
    expect(screen.getByRole('link', { name: '같은 고정 평가 링크' })).toHaveAttribute(
      'href',
      expect.stringContaining(evaluation.document.fingerprint),
    )
  })
  it('명시 선택만 요청하고 제한된 비교를 비용 차액·최적 순위로 바꾸지 않는다', async () => {
    const dto = decisionPortfolioUiFixture(),
      handlers = actions(),
      user = userEvent.setup()
    render(
      <DecisionPortfolioScreen
        dto={{
          ...dto,
          comparison: {
            status: 'limited',
            reasonCode: 'COMPARISON_PERIOD_MISMATCH',
            evaluation: { ...dto.evaluation!, id: dto.evaluations.items[1]!.id },
          },
        }}
        {...handlers}
      />,
    )
    expect(screen.getByText('비교 범위 제한')).toBeInTheDocument()
    await user.selectOptions(screen.getByRole('combobox', { name: '명시적으로 비교할 평가' }), '')
    expect(handlers.onCompare).toHaveBeenCalledWith('')
    expect(screen.getAllByRole('figure', { name: '비용 기준별 계획 총액' })).toHaveLength(2)
  })
})
