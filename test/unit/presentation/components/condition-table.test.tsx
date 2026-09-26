import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { FieldIssue } from '@/application/errors'
import { ConditionTable } from '@/presentation/components/condition-table'
import {
  RESPONSE_TARGET_50,
  syntheticScenario,
  taskScenario,
  taskSetRelease,
  withWorkload,
} from '../../../support/application'
import { mixFixture } from '../../../support/presentation'

type Overview = Awaited<ReturnType<typeof mixFixture>>['overview']

/** 부모 화면처럼 입력 상태를 보관하고 변경 내용을 기록한다. */
function Harness({
  initial,
  overview,
  issues = [],
  onChange,
}: {
  readonly initial: ScenarioInput
  readonly overview: Overview
  readonly issues?: readonly FieldIssue[]
  readonly onChange: (scenario: ScenarioInput) => void
}) {
  const [scenario, setScenario] = useState(initial)
  return (
    <ConditionTable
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

/**
 * 표를 표시한다. 입력에 오류가 있으면 화면은 마지막으로 계산한 개요를 사용하므로, 개요를 계산한 시나리오를
 * 따로 지정할 수 있다.
 */
async function renderTable(
  issues: readonly FieldIssue[] = [],
  scenario: ScenarioInput = syntheticScenario(),
  calculatedScenario: ScenarioInput = scenario,
) {
  const { overview } = await mixFixture(calculatedScenario)
  const onChange = vi.fn<(scenario: ScenarioInput) => void>()
  render(<Harness initial={scenario} overview={overview} issues={issues} onChange={onChange} />)
  const last = () => onChange.mock.calls.at(-1)?.[0]
  return { onChange, last }
}

describe('ConditionTable', () => {
  it('업무를 행으로 두고 조건과 수요 가정을 한 표에 표시한다', async () => {
    // Act
    await renderTable()

    // Assert
    const table = screen.getByRole('table', { name: '업무 조건과 수요 가정' })
    expect(table).toBeInTheDocument()
    expect(screen.getAllByRole('rowheader').map((cell) => cell.textContent)).toEqual([
      expect.stringContaining('업무 chat'),
      expect.stringContaining('업무 analysis'),
      expect.stringContaining('업무 agent'),
    ])
    expect(screen.getByLabelText('1년차 직원 수')).toHaveValue('1000')
    expect(screen.getByLabelText('업무 chat 1년차 참여율(%)')).toHaveValue('50')
    expect(screen.getByLabelText('업무 analysis 2년차 참여율(%)')).toHaveValue('20')
    expect(screen.getByLabelText('업무 chat 1인당 일 요청 수')).toHaveValue('10')
    expect(screen.getByLabelText('업무 analysis 요청당 입력 토큰')).toHaveValue('2000')
    expect(screen.getByLabelText('업무 analysis 요청당 출력 토큰')).toHaveValue('500')
    expect(screen.getByLabelText('업무 agent 배수')).toHaveValue('1')
    expect(screen.getByLabelText('업무 agent 월 근무일')).toHaveValue('20')
  })

  it('직원 수를 바꾸면 바꾼 시나리오를 전달한다', async () => {
    // Arrange
    const { last } = await renderTable()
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
    const { last } = await renderTable()
    const input = screen.getByLabelText('업무 chat 1년차 참여율(%)')

    // Act
    await userEvent.clear(input)
    await userEvent.type(input, '150')

    // Assert
    expect(last()?.workloads[0]?.participationRates).toEqual({ Y1: '1.5', Y2: '0.5' })
  })

  it('수요 가정을 바꾸면 그 업무의 바꾼 항목만 시나리오에 기록한다', async () => {
    // Arrange
    const { last } = await renderTable()
    const input = screen.getByLabelText('업무 chat 1인당 일 요청 수')

    // Act
    await userEvent.clear(input)
    await userEvent.type(input, '12')

    // Assert
    expect(last()?.workloads[0]?.demand).toEqual({ requestsPerUserPerDay: '12' })
    expect(last()?.workloads[1]?.demand).toBeUndefined()
  })

  it('기준정보 값과 다른 수요 가정은 사용자 입력으로 표시하고 기준값을 함께 알린다', async () => {
    // Act
    await renderTable(
      [],
      withWorkload(syntheticScenario(), 'chat', {
        demand: { requestsPerUserPerDay: '12', multiplier: '1.2' },
      }),
    )

    // Assert
    const input = screen.getByLabelText('업무 chat 1인당 일 요청 수')
    expect(input).toHaveValue('12')
    expect(input).toHaveAccessibleDescription('사용자 입력 · 기준값 10')
    expect(input).toHaveAttribute('data-user-input', 'true')
    expect(screen.getByLabelText('업무 chat 요청당 입력 토큰')).not.toHaveAccessibleDescription(
      /사용자 입력/,
    )
    expect(
      screen.queryByRole('button', { name: '업무 chat 요청당 입력 토큰 기준값으로 되돌리기' }),
    ).not.toBeInTheDocument()
  })

  it('되돌리기 버튼은 입력 칸 옆이 아니라 입력 아래의 설명 줄에서 설명 앞에 배치해, 값을 바꿔도 열 폭이 늘어나지 않게 한다', async () => {
    // Act
    await renderTable(
      [],
      withWorkload(syntheticScenario(), 'chat', { demand: { requestsPerUserPerDay: '12' } }),
    )

    // Assert: 입력 칸을 감싼 요소에는 버튼이 없고, 버튼과 기준값 설명은 입력 칸 다음의 같은 요소 안에 있다. 또한 버튼은
    // 설명 앞에 있으므로 입력 칸 바로 아래의 왼쪽 끝에 표시된다.
    const input = screen.getByLabelText('업무 chat 1인당 일 요청 수')
    const button = screen.getByRole('button', {
      name: '업무 chat 1인당 일 요청 수 기준값으로 되돌리기',
    })
    const note = screen.getByText('기준값 10', { exact: false })
    expect(input.parentElement).not.toContainElement(button)
    expect(button.parentElement).toContainElement(note)
    expect(input.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(button.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('되돌리기 버튼을 누르면 그 항목만 기준값으로 되돌린다', async () => {
    // Arrange
    const { last } = await renderTable(
      [],
      withWorkload(syntheticScenario(), 'chat', {
        demand: { requestsPerUserPerDay: '12', multiplier: '1.2' },
      }),
    )

    // Act
    await userEvent.click(
      screen.getByRole('button', { name: '업무 chat 1인당 일 요청 수 기준값으로 되돌리기' }),
    )

    // Assert
    expect(last()?.workloads[0]?.demand).toEqual({ multiplier: '1.2' })
    const input = screen.getByLabelText('업무 chat 1인당 일 요청 수')
    expect(input).toHaveValue('10')
    expect(input).not.toHaveAccessibleDescription(/사용자 입력/)
    expect(screen.getByLabelText('업무 chat 배수')).toHaveAccessibleDescription(
      '사용자 입력 · 기준값 1',
    )
  })

  it('기준값과 같은 값을 입력하면 수요 가정 입력에서 뺀다', async () => {
    // Arrange
    const { last } = await renderTable(
      [],
      withWorkload(syntheticScenario(), 'chat', { demand: { requestsPerUserPerDay: '12' } }),
    )
    const input = screen.getByLabelText('업무 chat 1인당 일 요청 수')

    // Act
    await userEvent.clear(input)
    await userEvent.type(input, '10')

    // Assert
    expect(last()?.workloads[0]).not.toHaveProperty('demand')
  })

  it('입력 오류는 해당 입력에 연결해 표시하고 입력을 오류 상태로 표시한다', async () => {
    // Act
    await renderTable([
      { path: 'workloads.chat.participationRates.Y1', code: 'OUT_OF_RANGE', message: '범위' },
      { path: 'periods.Y2.employees', code: 'INVALID_DECIMAL', message: '형식' },
      { path: 'workloads.agent.demand.multiplier', code: 'OUT_OF_RANGE', message: '범위' },
      {
        path: 'workloads.agent.demand.workingDaysPerMonth',
        code: 'OUT_OF_RANGE',
        message: '범위',
      },
    ])

    // Assert
    const rate = screen.getByLabelText('업무 chat 1년차 참여율(%)')
    expect(rate).toHaveAttribute('aria-invalid', 'true')
    expect(rate).toHaveAccessibleDescription('0%~100% 사이로 입력한다')
    expect(screen.getByLabelText('2년차 직원 수')).toHaveAccessibleDescription('숫자로 입력한다')
    expect(screen.getByLabelText('1년차 직원 수')).toHaveAttribute('aria-invalid', 'false')
    expect(screen.getByLabelText('업무 agent 배수')).toHaveAccessibleDescription(
      '0보다 큰 숫자로 입력한다',
    )
    expect(screen.getByLabelText('업무 agent 월 근무일')).toHaveAccessibleDescription(
      '0~31 사이로 입력한다',
    )
  })

  it('입력 항목에 연결할 수 없는 오류는 표 위에 알린다', async () => {
    // Act
    await renderTable([{ path: 'selection.agent', code: 'INELIGIBLE_OPTION', message: '조건' }])

    // Assert
    expect(screen.getByRole('alert')).toHaveTextContent(
      '업무 agent: 업무 조건을 충족하지 않는 배포 방식을 선택했다',
    )
  })

  it('요구 품질 등급을 미설정으로 바꾸면 요구 등급이 없는 시나리오를 전달한다', async () => {
    // Arrange
    const { last } = await renderTable()

    // Act
    await userEvent.selectOptions(
      screen.getByLabelText('업무 chat 요구 품질 등급'),
      '품질 조건 미설정(결론 표시 안 함)',
    )

    // Assert
    expect(last()?.workloads[0]?.requiredTier).toBeNull()
  })

  it('데이터 처리 조건과 단가 조건을 바꾼다', async () => {
    // Arrange
    const { last } = await renderTable()

    // Act
    await userEvent.selectOptions(
      screen.getByLabelText('업무 analysis 데이터 처리 조건'),
      '자체 관리 환경 필요',
    )
    await userEvent.selectOptions(screen.getByLabelText('단가 조건'), '온디맨드')

    // Assert
    expect(last()?.workloads[1]?.dataRequirement).toBe('self_managed_only')
    expect(last()?.pricingCondition).toBe('on_demand')
  })

  it('단가 조건의 설명은 GPU 임대 대안과 좌석형 구독의 결제 방식에 적용하는 규칙을 알린다', async () => {
    // Act
    await renderTable()

    // Assert
    expect(screen.getByLabelText('단가 조건')).toHaveAccessibleDescription(
      '모든 GPU 임대 대안에 같은 단가 조건을 적용한다. 또한 좌석형 구독은 1년 예약과 3년 약정이면 연 결제 단가를, 온디맨드와 1개월 예약이면 월 결제 단가를 적용한다.',
    )
  })

  it('요구 품질 등급이 기준정보와 다르면 기준정보 기본값을 함께 표시한다', async () => {
    // Act
    await renderTable([], withWorkload(syntheticScenario(), 'agent', { requiredTier: 'balanced' }))

    // Assert
    expect(screen.getByLabelText('업무 agent 요구 품질 등급')).toHaveAccessibleDescription(
      '기준정보 기본값: Flagship',
    )
    expect(screen.getByLabelText('업무 chat 요구 품질 등급')).not.toHaveAccessibleDescription(
      /기준정보/,
    )
  })

  it('업무의 월 토큰 수요를 기간별로 함께 보여준다', async () => {
    // Act
    await renderTable()

    // Assert
    expect(screen.getByRole('row', { name: /업무 chat/ })).toHaveTextContent('200M')
  })

  it('짧은 값을 입력하는 칸만 좁은 입력 칸으로 표시하고, 토큰 수 입력 칸은 기본 폭을 유지한다', async () => {
    // Act
    await renderTable()

    // Assert
    const sizeOf = (label: string) =>
      screen.getByLabelText(label, { exact: true }).getAttribute('data-size')
    expect(
      [
        '업무 chat 1년차 참여율(%)',
        '업무 chat 2년차 참여율(%)',
        '업무 chat 1인당 일 요청 수',
        '업무 chat 배수',
        '업무 chat 월 근무일',
        '업무 chat 응답 출력 토큰',
        '업무 chat 응답 완료 시간(초)',
      ].map(sizeOf),
    ).toEqual(Array(7).fill('compact'))
    expect(
      ['업무 chat 요청당 입력 토큰', '업무 chat 요청당 출력 토큰', '1년차 직원 수'].map(sizeOf),
    ).toEqual([null, null, null])
  })
})

describe('ConditionTable 응답 속도 목표', () => {
  const outputTokens = () => screen.getByLabelText('업무 chat 응답 출력 토큰', { exact: true })
  const seconds = () => screen.getByLabelText('업무 chat 응답 완료 시간(초)', { exact: true })
  const chatOf = (scenario: ScenarioInput | undefined) =>
    scenario?.workloads.find(({ workloadId }) => workloadId === 'chat')

  it('출력 토큰 수와 완료 시간을 입력하면 응답 속도 목표로 기록한다', async () => {
    // Arrange
    const { last } = await renderTable()

    // Act
    await userEvent.type(outputTokens(), '500')

    // Assert
    expect(chatOf(last())?.responseTarget).toEqual({ outputTokens: '500', completionSeconds: '' })

    // Act
    await userEvent.type(seconds(), '10')

    // Assert
    expect(chatOf(last())?.responseTarget).toEqual({
      outputTokens: '500',
      completionSeconds: '10',
    })
  })

  it('응답 속도 목표가 있으면 사용자당 초당 토큰으로 바꾼 응답 속도를 함께 표시한다', async () => {
    // Act
    await renderTable(
      [],
      withWorkload(syntheticScenario(), 'chat', { responseTarget: RESPONSE_TARGET_50 }),
    )

    // Assert
    expect(seconds()).toHaveAccessibleDescription('응답 속도 50 토큰/초')
  })

  it('출력 토큰 수와 완료 시간을 모두 지우면 응답 속도 목표를 뺀다', async () => {
    // Arrange
    const { last } = await renderTable(
      [],
      withWorkload(syntheticScenario(), 'chat', { responseTarget: RESPONSE_TARGET_50 }),
    )

    // Act
    await userEvent.clear(outputTokens())
    await userEvent.clear(seconds())

    // Assert
    expect(chatOf(last())).not.toHaveProperty('responseTarget')
  })

  it('응답 속도 목표의 범위 오류를 입력에 연결하고, 이전 입력의 응답 속도는 표시하지 않는다', async () => {
    // Act
    await renderTable(
      [
        {
          path: 'workloads.chat.responseTarget.completionSeconds',
          code: 'OUT_OF_RANGE',
          message: '허용 범위를 벗어났다',
        },
      ],
      withWorkload(syntheticScenario(), 'chat', {
        responseTarget: { outputTokens: '500', completionSeconds: '4000' },
      }),
      withWorkload(syntheticScenario(), 'chat', { responseTarget: RESPONSE_TARGET_50 }),
    )

    // Assert
    expect(seconds()).toHaveAttribute('aria-invalid', 'true')
    expect(seconds()).toHaveAccessibleDescription('0보다 크고 3,600 이하로 입력한다')
  })

  it('다른 항목의 오류로 계산하지 못한 목표는 마지막으로 계산한 응답 속도를 표시하지 않는다', async () => {
    // Act: 마지막 계산의 목표는 500토큰 ÷ 10초이고, 현재 입력은 500토큰 ÷ 5초다.
    await renderTable(
      [
        {
          path: 'periods.Y1.employees',
          code: 'INVALID_DECIMAL',
          message: '10진 숫자 형식이 아니다',
        },
      ],
      withWorkload(syntheticScenario(), 'chat', {
        responseTarget: { outputTokens: '500', completionSeconds: '5' },
      }),
      withWorkload(syntheticScenario(), 'chat', { responseTarget: RESPONSE_TARGET_50 }),
    )

    // Assert
    expect(seconds()).not.toHaveAccessibleDescription('응답 속도 50 토큰/초')
    expect(seconds()).toHaveAccessibleDescription('')
  })

  it('표기만 다른 같은 목표는 마지막으로 계산한 응답 속도를 표시한다', async () => {
    // Act
    await renderTable(
      [],
      withWorkload(syntheticScenario(), 'chat', {
        responseTarget: { outputTokens: '500.0', completionSeconds: '10' },
      }),
      withWorkload(syntheticScenario(), 'chat', { responseTarget: RESPONSE_TARGET_50 }),
    )

    // Assert
    expect(seconds()).toHaveAccessibleDescription('응답 속도 50 토큰/초')
  })

  it('출력 토큰 수의 범위 오류는 출력 토큰 수의 허용 범위를 알린다', async () => {
    // Act
    await renderTable(
      [
        {
          path: 'workloads.chat.responseTarget.outputTokens',
          code: 'OUT_OF_RANGE',
          message: '허용 범위를 벗어났다',
        },
      ],
      withWorkload(syntheticScenario(), 'chat', {
        responseTarget: { outputTokens: '200000', completionSeconds: '10' },
      }),
      syntheticScenario(),
    )

    // Assert
    expect(outputTokens()).toHaveAttribute('aria-invalid', 'true')
    expect(outputTokens()).toHaveAccessibleDescription('0보다 크고 100,000 이하로 입력한다')
  })
})

describe('ConditionTable 업무별 사용자 수', () => {
  async function renderTaskTable(issues: readonly FieldIssue[] = []) {
    const scenario = taskScenario()
    const { overview } = await mixFixture(scenario, taskSetRelease())
    const onChange = vi.fn<(scenario: ScenarioInput) => void>()
    render(<Harness initial={scenario} overview={overview} issues={issues} onChange={onChange} />)
    return { last: () => onChange.mock.calls.at(-1)?.[0] }
  }
  const usersInput = () => screen.getByLabelText('업무 draft 연간 사용자 수', { exact: true })

  it('업무별 사용자 수를 사용하는 업무는 기간별 참여율 대신 기간별 사용자 수를 입력받는다', async () => {
    // Act
    await renderTaskTable()

    // Assert
    expect(screen.getByRole('columnheader', { name: '사용자 수(명)' })).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: '참여율(%)' })).toBeNull()
    expect(usersInput()).toHaveValue('400')
    expect(usersInput()).not.toHaveAttribute('data-size')
    expect(screen.queryByLabelText(/참여율/)).toBeNull()
    expect(screen.getByLabelText('연간 직원 수')).toHaveValue('500')
  })

  it('사용자 수를 바꾸면 업무별 사용자 수로 기록한다', async () => {
    // Arrange
    const { last } = await renderTaskTable()

    // Act
    await userEvent.clear(usersInput())
    await userEvent.type(usersInput(), '450')

    // Assert
    const draft = last()?.workloads.find(({ workloadId }) => workloadId === 'draft')
    expect(draft?.users).toEqual({ annual: '450' })
    expect(draft).not.toHaveProperty('participationRates')
  })

  it('사용자 수의 범위 오류를 입력에 연결한다', async () => {
    // Act
    await renderTaskTable([
      {
        path: 'workloads.draft.users.annual',
        code: 'OUT_OF_RANGE',
        message: '허용 범위를 벗어났다',
      },
    ])

    // Assert
    expect(usersInput()).toHaveAttribute('aria-invalid', 'true')
    expect(usersInput()).toHaveAccessibleDescription('0 이상으로 입력한다')
  })

  it('사용자 수가 기간 직원 수를 넘는 오류를 사용자 수 입력에 연결한다', async () => {
    // Act
    await renderTaskTable([
      {
        path: 'workloads.draft.users.annual',
        code: 'EXCEEDS_EMPLOYEES',
        message: '업무 사용자 수는 기간 직원 수를 넘을 수 없다',
      },
    ])

    // Assert
    expect(usersInput()).toHaveAttribute('aria-invalid', 'true')
    expect(usersInput()).toHaveAccessibleDescription('직원 수 이하로 입력한다')
  })
})
