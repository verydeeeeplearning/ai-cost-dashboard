import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { BuildDeploymentMix } from '@/application/use-cases/build-deployment-mix'
import { CalculateScenario } from '@/application/use-cases/calculate-scenario'
import { MixBuilder, type MixServices } from '@/presentation/components/mix-builder'
import {
  FakeHasher,
  FakeReferenceDataRepository,
  syntheticScenario,
} from '../../../support/application'

function services(): MixServices {
  const dependencies = {
    referenceData: new FakeReferenceDataRepository(),
    hasher: new FakeHasher(),
  }
  const calculate = new CalculateScenario(dependencies)
  const mix = new BuildDeploymentMix(dependencies)
  return {
    calculateScenario: (input) => calculate.execute(input),
    buildDeploymentMix: (input) => mix.execute(input),
  }
}

async function renderBuilder() {
  const onScenarioChange = vi.fn<(scenario: ScenarioInput) => void>()
  render(
    <MixBuilder
      initialScenario={syntheticScenario()}
      services={services()}
      onScenarioChange={onScenarioChange}
    />,
  )
  await screen.findByRole('table', { name: '업무별 배포 방식 조합' })
  return { onScenarioChange }
}

const total = () => screen.getByTestId('selected-total')

/** 처음 계산에서 받은 입력 오류다. 업무 사용자 수가 기간 직원 수를 넘는다. */
const INVALID = {
  ok: false,
  error: {
    code: 'INVALID_SCENARIO',
    message: '시나리오 입력이 규칙을 벗어났다.',
    issues: [
      {
        path: 'workloads.chat.users.Y1',
        code: 'EXCEEDS_EMPLOYEES',
        message: '업무 사용자 수는 기간 직원 수를 넘을 수 없다',
      },
    ],
  },
} as const

describe('MixBuilder', () => {
  it('기본 시나리오의 조합 표와 선택 조합 합계를 표시한다', async () => {
    // Act
    await renderBuilder()

    // Assert
    expect(total()).toHaveTextContent('$35.5K')
    expect(screen.getByRole('table', { name: '업무 조건과 수요 가정' })).toBeInTheDocument()
  })

  it('계산 상태, 선택 조합 합계, 조합 표, 계산 조건 순서로 읽는다', async () => {
    // Act
    await renderBuilder()

    // Assert
    const follows = (first: Node, second: Node) =>
      (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
    const status = screen.getByRole('status', { name: '계산 상태' })
    const summary = screen.getByRole('heading', { name: '선택 조합 합계' })
    const matrix = screen.getByRole('table', { name: '업무별 배포 방식 조합' })
    const conditions = screen.getByRole('table', { name: '업무 조건과 수요 가정' })
    expect(follows(status, summary)).toBe(true)
    expect(follows(summary, matrix)).toBe(true)
    expect(follows(matrix, conditions)).toBe(true)
  })

  it('수요 가정을 바꾸면 합계를 다시 계산한다', async () => {
    // Arrange
    await renderBuilder()
    const input = screen.getByLabelText('업무 chat 1인당 일 요청 수')

    // Act
    await userEvent.clear(input)
    await userEvent.type(input, '20')

    // Assert
    await waitFor(() => expect(total()).toHaveTextContent('$46.3K'))
  })

  it('열 머리글의 운영 준비 조건 버튼을 누르면 조건을 열고 닫는다', async () => {
    // Arrange
    await renderBuilder()

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'GPU 임대 운영 준비 조건 보기' }))
    const dialog = screen.getByRole('dialog', { name: 'GPU 임대 운영 준비 조건' })
    const text = dialog.textContent
    await userEvent.click(within(dialog).getByRole('button', { name: '닫기' }))

    // Assert
    expect(text).toContain('12개월')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('다른 칸을 선택하면 합계를 다시 계산하고 바뀐 시나리오를 알린다', async () => {
    // Arrange
    const { onScenarioChange } = await renderBuilder()

    // Act
    await userEvent.click(
      screen.getByRole('button', { name: /^업무 analysis · API api-balanced:/ }),
    )

    // Assert
    await waitFor(() => expect(total()).toHaveTextContent('$19.1K'))
    expect(onScenarioChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        selection: { chat: 'api-basic', analysis: 'api-balanced', agent: 'api-flagship' },
      }),
    )
  })

  it('입력 오류가 있으면 오류를 표시하고 이전 결과를 이전 입력 기준으로 표시한다', async () => {
    // Arrange
    await renderBuilder()
    const input = screen.getByLabelText('업무 chat 1년차 참여율(%)')

    // Act
    await userEvent.clear(input)
    await userEvent.type(input, '150')

    // Assert
    expect(await screen.findByText('0~100% 사이로 입력한다')).toBeInTheDocument()
    expect(screen.getByRole('status', { name: '계산 상태' })).toHaveTextContent(
      '입력 오류를 고치면 다시 계산한다. 아래 결과는 이전 입력 기준이다.',
    )
    expect(screen.getByTestId('mix-results')).toHaveAttribute('data-stale', 'true')
  })

  it('근거 버튼을 누르면 칸의 근거 보기를 열고 닫는다', async () => {
    // Arrange
    await renderBuilder()

    // Act
    await userEvent.click(
      screen.getByRole('button', { name: '업무 analysis · GPU 임대 금액 근거 보기' }),
    )
    const dialog = screen.getByRole('dialog', { name: '업무 analysis · GPU 임대 금액 근거' })
    const headings = within(dialog).getAllByRole('heading', { level: 3 })
    await userEvent.click(within(dialog).getByRole('button', { name: '닫기' }))

    // Assert
    expect(headings.map((heading) => heading.textContent)).toEqual([
      expect.stringContaining('1년차'),
      expect.stringContaining('2년차'),
    ])
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('선택 조합 합계의 근거 보기에서 대안별 기간 비용과 누적 산식을 확인한다', async () => {
    // Arrange
    const user = userEvent.setup()
    await renderBuilder()

    // Act
    await user.click(screen.getByRole('button', { name: '선택 조합 합계 근거 보기' }))

    // Assert
    const dialog = screen.getByRole('dialog', { name: '선택 조합 합계 근거' })
    expect(within(dialog).getByText('1년차 · GPU 임대')).toBeInTheDocument()
    expect(within(dialog).getByText('누적 비용')).toBeInTheDocument()

    // Act
    await user.click(within(dialog).getByRole('button', { name: '닫기' }))

    // Assert
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('처음 계산에서 입력 오류가 있으면 오류 항목을 알리고, 기본 시나리오로 다시 시작할 수 있게 한다', async () => {
    // Arrange: 입력 오류가 있는 시나리오를 새로 고치면 이전 결과가 없으므로 계산 조건 표를 그릴 수 없다.
    const onStartWithDefault = vi.fn()
    const failing: MixServices = {
      calculateScenario: async () => INVALID,
      buildDeploymentMix: async () => INVALID,
    }
    render(
      <MixBuilder
        initialScenario={syntheticScenario()}
        services={failing}
        onStartWithDefault={onStartWithDefault}
      />,
    )
    const alert = await screen.findByRole('alert')

    // Act
    await userEvent.click(within(alert).getByRole('button', { name: '기본 시나리오로 시작' }))

    // Assert
    expect(within(alert).getByRole('listitem')).toHaveTextContent(
      '업무 사용자 수는 기간 직원 수를 넘을 수 없다',
    )
    expect(onStartWithDefault).toHaveBeenCalledOnce()
  })

  it('계산할 수 없으면 오류 코드와 함께 알린다', async () => {
    // Arrange
    const failing: MixServices = {
      calculateScenario: async () => ({
        ok: false,
        error: { code: 'RELEASE_NOT_FOUND', message: '없는 릴리스', issues: [] },
      }),
      buildDeploymentMix: async () => ({
        ok: false,
        error: { code: 'RELEASE_NOT_FOUND', message: '없는 릴리스', issues: [] },
      }),
    }

    // Act
    render(<MixBuilder initialScenario={syntheticScenario()} services={failing} />)

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent('RELEASE_NOT_FOUND')
  })
})

describe('MixBuilder 예상하지 못한 오류', () => {
  it('처음 계산에서 유스케이스가 예외를 던지면 계산 중 상태에 남지 않고 새로 고침을 안내한다', async () => {
    // Arrange
    const failing: MixServices = {
      calculateScenario: () => Promise.reject(new Error('결함')),
      buildDeploymentMix: () => Promise.reject(new Error('결함')),
    }

    // Act
    render(<MixBuilder initialScenario={syntheticScenario()} services={failing} />)

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '계산할 수 없다(UNEXPECTED_ERROR): 예상하지 못한 오류가 발생했다. 페이지를 새로 고친 뒤 다시 시도한다.',
    )
    expect(screen.queryByText('기준정보를 불러와 계산하는 중이다.')).not.toBeInTheDocument()
  })

  it('다시 계산에서 유스케이스가 예외를 던지면 입력 오류가 아니라 이전 입력 기준 결과를 표시한다고 알린다', async () => {
    // Arrange
    const working = services()
    let broken = false
    const flaky: MixServices = {
      calculateScenario: (input) =>
        broken ? Promise.reject(new Error('결함')) : working.calculateScenario(input),
      buildDeploymentMix: (input) =>
        broken ? Promise.reject(new Error('결함')) : working.buildDeploymentMix(input),
    }
    render(<MixBuilder initialScenario={syntheticScenario()} services={flaky} />)
    const input = await screen.findByLabelText('업무 chat 1년차 참여율(%)')
    broken = true

    // Act
    await userEvent.clear(input)
    await userEvent.type(input, '50')

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent('UNEXPECTED_ERROR')
    expect(screen.getByRole('status', { name: '계산 상태' })).toHaveTextContent(
      '다시 계산하지 못해 이전 입력 기준 결과를 표시한다.',
    )
    expect(screen.getByTestId('mix-results')).toHaveAttribute('data-stale', 'true')
    for (const value of ['51', '52']) {
      await userEvent.clear(input)
      await userEvent.type(input, value)
      await screen.findByRole('alert')
      expect(screen.getAllByRole('alert')).toHaveLength(1)
    }
  })
})

describe('MixBuilder 표시 통화', () => {
  it('문맥 막대에서 바꾼 표시 통화와 환율을 반영하고, 화면에서 바꾼 다른 입력은 유지한다', async () => {
    // Arrange: 화면에서 수요 가정을 바꾼다.
    const onScenarioChange = vi.fn<(scenario: ScenarioInput) => void>()
    const used = services()
    const { rerender } = render(
      <MixBuilder
        initialScenario={syntheticScenario()}
        services={used}
        onScenarioChange={onScenarioChange}
      />,
    )
    await screen.findByRole('table', { name: '업무별 배포 방식 조합' })
    const input = screen.getByLabelText('업무 chat 1인당 일 요청 수')
    await userEvent.clear(input)
    await userEvent.type(input, '20')
    await waitFor(() => expect(total()).toHaveTextContent('$46.3K'))
    const edited = onScenarioChange.mock.calls.at(-1)?.[0]
    if (edited === undefined) throw new Error('시나리오 변경이 기록되지 않았다')

    // Act: 문맥 막대가 저장소의 시나리오에 표시 통화와 환율을 기록한다.
    rerender(
      <MixBuilder
        initialScenario={{ ...edited, displayCurrency: 'KRW', exchangeRate: '1400' }}
        services={used}
        onScenarioChange={onScenarioChange}
      />,
    )

    // Assert
    await waitFor(() => expect(total()).toHaveTextContent('₩'))
    const latest = onScenarioChange.mock.calls.at(-1)?.[0]
    expect(latest).toMatchObject({ displayCurrency: 'KRW', exchangeRate: '1400' })
    expect(latest?.workloads[0]?.demand).toEqual({ requestsPerUserPerDay: '20' })
  })
})
