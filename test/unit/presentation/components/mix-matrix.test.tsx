import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { CostValueDto } from '@/application/dtos/common'
import type { MixCellDto } from '@/application/dtos/mix-view'
import type {
  RecurringCostTemplate,
  ScopedRelease,
} from '@/application/reference-data/reference-release'
import { MixMatrix } from '@/presentation/components/mix-matrix'
import {
  measuredCurve,
  releaseWithRentalSoftwareFee,
  releaseWithSeatOption,
  RESPONSE_TARGET_50,
  syntheticRelease,
  syntheticScenario,
  withParticipation,
  withWorkload,
} from '../../../support/application'
import { comparisonCurves } from '../../../support/benchmarks'
import { hardwareOptionInput, hardwareScenario } from '../../../support/hardware-options'
import { mixFixture } from '../../../support/presentation'
import { d } from '../../../support/values'

type Fixture = Awaited<ReturnType<typeof mixFixture>>

/** 배분값 표시의 설명이다. 배분 방법은 셀마다 다를 수 있으므로, 금액 근거로 안내한다. */
const GPU_ALLOCATION_HINT =
  'GPU 대안의 비용 전체를 업무별로 배분한 값이다. 배분 방법은 금액 근거에서 확인할 수 있다.'
const SEAT_ALLOCATION_HINT =
  '좌석형 대안의 비용 전체를 업무별로 배분한 값이다. 배분 방법은 금액 근거에서 확인할 수 있다.'

async function renderMatrix(
  fixture?: Fixture,
  changeCell: (cell: MixCellDto) => MixCellDto = (cell) => cell,
) {
  const { overview, view } = fixture ?? (await mixFixture())
  const onSelect = vi.fn()
  const onShowEvidence = vi.fn()
  const onShowConditions = vi.fn()
  render(
    <MixMatrix
      workloads={overview.workloads}
      options={overview.options}
      cells={view.cells.map(changeCell)}
      comparability={view.comparability}
      onSelect={onSelect}
      onShowEvidence={onShowEvidence}
      onShowConditions={onShowConditions}
    />,
  )
  return { onSelect, onShowEvidence, onShowConditions }
}

/** 칸 선택 버튼이다. 이름은 '업무 · 배포 방식: 금액' 형식이다. */
const cellButton = (label: string) =>
  screen.getByRole('button', {
    name: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:`),
  })

const queryCellButton = (label: string) =>
  screen.queryByRole('button', {
    name: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:`),
  })

const table = () => screen.getByRole('table', { name: '업무별 배포 방식 조합' })

describe('MixMatrix', () => {
  it('업무를 행으로, 배포 방식을 열로 배치한다', async () => {
    // Act
    await renderMatrix()

    // Assert
    expect(
      within(table())
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual([
      '업무와 조건',
      expect.stringContaining('API api-basic'),
      expect.stringContaining('API api-balanced'),
      expect.stringContaining('API api-flagship'),
      expect.stringContaining('GPU 임대'),
      expect.stringContaining('GPU 인스턴스'),
    ])
    expect(within(table()).getAllByRole('rowheader')).toHaveLength(3)
  })

  it('조건을 충족하지 않는 칸은 사유 한 줄만 표시하고 선택할 수 없다', async () => {
    // Arrange
    const { onSelect } = await renderMatrix()
    const blocked = cellButton('업무 agent · GPU 임대')

    // Act
    await userEvent.click(blocked)

    // Assert
    expect(blocked).toBeDisabled()
    expect(blocked).toHaveTextContent('모델 등급 부족(Balanced)')
    expect(blocked).not.toHaveTextContent('조건 불충족')
    expect(blocked).toHaveAccessibleName(/조건 불충족/)
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('선택한 칸은 aria-pressed로 표시하고 기준안 칸에는 기준안 표시를 붙인다', async () => {
    // Act
    await renderMatrix()

    // Assert
    expect(cellButton('업무 analysis · GPU 임대')).toHaveAttribute('aria-pressed', 'true')
    const baseline = cellButton('업무 analysis · API api-balanced')
    expect(baseline).toHaveAttribute('aria-pressed', 'false')
    expect(baseline).toHaveTextContent('기준안')
  })

  it('칸을 누르거나 키보드로 선택하면 업무와 배포 방식을 전달한다', async () => {
    // Arrange
    const { onSelect } = await renderMatrix()
    const user = userEvent.setup()

    // Act
    await user.click(cellButton('업무 analysis · API api-balanced'))
    cellButton('업무 chat · GPU 임대').focus()
    await user.keyboard('{Enter}')
    await user.keyboard(' ')

    // Assert
    expect(onSelect.mock.calls).toEqual([
      ['analysis', 'api-balanced'],
      ['chat', 'gpu-rental'],
      ['chat', 'gpu-rental'],
    ])
  })

  it('칸에는 금액, 모델 한 줄, 그 칸을 선택했을 때의 합계 변화를 표시한다', async () => {
    // Act
    await renderMatrix()

    // Assert
    const cell = cellButton('업무 chat · GPU 임대')
    expect(cell).toHaveTextContent('$14K')
    expect(cell).toHaveTextContent('배분값')
    expect(cell).toHaveTextContent('open-balanced')
    expect(cell).toHaveTextContent('선택 시 -$10.8K')
  })

  it('모델이 여럿이면 첫 모델과 나머지 개수를 한 줄로 표시하고 전체 목록은 제목으로 제공한다', async () => {
    // Arrange
    const base = syntheticRelease()
    const release = syntheticRelease({
      options: base.options.map((option) =>
        option.id === 'api-flagship'
          ? { ...option, model: 'Llama 4 Maverick, Nemotron 3 Ultra, Mistral Medium 3.5' }
          : option,
      ),
    })

    // Act
    await renderMatrix(await mixFixture(syntheticScenario(), release))

    // Assert
    const model = within(cellButton('업무 agent · API api-flagship')).getByText(
      'Llama 4 Maverick 외 2개',
    )
    expect(model).toHaveAttribute('title', 'Llama 4 Maverick, Nemotron 3 Ultra, Mistral Medium 3.5')
  })

  it('단가가 없는 칸은 $0이 아니라 미산정으로 표시한다', async () => {
    // Act
    await renderMatrix()

    // Assert
    const cell = cellButton('업무 analysis · GPU 인스턴스')
    expect(cell).toHaveTextContent('미산정')
    expect(cell).not.toHaveTextContent('$0')
  })

  it('근거 버튼은 칸 안에 있고 칸의 업무와 배포 방식을 전달한다', async () => {
    // Arrange
    const { onShowEvidence } = await renderMatrix()
    const slot = cellButton('업무 chat · API api-basic').closest('td')

    // Act
    await userEvent.click(
      within(slot as HTMLElement).getByRole('button', {
        name: '업무 chat · API api-basic 금액 근거 보기',
      }),
    )

    // Assert
    expect(onShowEvidence).toHaveBeenCalledWith('chat', 'api-basic')
  })

  it('기본으로 우위 대안만 표시하고, 우위를 잃은 칸은 더 나은 대안만 알린다', async () => {
    // Arrange
    await renderMatrix()
    const toggle = screen.getByRole('checkbox', { name: '우위 대안만 표시' })

    // Act
    const hiddenBefore = queryCellButton('업무 chat · API api-balanced')
    await userEvent.click(toggle)

    // Assert
    expect(hiddenBefore).toBeNull()
    expect(toggle).not.toBeChecked()
    expect(cellButton('업무 chat · API api-balanced')).toBeEnabled()
    await userEvent.click(toggle)
    const slot = within(table())
      .getAllByRole('row')
      .find((row) => row.textContent?.includes('업무 chat'))
    expect(slot).toHaveTextContent('우위 아님')
    expect(slot).toHaveTextContent('더 나은 대안: GPU 임대')
  })

  it('모든 칸이 우위를 잃은 대안은 열을 숨기고 숨긴 개수를 알린다', async () => {
    // Arrange
    await renderMatrix(undefined, (cell) =>
      cell.optionId === 'gpu-instance'
        ? { ...cell, dominatedBy: 'gpu-rental', shownWhenDominantOnly: false }
        : cell,
    )

    // Act
    const headersBefore = within(table())
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent)
    await userEvent.click(screen.getByRole('checkbox', { name: '우위 대안만 표시' }))

    // Assert
    expect(headersBefore.some((text) => text?.includes('GPU 인스턴스'))).toBe(false)
    expect(
      within(table())
        .getAllByRole('columnheader')
        .some((cell) => cell.textContent?.includes('GPU 인스턴스')),
    ).toBe(true)
  })

  it('숨긴 대안이 있으면 개수를 알린다', async () => {
    // Act
    await renderMatrix(undefined, (cell) =>
      cell.optionId === 'gpu-instance'
        ? { ...cell, dominatedBy: 'gpu-rental', shownWhenDominantOnly: false }
        : cell,
    )

    // Assert
    expect(screen.getByText('우위를 잃은 대안 1개를 숨겼다')).toBeInTheDocument()
    expect(screen.getByText('(GPU 인스턴스)')).toBeInTheDocument()
  })

  it('열 머리글에서 대안의 운영 준비 조건을 연다', async () => {
    // Arrange
    const { onShowConditions } = await renderMatrix()

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'GPU 임대 운영 준비 조건 보기' }))

    // Assert
    expect(onShowConditions).toHaveBeenCalledWith('gpu-rental')
  })

  it('품질 조건을 설정하지 않은 업무는 조건 미설정으로 표시한다', async () => {
    // Act
    await renderMatrix(
      await mixFixture(withWorkload(syntheticScenario(), 'chat', { requiredTier: null })),
    )

    // Assert
    expect(screen.getByRole('rowheader', { name: /업무 chat/ })).toHaveTextContent(
      '품질 조건 미설정',
    )
  })

  it('비용 포함 범위가 좁은 대안의 칸에는 누락 요소를 경고로 표시한다', async () => {
    // Arrange
    const base = syntheticRelease()
    const release = syntheticRelease({
      options: base.options.map((option) =>
        option.id === 'gpu-rental'
          ? {
              ...option,
              recurringCosts: [{ component: 'personnel', basis: 'per_month', amount: d('100') }],
            }
          : option,
      ),
    })

    // Act
    await renderMatrix(await mixFixture(syntheticScenario(), release))

    // Assert
    expect(cellButton('업무 chat · API api-basic')).toHaveTextContent('인력비 미포함')
    expect(cellButton('업무 chat · GPU 임대')).not.toHaveTextContent('미포함')
  })
})

describe('MixMatrix 칸 상태 표지', () => {
  it('선택 불가·미산정·선택 칸은 색 외에 문구를 유지하고, 상태 표지(data-state)로 패턴을 구분한다', async () => {
    // Act
    await renderMatrix()

    // Assert
    const blocked = cellButton('업무 agent · GPU 임대')
    expect(blocked).toHaveAttribute('data-state', 'blocked')
    expect(blocked).toHaveTextContent('모델 등급 부족(Balanced)')
    const unpriced = cellButton('업무 analysis · GPU 인스턴스')
    expect(unpriced).toHaveAttribute('data-state', 'unpriced')
    expect(unpriced).toHaveTextContent('미산정')
    const selected = cellButton('업무 analysis · GPU 임대')
    expect(selected).toHaveAttribute('data-state', 'selected')
    expect(selected).toHaveTextContent('선택함')
    expect(cellButton('업무 analysis · API api-balanced')).toHaveAttribute(
      'data-state',
      'available',
    )
  })

  it('우위를 잃은 칸은 우위 아님 문구와 상태 표지를 함께 표시한다', async () => {
    // Act
    await renderMatrix()

    // Assert
    const dominated = within(table())
      .getAllByText('우위 아님')
      .map((title) => title.parentElement)
    expect(dominated.length).toBeGreaterThan(0)
    for (const slot of dominated) expect(slot).toHaveAttribute('data-state', 'dominated')
  })
})

describe('MixMatrix 응답 속도 조건', () => {
  it('응답 속도를 확인하지 못한 칸은 확인 필요를 표시한다', async () => {
    // Arrange
    const fixture = await mixFixture(
      withWorkload(syntheticScenario(), 'chat', { responseTarget: RESPONSE_TARGET_50 }),
    )

    // Act
    await renderMatrix(fixture)

    // Assert
    const button = cellButton('업무 chat · API api-basic')
    expect(button).toHaveTextContent('응답 속도 확인 필요')
    expect(button).toHaveAccessibleName(/응답 속도 확인 필요/)
    expect(cellButton('업무 analysis · API api-balanced')).not.toHaveTextContent('응답 속도')
  })

  it('최대 응답 속도가 목표보다 낮은 칸은 조건 불충족 사유를 표시한다', async () => {
    // Arrange
    const fixture = await mixFixture(
      withWorkload(syntheticScenario({ throughput: measuredCurve('40') }), 'chat', {
        responseTarget: RESPONSE_TARGET_50,
      }),
    )

    // Act
    await renderMatrix(fixture)

    // Assert
    expect(
      screen.getByRole('button', { name: /^업무 chat · GPU 임대: 조건 불충족/ }),
    ).toHaveTextContent('응답 속도 부족(최대 40 토큰/초)')
  })
})

describe('MixMatrix 좌석형 대안', () => {
  /** chat 업무에 좌석형 대안을 선택한 조합이다. 선택한 칸은 우위를 잃어도 표시한다. */
  const seatFixture = () =>
    mixFixture(
      syntheticScenario({
        selection: { chat: 'seat-team', analysis: 'gpu-rental', agent: 'api-flagship' },
      }),
      releaseWithSeatOption(),
    )

  it('좌석형 대안의 열 머리글에 대안 유형과 적용한 결제 방식을 표시한다', async () => {
    // Act
    await renderMatrix(await seatFixture())

    // Assert
    const header = within(table())
      .getAllByRole('columnheader')
      .find((cell) => cell.textContent?.includes('팀 좌석 구독'))
    expect(header).toHaveTextContent('좌석형 구독 · 연 결제')
    // 대안 유형과 결제 방식은 각각 줄바꿈하지 않는 단위로 표시한다.
    expect(
      [...(header?.querySelectorAll('[data-meta-part]') ?? [])].map((part) => part.textContent),
    ).toEqual(['좌석형 구독', '연 결제'])
  })

  it('좌석형 셀은 사용량 한도 초과분을 제외한 금액임을 경고하고, 좌석형 대안 비용의 배분값임을 알린다', async () => {
    // Act
    await renderMatrix(await seatFixture())

    // Assert
    const cell = cellButton('업무 chat · 팀 좌석 구독')
    expect(within(cell).getAllByText('사용량 한도 초과분 제외')).toHaveLength(1)
    expect(cell).toHaveAccessibleName(expect.stringContaining('사용량 한도 초과분 제외'))
    expect(cell).toHaveAccessibleDescription(SEAT_ALLOCATION_HINT)
  })

  it('사용량 한도 경고는 대안 종류가 아니라 칸의 확인 필요 조건으로 표시한다', async () => {
    // Act
    await renderMatrix(await seatFixture(), (cell) => ({ ...cell, unconfirmed: [] }))

    // Assert
    expect(cellButton('업무 chat · 팀 좌석 구독')).not.toHaveTextContent('사용량 한도 초과분 제외')
  })

  it('자동 실행 업무는 조건 칩으로 표시하고, 그 업무의 좌석형 칸은 사유와 함께 선택할 수 없다', async () => {
    // Act
    await renderMatrix(await seatFixture())

    // Assert
    const rows = within(table()).getAllByRole('rowheader')
    expect(rows.map((row) => row.textContent?.includes('자동 실행'))).toEqual([false, false, true])
    const blocked = cellButton('업무 agent · 팀 좌석 구독')
    expect(blocked).toBeDisabled()
    expect(blocked).toHaveTextContent('자동 실행 업무에 적용 불가')
  })
})

/**
 * 배분값은 GPU 대안과 좌석형 대안의 셀 중 누적 금액을 산정한 셀에만 표시한다. 또한 배분값 설명은 배분 방법을 적지
 * 않고, 금액 근거를 안내한다. 계산 엔진은 배분 기준 값(토큰이나 사용자 수)의 합계가 0이면, 비중 대신 단독 업무 규칙이나
 * 균등 배분 규칙을 적용하고, 셀의 기간마다 규칙이 다를 수 있기 때문이다.
 */
describe('MixMatrix 하드웨어 대안', () => {
  /** analysis 업무에만 B200 측정 곡선을 적용하고, 선택한 조합이다. */
  const hardwareFixture = () =>
    mixFixture(
      hardwareScenario(
        [
          hardwareOptionInput({
            workloads: {
              analysis: { curveId: comparisonCurves.mtpB200.id, operatingPoint: '30' },
            },
          }),
        ],
        { selection: { chat: 'api-basic', analysis: 'hw-b200', agent: 'api-flagship' } },
      ),
    )

  it('하드웨어 대안의 열 머리글에 대안 유형, 입력한 가격의 단가 조건, 측정 곡선 표시를 붙인다', async () => {
    // Act
    await renderMatrix(await hardwareFixture())

    // Assert
    const header = within(table())
      .getAllByRole('columnheader')
      .find((cell) => cell.textContent?.includes('NeoCloud GPU · B200'))
    expect(
      [...(header?.querySelectorAll('[data-meta-part]') ?? [])].map((part) => part.textContent),
    ).toEqual(['자체 운영', '온디맨드', '측정 곡선'])
  })

  it('측정 곡선을 적용하지 않은 업무의 칸은 사유와 함께 선택할 수 없다', async () => {
    // Act
    await renderMatrix(await hardwareFixture())
    await userEvent.click(screen.getByRole('checkbox', { name: '우위 대안만 표시' }))

    // Assert
    const blocked = cellButton('업무 chat · NeoCloud GPU · B200')
    expect(blocked).toBeDisabled()
    expect(blocked).toHaveTextContent('해당 업무에 적용하지 않은 하드웨어')
    expect(cellButton('업무 analysis · NeoCloud GPU · B200')).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })
})

describe('MixMatrix 배분값 표시와 설명', () => {
  it('GPU 셀의 배분값은 키보드와 낭독기 설명에 포함되고, 화면에도 설명한다', async () => {
    await renderMatrix()
    const button = cellButton('업무 chat · GPU 임대')
    expect(button).toHaveAccessibleName(/배분값/)
    expect(button).toHaveAccessibleDescription(GPU_ALLOCATION_HINT)
    expect(
      screen.getByText(
        '배분값은 GPU·좌석형 대안의 전체 비용이나 API 대안의 고정비를 업무별로 나눈 금액을 포함한다. 배분 방법은 금액 근거에서 확인한다.',
      ),
    ).toBeVisible()
    button.focus()
    expect(button).toHaveFocus()
  })
  /** 셀의 기간별 근거에 기록된 산식 ID다. */
  const formulaIdsOf = (fixture: Fixture, workloadId: string, optionId: string) =>
    fixture.view.cells
      .find((cell) => cell.workloadId === workloadId && cell.optionId === optionId)
      ?.periods?.flatMap(({ evidence }) => evidence.map(({ formulaId }) => formulaId))

  it('토큰이 있는 업무의 GPU 셀은 GPU 대안 비용의 배분값임을 알리고, 배분 방법은 금액 근거로 안내한다', async () => {
    // Arrange
    const fixture = await mixFixture()

    // Act
    await renderMatrix(fixture)

    // Assert
    expect(formulaIdsOf(fixture, 'analysis', 'gpu-rental')).toContain(
      'shared.token_share_allocation',
    )
    expect(cellButton('업무 analysis · GPU 임대')).toHaveAccessibleDescription(GPU_ALLOCATION_HINT)
  })

  it('토큰이 없는 업무 여럿이 함께 선택한 GPU 대안의 셀은 균등 배분 금액이므로, 설명에 토큰 비중을 적지 않는다', async () => {
    // Arrange: chat과 analysis가 gpu-rental을 선택하고, 두 업무의 참여율이 0%이므로, 토큰이 없다. gpu-rental에는
    // 월 $100의 소프트웨어 비용이 있다.
    const fixture = await mixFixture(
      withParticipation(
        syntheticScenario({
          selection: { chat: 'gpu-rental', analysis: 'gpu-rental', agent: 'api-flagship' },
        }),
        { chat: { Y1: '0', Y2: '0' }, analysis: { Y1: '0', Y2: '0' } },
      ),
      releaseWithRentalSoftwareFee(),
    )

    // Act
    await renderMatrix(fixture)

    // Assert
    for (const workloadId of ['chat', 'analysis']) {
      expect(formulaIdsOf(fixture, workloadId, 'gpu-rental')).toContain(
        'shared.equal_workload_allocation',
      )
      const button = cellButton(`업무 ${workloadId} · GPU 임대`)
      expect(button).toHaveAccessibleDescription(GPU_ALLOCATION_HINT)
      expect(GPU_ALLOCATION_HINT).not.toContain('토큰 비중')
    }
  })

  it('사용자가 없는 업무 여럿이 함께 선택한 좌석형 대안의 셀은 균등 배분 금액이므로, 설명에 사용자 수 비중을 적지 않는다', async () => {
    // Arrange: chat과 analysis가 좌석형 대안을 선택하고, 두 업무의 참여율이 0%이므로, 사용자 수가 0명이다.
    const fixture = await mixFixture(
      withParticipation(
        syntheticScenario({
          selection: { chat: 'seat-team', analysis: 'seat-team', agent: 'api-flagship' },
        }),
        { chat: { Y1: '0', Y2: '0' }, analysis: { Y1: '0', Y2: '0' } },
      ),
      releaseWithSeatOption(),
    )

    // Act
    await renderMatrix(fixture)

    // Assert
    for (const workloadId of ['chat', 'analysis']) {
      expect(formulaIdsOf(fixture, workloadId, 'seat-team')).toContain(
        'shared.equal_workload_seat_allocation',
      )
      const button = cellButton(`업무 ${workloadId} · 팀 좌석 구독`)
      expect(button).toHaveAccessibleDescription(SEAT_ALLOCATION_HINT)
      expect(SEAT_ALLOCATION_HINT).not.toContain('사용자 수 비중')
    }
  })

  it('고정비가 없는 API 대안의 셀은 배분값을 표시하지 않는다', async () => {
    // Act
    await renderMatrix()

    // Assert
    const cell = cellButton('업무 analysis · API api-balanced')
    expect(cell).toHaveTextContent('기준안')
    expect(within(cell).queryByText('배분값')).toBeNull()
  })

  /** api-balanced에 월 $500의 소프트웨어 비용을 추가한 기준정보다. 계산 엔진은 고정비를 공유 비용으로 배분한다. */
  const releaseWithApiFixedCost = () => {
    const base = syntheticRelease()
    return syntheticRelease({
      options: base.options.map((option) =>
        option.id === 'api-balanced'
          ? {
              ...option,
              recurringCosts: [{ component: 'software', basis: 'per_month', amount: d('500') }],
            }
          : option,
      ),
    })
  }

  /** 조합 표의 모든 대안을 표시한다. 우위를 잃어 기본 상태에서 숨긴 셀도 확인하기 위해 사용한다. */
  const showAllOptions = () =>
    userEvent.click(screen.getByRole('checkbox', { name: '우위 대안만 표시' }))

  it.each([
    {
      name: '선택하지 않은 셀의 토큰 비중 배분',
      scenario: syntheticScenario(),
      workloadId: 'analysis',
      selected: false,
      formulaId: 'shared.token_share_allocation',
    },
    {
      name: '선택한 셀의 토큰 비중 배분',
      scenario: syntheticScenario({
        selection: { chat: 'api-balanced', analysis: 'gpu-rental', agent: 'api-flagship' },
      }),
      workloadId: 'chat',
      selected: true,
      formulaId: 'shared.token_share_allocation',
    },
    {
      name: '선택하지 않은 셀의 단독 업무 규칙',
      scenario: withParticipation(syntheticScenario(), { analysis: { Y1: '0', Y2: '0' } }),
      workloadId: 'analysis',
      selected: false,
      formulaId: 'shared.sole_workload_allocation',
    },
    {
      name: '선택한 셀의 단독 업무 규칙',
      scenario: withParticipation(
        syntheticScenario({
          selection: { chat: 'api-balanced', analysis: 'gpu-rental', agent: 'api-flagship' },
        }),
        { chat: { Y1: '0', Y2: '0' } },
      ),
      workloadId: 'chat',
      selected: true,
      formulaId: 'shared.sole_workload_allocation',
    },
    {
      name: '선택하지 않은 셀의 균등 배분 규칙',
      scenario: withParticipation(
        syntheticScenario({
          selection: { chat: 'api-balanced', analysis: 'gpu-rental', agent: 'api-flagship' },
        }),
        { chat: { Y1: '0', Y2: '0' }, analysis: { Y1: '0', Y2: '0' } },
      ),
      workloadId: 'analysis',
      selected: false,
      formulaId: 'shared.equal_workload_allocation',
    },
    {
      name: '선택한 셀의 균등 배분 규칙',
      scenario: withParticipation(
        syntheticScenario({
          selection: { chat: 'api-balanced', analysis: 'api-balanced', agent: 'api-flagship' },
        }),
        { chat: { Y1: '0', Y2: '0' }, analysis: { Y1: '0', Y2: '0' } },
      ),
      workloadId: 'chat',
      selected: true,
      formulaId: 'shared.equal_workload_allocation',
    },
  ])(
    '고정비가 있는 API 대안의 셀은 고정비 배분액을 배분값으로 표시한다($name)',
    async ({ scenario, workloadId, selected, formulaId }) => {
      // Arrange
      const fixture = await mixFixture(scenario, releaseWithApiFixedCost())

      // Act: 우위를 잃은 셀도 확인하도록, 모든 대안을 표시한다.
      await renderMatrix(fixture)
      await showAllOptions()

      // Assert
      expect(formulaIdsOf(fixture, workloadId, 'api-balanced')).toContain(formulaId)
      const cell = cellButton(`업무 ${workloadId} · API api-balanced`)
      expect(cell).toHaveAttribute('aria-pressed', String(selected))
      expect(within(cell).getByText('배분값')).toBeInTheDocument()
      expect(cell).toHaveAccessibleDescription(
        'API 토큰 비용에 고정비 배분액이 포함된 값이다. 고정비 배분 방법은 금액 근거에서 확인할 수 있다.',
      )
    },
  )

  /** 미산정 금액의 확인된 부분 금액이다. 산정 금액이거나 확인된 부분 금액이 없으면, undefined를 반환한다. */
  const knownPartialOf = (cost: CostValueDto | undefined) =>
    cost?.status === 'unknown' ? cost.knownPartial?.amount : undefined

  /**
   * 대안의 단가를 없앤 기준정보다. gpu-rental은 1년 예약 단가를, seat-team은 연 결제 단가를 없애므로, 계산 엔진은
   * 시나리오의 단가 조건(1년 예약)에서 대안의 셀을 단가 없음으로 미산정 처리한다. 월 반복 비용을 지정하면, 대안에
   * 반복 비용도 추가한다.
   */
  const releaseWithoutPrice = (optionId: string, monthlyFee: string | undefined): ScopedRelease => {
    const release = releaseWithSeatOption()
    const recurringCosts: readonly RecurringCostTemplate[] =
      monthlyFee === undefined
        ? []
        : [{ component: 'software', basis: 'per_month', amount: d(monthlyFee) }]
    return {
      ...release,
      options: release.options.map((option) => {
        if (option.id !== optionId) {
          return option
        }
        if (option.kind === 'seat') {
          const prices = option.prices.filter(({ billing }) => billing !== 'annual')
          return { ...option, prices, recurringCosts }
        }
        if (option.kind === 'gpu' && option.acquisition.kind === 'rental') {
          const prices = option.acquisition.prices.filter(
            ({ pricingCondition }) => pricingCondition !== 'reserved_1_year',
          )
          return { ...option, acquisition: { ...option.acquisition, prices }, recurringCosts }
        }
        return option
      }),
    }
  }

  it.each([
    {
      kind: 'GPU',
      state: '확인된 금액이 없는 미산정',
      optionId: 'gpu-rental',
      optionName: 'GPU 임대',
      workloadId: 'analysis',
      idleFirstYear: false,
      monthlyFee: undefined,
      knownPartial: undefined,
      control: '업무 chat · 팀 좌석 구독',
    },
    {
      kind: 'GPU',
      state: '확인된 부분 금액이 $0인 미산정',
      optionId: 'gpu-rental',
      optionName: 'GPU 임대',
      workloadId: 'analysis',
      idleFirstYear: true,
      monthlyFee: undefined,
      knownPartial: '0',
      control: '업무 chat · 팀 좌석 구독',
    },
    {
      kind: 'GPU',
      state: '부분 금액만 확인된 미산정',
      optionId: 'gpu-rental',
      optionName: 'GPU 임대',
      workloadId: 'analysis',
      idleFirstYear: true,
      monthlyFee: '100',
      knownPartial: '1200',
      control: '업무 chat · 팀 좌석 구독',
    },
    {
      kind: '좌석형',
      state: '확인된 금액이 없는 미산정',
      optionId: 'seat-team',
      optionName: '팀 좌석 구독',
      workloadId: 'chat',
      idleFirstYear: false,
      monthlyFee: undefined,
      knownPartial: undefined,
      control: '업무 analysis · GPU 임대',
    },
    {
      kind: '좌석형',
      state: '확인된 부분 금액이 $0인 미산정',
      optionId: 'seat-team',
      optionName: '팀 좌석 구독',
      workloadId: 'chat',
      idleFirstYear: true,
      monthlyFee: undefined,
      knownPartial: '0',
      control: '업무 analysis · GPU 임대',
    },
    {
      kind: '좌석형',
      state: '부분 금액만 확인된 미산정',
      optionId: 'seat-team',
      optionName: '팀 좌석 구독',
      workloadId: 'chat',
      idleFirstYear: true,
      monthlyFee: '100',
      knownPartial: '1200',
      control: '업무 analysis · GPU 임대',
    },
  ])(
    '$kind 대안의 셀은 누적 금액을 산정하지 못하면, 배분값을 표시하지 않는다($state)',
    async ({
      optionId,
      optionName,
      workloadId,
      idleFirstYear,
      monthlyFee,
      knownPartial,
      control,
    }) => {
      // Arrange: chat은 좌석형 대안을, analysis는 GPU 대안을 선택하고, 한 대안의 단가를 없앤다. 대안을 선택한 업무의
      // 1년차 참여율이 0%이면, 1년차는 좌석 0석이나 GPU 0개로 산정되므로(반복 비용이 있으면, 반복 비용만 산정),
      // 셀의 확인된 부분 금액은 금액을 산정한 1년차의 금액이다.
      const scenario = syntheticScenario({
        selection: { chat: 'seat-team', analysis: 'gpu-rental', agent: 'api-flagship' },
      })
      const rates = scenario.workloads.find(
        (item) => item.workloadId === workloadId,
      )?.participationRates
      const fixture = await mixFixture(
        idleFirstYear
          ? withParticipation(scenario, { [workloadId]: { ...rates, Y1: '0' } })
          : scenario,
        releaseWithoutPrice(optionId, monthlyFee),
      )
      const cells = fixture.view.cells.filter((cell) => cell.optionId === optionId && cell.eligible)
      const selected = cells.find((cell) => cell.selected)
      expect(cells.length).toBeGreaterThan(1)
      expect(cells.every((cell) => cell.cumulative?.status === 'unknown')).toBe(true)
      expect(selected?.cumulative).toMatchObject({ status: 'unknown', reasonCode: 'MISSING_PRICE' })
      expect(knownPartialOf(selected?.cumulative)).toBe(knownPartial)

      // Act
      await renderMatrix(fixture)

      // Assert: 미산정 셀은 우위를 잃지 않으므로, 기본 상태와 모든 대안 표시 상태에서 대안의 셀을 모두 확인하고, 다른
      // 대안의 산정 셀과 비교한다.
      for (const showAll of [false, true]) {
        if (showAll) {
          await showAllOptions()
        }
        for (const cell of cells) {
          const button = cellButton(`업무 ${cell.workloadId} · ${optionName}`)
          expect(button).toHaveTextContent('미산정')
          expect(within(button).queryByText('배분값')).toBeNull()
        }
        expect(within(cellButton(control)).getByText('배분값')).toBeVisible()
      }
    },
  )
})

describe('MixMatrix 간소화 표시', () => {
  it('격자 위에 칸 선택 안내를 두고, 모델과 선택 시 차액은 칸의 상세 영역에 둔다', async () => {
    // Act
    await renderMatrix()

    // Assert
    const guide = screen.getByText(
      '칸을 눌러 업무별 배포 방식을 선택한다. 칸에 마우스를 올리거나 선택하면 모델과 선택 시 차액을 표시한다.',
    )
    expect(guide.compareDocumentPosition(table()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const cell = cellButton('업무 analysis · API api-balanced')
    const detail = cell.querySelector('[data-cell-detail]')
    expect(detail).not.toBeNull()
    expect(detail?.querySelector('[data-model-line]')).not.toBeNull()
    expect(detail).toHaveTextContent('선택 시')
    expect(cell.querySelector('[data-cell-amount]')?.closest('[data-cell-detail]')).toBeNull()
  })

  it('업무마다 누적 금액이 가장 낮은 칸을 업무 최저로 표시한다', async () => {
    // Act
    await renderMatrix()

    // Assert
    for (const row of within(table()).getAllByRole('row').slice(1)) {
      const lowest = within(row)
        .queryAllByRole('button')
        .filter((button) => button.hasAttribute('data-row-lowest'))
      expect(lowest.length, row.textContent ?? '').toBeGreaterThanOrEqual(1)
      for (const button of lowest) {
        expect(button).toHaveTextContent('업무 최저')
      }
    }
  })
})
