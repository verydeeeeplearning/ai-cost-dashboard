import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { FieldIssue } from '@/application/errors'
import { ScenarioPanel } from '@/presentation/components/scenario-panel'
import { mixFixture } from '../../../support/presentation'

/** 부모 화면처럼 입력 상태를 보관하고 변경 내용을 기록한다. */
function Harness({
  initial,
  overview,
  issues = [],
  onChange,
}: {
  readonly initial: ScenarioInput
  readonly overview: Awaited<ReturnType<typeof mixFixture>>['overview']
  readonly issues?: readonly FieldIssue[]
  readonly onChange: (scenario: ScenarioInput) => void
}) {
  const [scenario, setScenario] = useState(initial)
  return (
    <ScenarioPanel
      scenario={scenario}
      overview={overview}
      issues={issues}
      onChange={(next) => {
        setScenario(next)
        onChange(next)
      }}
    />
  )
}

async function renderPanel(issues: readonly FieldIssue[] = []) {
  const { scenario, overview } = await mixFixture()
  const onChange = vi.fn<(scenario: ScenarioInput) => void>()
  render(<Harness initial={scenario} overview={overview} issues={issues} onChange={onChange} />)
  const last = () => onChange.mock.calls.at(-1)?.[0]
  return { onChange, last }
}

describe('ScenarioPanel', () => {
  it('기간별 직원 수와 업무별 참여율을 백분율로 표시한다', async () => {
    // Act
    await renderPanel()

    // Assert
    expect(screen.getByLabelText('1년차 직원 수')).toHaveValue('1000')
    expect(screen.getByLabelText('업무 chat 1년차 참여율(%)')).toHaveValue('50')
    expect(screen.getByLabelText('업무 analysis 2년차 참여율(%)')).toHaveValue('20')
  })

  it('직원 수를 바꾸면 바꾼 시나리오를 전달한다', async () => {
    // Arrange
    const { last } = await renderPanel()
    const input = screen.getByLabelText('2년차 직원 수')

    // Act
    await userEvent.clear(input)
    await userEvent.type(input, '2500')

    // Assert
    expect(last()?.periods).toEqual([
      { periodId: 'Y1', employees: '1000' },
      { periodId: 'Y2', employees: '2500' },
    ])
  })

  it('참여율 백분율을 비율로 바꿔 전달한다', async () => {
    // Arrange
    const { last } = await renderPanel()
    const input = screen.getByLabelText('업무 chat 1년차 참여율(%)')

    // Act
    await userEvent.clear(input)
    await userEvent.type(input, '150')

    // Assert
    expect(last()?.workloads[0]?.participationRates).toEqual({ Y1: '1.5', Y2: '0.5' })
  })

  it('입력 오류는 해당 입력 옆에 표시하고 입력을 오류 상태로 표시한다', async () => {
    // Act
    await renderPanel([
      { path: 'workloads.chat.participationRates.Y1', code: 'OUT_OF_RANGE', message: '범위' },
      { path: 'periods.Y2.employees', code: 'INVALID_DECIMAL', message: '형식' },
    ])

    // Assert
    const rate = screen.getByLabelText('업무 chat 1년차 참여율(%)')
    expect(rate).toHaveAttribute('aria-invalid', 'true')
    expect(rate).toHaveAccessibleDescription('0%~100% 사이로 입력한다')
    expect(screen.getByLabelText('2년차 직원 수')).toHaveAccessibleDescription('숫자로 입력한다')
    expect(screen.getByLabelText('1년차 직원 수')).toHaveAttribute('aria-invalid', 'false')
  })

  it('입력 항목에 연결할 수 없는 오류는 패널 위에 알린다', async () => {
    // Act
    await renderPanel([{ path: 'selection.agent', code: 'INELIGIBLE_OPTION', message: '조건' }])

    // Assert
    expect(screen.getByRole('alert')).toHaveTextContent(
      '업무 agent: 업무 조건을 충족하지 않는 배포 방식을 선택했다',
    )
  })

  it('요구 품질 등급을 미설정으로 바꾸면 요구 등급이 없는 시나리오를 전달한다', async () => {
    // Arrange
    const { last } = await renderPanel()

    // Act
    await userEvent.selectOptions(
      screen.getByLabelText('업무 chat 요구 품질 등급'),
      '품질 조건 미설정(결론 표시 안 함)',
    )

    // Assert
    expect(last()?.workloads[0]?.requiredTier).toBeNull()
  })

  it('데이터 처리 조건과 GPU 단가 조건을 바꾼다', async () => {
    // Arrange
    const { last } = await renderPanel()

    // Act
    await userEvent.selectOptions(
      screen.getByLabelText('업무 analysis 데이터 처리 조건'),
      '자체 관리 환경 필요',
    )
    await userEvent.selectOptions(screen.getByLabelText('GPU 단가 조건'), '온디맨드')

    // Assert
    expect(last()?.workloads[1]?.dataRequirement).toBe('self_managed_only')
    expect(last()?.pricingCondition).toBe('on_demand')
  })

  it('업무마다 기준정보의 기본 품질 등급을 안내한다', async () => {
    // Act
    await renderPanel()

    // Assert
    expect(screen.getByText('기준정보 기본값: Flagship')).toBeInTheDocument()
  })
})
