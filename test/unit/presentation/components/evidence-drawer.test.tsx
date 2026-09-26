import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { EvidenceDrawer } from '@/presentation/components/evidence-drawer'
import { formatMoneyFull } from '@/presentation/view-models/format'
import { syntheticScenario } from '../../../support/application'
import { mixFixture } from '../../../support/presentation'

async function renderDrawer(scenario = syntheticScenario()) {
  const { view, overview } = await mixFixture(scenario)
  const cell = view.cells.find(
    (item) => item.workloadId === 'analysis' && item.optionId === 'gpu-rental',
  )
  const onClose = vi.fn()
  render(
    <EvidenceDrawer
      title="업무 analysis · GPU 임대 금액 근거"
      sections={(cell?.periods ?? []).map((period) => ({
        heading: overview.periods.find((item) => item.periodId === period.periodId)?.label ?? '',
        cost: period.cost,
        evidence: period.evidence,
      }))}
      record={view.record}
      onClose={onClose}
    />,
  )
  return { onClose, view }
}

describe('EvidenceDrawer', () => {
  it('금액을 계산한 산식을 계산 순서대로 보여준다', async () => {
    // Act
    await renderDrawer()

    // Assert
    const dialog = screen.getByRole('dialog', { name: '업무 analysis · GPU 임대 금액 근거' })
    const [firstPeriod] = within(dialog).getAllByRole('region')
    expect(
      within(firstPeriod as HTMLElement)
        .getAllByRole('heading', { level: 4 })
        .map((item) => item.textContent),
    ).toEqual(['업무 토큰 수요', '필요 GPU 수', 'GPU 임대 비용', '공유 비용 배분'])
    expect(dialog).toHaveTextContent('GPU 수 = 올림(월 토큰 × 여유율 ÷ GPU당 월 처리량)')
  })

  it('입력값을 단위, 원본 셀 위치와 함께 보여준다', async () => {
    // Act
    await renderDrawer()

    // Assert
    const [firstPeriod] = screen.getAllByRole('region')
    const table = within(firstPeriod as HTMLElement).getAllByRole('table')[0] as HTMLElement
    const employees = within(table).getByRole('row', { name: /직원 수/ })
    expect(employees).toHaveTextContent('1,000명')
    expect(employees).toHaveTextContent('Sheet!E1')
    expect(within(table).getByRole('row', { name: /참여율/ })).toHaveTextContent('20%')
  })

  it('사용자가 바꾼 입력값은 사용자 입력으로 표시한다', async () => {
    // Act
    await renderDrawer(
      syntheticScenario({
        periods: [
          { periodId: 'Y1', employees: '1200' },
          { periodId: 'Y2', employees: '2000' },
        ],
      }),
    )

    // Assert
    const [firstPeriod] = screen.getAllByRole('region')
    const table = within(firstPeriod as HTMLElement).getAllByRole('table')[0] as HTMLElement
    expect(within(table).getByRole('row', { name: /직원 수/ })).toHaveTextContent('사용자 입력')
  })

  it('계산 가정과 계산 실행 기록을 보여준다', async () => {
    // Act
    const { view } = await renderDrawer()

    // Assert
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('단가 조건: 1년 예약')
    expect(dialog).toHaveTextContent(`계산 실행 ${view.record.runId}`)
  })

  it('금액이 여러 개이면 금액마다 반올림해 표시한다고 안내하고, 금액이 하나이면 안내하지 않는다', async () => {
    // Arrange
    const note =
      '표시 금액은 금액마다 반올림하므로, 표시 금액을 더한 값이 합계와 최소 단위만큼 다를 수 있다.'
    const { view } = await renderDrawer()

    // Assert: 기간 2개의 금액을 표시한다.
    expect(screen.getByRole('dialog')).toHaveTextContent(note)

    // Arrange: 첫 기간의 금액만 표시한다.
    const cell = view.cells.find(
      (item) => item.workloadId === 'analysis' && item.optionId === 'gpu-rental',
    )
    const [first] = cell?.periods ?? []
    if (first === undefined) throw new Error('기간 금액이 없다')
    cleanup()

    // Act
    render(
      <EvidenceDrawer
        title="1년차 금액 근거"
        sections={[{ heading: '1년차', cost: first.cost, evidence: first.evidence }]}
        record={view.record}
        onClose={vi.fn()}
      />,
    )

    // Assert
    expect(screen.getByRole('dialog')).not.toHaveTextContent(note)
  })

  it('값이 없는 입력값은 값 없음으로, 단위가 없는 입력값은 숫자만 표시하고, 단위가 있으면 숫자와 단위 사이에서만 줄을 바꾼다', async () => {
    // Arrange
    const { view } = await mixFixture()

    // Act
    render(
      <EvidenceDrawer
        title="GPU 수 근거"
        sections={[
          {
            heading: '1년차',
            cost: { status: 'calculated', value: { amount: '1', currency: 'USD' } },
            evidence: [
              {
                formulaId: 'capacity.gpu_count',
                inputs: [
                  { name: 'monthlyTokens', value: '4752000000', unit: 'tokens/month' },
                  { name: 'throughputPerGpu', value: null, unit: 'tokens/GPU-month' },
                  { name: 'gpusPerUnit', value: '8' },
                ],
                assumptions: [],
              },
            ],
          },
        ]}
        record={view.record}
        onClose={vi.fn()}
      />,
    )

    // Assert: 좁은 창에서 값 칸이 넓어지지 않도록 숫자와 단위 사이에만 줄바꿈 위치를 둔다.
    const valueOf = (name: RegExp) =>
      screen.getByRole('row', { name }).querySelector('td') as HTMLElement
    expect(valueOf(/^월 토큰/)).toHaveTextContent('4,752,000,000토큰/월')
    expect(valueOf(/^월 토큰/).querySelectorAll('wbr')).toHaveLength(1)
    // 숫자와 단위는 각각 줄을 바꾸지 않는 부분으로 구성하고, 값 열은 두 부분 사이의 줄바꿈 위치를 허용한다.
    expect(
      [...valueOf(/^월 토큰/).querySelectorAll(':scope > span')].map((part) => part.textContent),
    ).toEqual(['4,752,000,000', '토큰/월'])
    for (const name of [/^월 토큰/, /^GPU당 월 처리량/, /^단위당 GPU 수/]) {
      expect(valueOf(name)).toHaveAttribute('data-wrap', 'unit')
    }
    expect(valueOf(/^GPU당 월 처리량/)).toHaveTextContent('값 없음')
    expect(valueOf(/^GPU당 월 처리량/).querySelector('wbr')).toBeNull()
    expect(valueOf(/^단위당 GPU 수/)).toHaveTextContent(/^8$/)
    expect(valueOf(/^단위당 GPU 수/).querySelector('wbr')).toBeNull()
  })

  it('열리면 닫기 버튼에 초점을 두고 Esc 키나 닫기 버튼으로 닫는다', async () => {
    // Arrange
    const { onClose } = await renderDrawer()
    const close = screen.getByRole('button', { name: '닫기' })

    // Act
    await userEvent.keyboard('{Escape}')
    await userEvent.click(close)

    // Assert
    expect(close).toHaveFocus()
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})

describe('EvidenceDrawer 표시 통화', () => {
  const conversionStep = () => {
    const dialog = screen.getByRole('dialog')
    return within(dialog).getByRole('region', { name: '표시 통화 환산' })
  }

  it('원화로 표시하면 마지막 단계에 적용 환율, 원본 위치, 기준일을 보여준다', async () => {
    // Act
    await renderDrawer(syntheticScenario({ displayCurrency: 'KRW' }))

    // Assert
    const regions = within(screen.getByRole('dialog')).getAllByRole('region')
    expect(regions.at(-1)).toBe(conversionStep())
    const [rates] = within(conversionStep()).getAllByRole('table')
    const applied = within(rates as HTMLElement).getByRole('row', { name: /적용 환율/ })
    expect(applied).toHaveTextContent('1,300원/달러')
    expect(applied).toHaveTextContent('Rates!KRW')
    expect(conversionStep()).toHaveTextContent('기준정보 환율 기준일: 2026-09-25')
    expect(conversionStep()).toHaveTextContent('표시 금액 = 계산 금액 × 적용 환율')
  })

  it('기간마다 환산 전 금액과 표시 금액을 함께 보여준다', async () => {
    // Act
    const { view } = await renderDrawer(syntheticScenario({ displayCurrency: 'KRW' }))

    // Assert
    const cell = view.cells.find(
      (item) => item.workloadId === 'analysis' && item.optionId === 'gpu-rental',
    )
    const [, amounts] = within(conversionStep()).getAllByRole('table')
    const rows = within(amounts as HTMLElement)
      .getAllByRole('row')
      .slice(1)
    expect(rows.map((row) => row.querySelector('th')?.textContent)).toEqual(['1년차', '2년차'])
    rows.forEach((row, index) => {
      const cost = cell?.periods?.[index]?.cost
      if (cost?.status !== 'calculated' || cost.value.original === undefined) {
        throw new Error('환산한 산정 값이 아니다')
      }
      expect(row).toHaveTextContent(formatMoneyFull(cost.value.original))
      expect(row).toHaveTextContent(formatMoneyFull(cost.value))
    })
  })

  it('사용자가 입력한 환율이면 적용 환율의 출처를 사용자 입력으로 표시하고 기준정보 환율을 함께 보여준다', async () => {
    // Act
    await renderDrawer(syntheticScenario({ displayCurrency: 'KRW', exchangeRate: '1400' }))

    // Assert
    const [rates] = within(conversionStep()).getAllByRole('table')
    const table = rates as HTMLElement
    expect(within(table).getByRole('row', { name: /적용 환율/ })).toHaveTextContent('사용자 입력')
    expect(within(table).getByRole('row', { name: /기준정보 환율/ })).toHaveTextContent(
      '1,300원/달러',
    )
  })

  it('기준정보 통화로 표시하면 환산 단계가 없다', async () => {
    // Act
    await renderDrawer()

    // Assert
    expect(
      within(screen.getByRole('dialog')).queryByRole('region', { name: '표시 통화 환산' }),
    ).toBeNull()
  })
})
