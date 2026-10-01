import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { CalculationFailure, ScenarioGate } from '@/presentation/components/scenario-gate'
import type { ScenarioLoadState } from '@/presentation/state/scenario-store'
import { syntheticScenario } from '../../../support/application'
import { createDecisionDraft } from '@/application/scenario/decision-draft'

function renderGate(state: ScenarioLoadState) {
  const onStartWithDefault = vi.fn()
  render(
    <ScenarioGate state={state} onStartWithDefault={onStartWithDefault}>
      {({ scenario }) => <p>시나리오 {scenario.releaseId}</p>}
    </ScenarioGate>,
  )
  return { onStartWithDefault }
}

const error = (
  code: 'SHARE_STATE_INVALID' | 'SHARE_STATE_VERSION_MISMATCH' | 'RELEASE_NOT_FOUND',
) => ({ status: 'error', error: { code, message: '설명', issues: [] } }) as const

describe('ScenarioGate', () => {
  it('빈 초안은 계산 화면을 호출하지 않고 업무 입력과 명시적인 예시 보기를 제공한다', async () => {
    const calculate = vi.fn(),
      example = vi.fn()
    render(
      <ScenarioGate
        state={{ status: 'draft', draft: createDecisionDraft('release') }}
        onStartWithDefault={example}
      >
        {calculate}
      </ScenarioGate>,
    )
    expect(calculate).not.toHaveBeenCalled()
    expect(screen.getByRole('link', { name: '업무·조건 입력' })).toHaveAttribute(
      'href',
      '/workloads',
    )
    expect(example).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: '예시 보기' }))
    expect(example).toHaveBeenCalledOnce()
  })
  it('시나리오를 준비하는 동안 상태를 알린다', () => {
    // Act
    renderGate({ status: 'loading' })

    // Assert
    expect(screen.getByRole('status')).toHaveTextContent('시나리오를 불러오는 중이다.')
  })

  it('준비한 시나리오로 화면을 표시한다', () => {
    // Act
    renderGate({ status: 'ready', scenario: syntheticScenario() })

    // Assert
    expect(screen.getByText('시나리오 synthetic-release')).toBeInTheDocument()
  })

  it.each<[Parameters<typeof error>[0], string]>([
    ['SHARE_STATE_INVALID', '공유 링크의 시나리오를 해석할 수 없다.'],
    ['SHARE_STATE_VERSION_MISMATCH', '다른 버전의 앱에서 만든 공유 링크다.'],
    ['RELEASE_NOT_FOUND', '시나리오를 준비할 수 없다(RELEASE_NOT_FOUND): 설명'],
  ])('복원할 수 없는 공유 상태는 기본값으로 대체하지 않고 사유를 알린다: %s', (code, text) => {
    // Act
    renderGate(error(code))

    // Assert
    expect(screen.getByRole('alert')).toHaveTextContent(text)
    expect(screen.queryByText(/시나리오 synthetic/)).not.toBeInTheDocument()
  })

  it('사용자가 기본 시나리오로 시작하기를 선택할 수 있다', async () => {
    // Arrange
    const { onStartWithDefault } = renderGate(error('SHARE_STATE_INVALID'))

    // Act
    await userEvent.click(screen.getByRole('button', { name: '기본 시나리오로 시작' }))

    // Assert
    expect(onStartWithDefault).toHaveBeenCalledOnce()
  })
})

describe('CalculationFailure', () => {
  it('입력 오류가 아닌 실패에는 입력 오류를 전제하지 않는 안내 문구를 표시한다', () => {
    // Act
    render(
      <CalculationFailure
        text="계산할 수 없다"
        error={{ code: 'RELEASE_NOT_FOUND', message: '기준정보 릴리스가 없다', issues: [] }}
        onStartWithDefault={vi.fn()}
      />,
    )

    // Assert
    expect(screen.getByRole('alert')).toHaveTextContent(
      '기본 시나리오로 다시 시작할 수 있다. 이 시나리오에서 바꾼 입력은 적용되지 않는다.',
    )
    expect(screen.getByRole('alert')).not.toHaveTextContent('입력 오류를 고치려면')
  })

  it('같은 경로와 코드의 오류가 여러 번 있어도 모두 표시한다', () => {
    // Arrange
    const issue = {
      path: 'workloads.ghost',
      code: 'UNKNOWN_WORKLOAD',
      message: '기준정보에 없는 업무다',
    }
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined)

    // Act
    render(
      <CalculationFailure
        text="계산할 수 없다"
        error={{ code: 'INVALID_SCENARIO', message: '입력 오류', issues: [issue, issue] }}
      />,
    )

    // Assert
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
    expect(errorLog).not.toHaveBeenCalled()
    errorLog.mockRestore()
  })
})
