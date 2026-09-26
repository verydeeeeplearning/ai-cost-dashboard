import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { CrossoverSettings } from '@/application/dtos/crossover-view'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { ThroughputImportDto } from '@/application/dtos/throughput-import'
import { failure, ApplicationError, success, type Result } from '@/application/errors'
import { AnalyzeCrossover } from '@/application/use-cases/analyze-crossover'
import { CalculateScenario } from '@/application/use-cases/calculate-scenario'
import { CrossoverScreen, type CrossoverServices } from '@/presentation/components/crossover-screen'
import {
  FakeHasher,
  FakeReferenceDataRepository,
  syntheticScenario,
} from '../../../support/application'
import { crossoverRelease } from '../../../support/presentation'

const measured: ThroughputImportDto = {
  utilization: { value: '0.75', sourceRef: 'Sheet!U1' },
  measurements: [
    {
      rowNumber: 2,
      model: 'Llama 4 Scout',
      hardware: 'A100',
      interactivity: '50',
      tokensPerSecondPerGpu: '5074',
      tokensPerGpuPerMonth: '10000854000',
      source: 'Bench',
      measuredAt: '2026-09-01',
      evidence: {
        formulaId: 'capacity.monthly_throughput',
        inputs: [{ name: 'tokensPerSecondPerGpu', value: '5074', unit: 'tokens/s' }],
        assumptions: [],
      },
      throughput: {
        tokensPerGpuPerMonth: '10000854000',
        source: 'measured',
        sourceRef: 'Bench · Llama 4 Scout · A100 · 50 tok/s/user',
        measuredAt: '2026-09-01',
      },
    },
  ],
  errors: [
    {
      rowNumber: 3,
      field: 'tokensPerSecondPerGpu',
      code: 'INVALID_DECIMAL',
      message: '0 이상의 10진 숫자가 아니다',
    },
  ],
}

function setup(importResult: Result<ThroughputImportDto> = success(measured)) {
  const dependencies = {
    referenceData: new FakeReferenceDataRepository(crossoverRelease()),
    hasher: new FakeHasher(),
  }
  const analyze = new AnalyzeCrossover(dependencies)
  const calculate = new CalculateScenario(dependencies)
  const analyzeCalls: { scenario: ScenarioInput; settings: CrossoverSettings }[] = []
  const importCalls: { text: string; releaseId: string }[] = []
  const services: CrossoverServices = {
    calculateScenario: (input) => calculate.execute(input),
    analyzeCrossover: (input, settings) => {
      analyzeCalls.push({ scenario: input, settings })
      return analyze.execute(input, settings)
    },
    importMeasurements: async (text, releaseId) => {
      importCalls.push({ text, releaseId })
      return importResult
    },
  }
  const onScenarioChange = vi.fn()
  render(
    <CrossoverScreen
      initialScenario={syntheticScenario()}
      services={services}
      onScenarioChange={onScenarioChange}
    />,
  )
  return { analyzeCalls, importCalls, onScenarioChange }
}

const lastSettings = (calls: readonly { settings: CrossoverSettings }[]) => calls.at(-1)?.settings

describe('CrossoverScreen', () => {
  it('기본 설정으로 분석해 비교 결과 문장, 월 비용 순위, 처리량 출처 경고를 표시한다', async () => {
    // Act
    const { analyzeCalls } = setup()

    // Assert
    expect(
      await screen.findByText(
        '월 500M 토큰에서는 API api-balanced의 월 비용이 가장 낮다. 두 번째로 낮은 API 프리미엄보다 월 $1.08K 낮다.',
      ),
    ).toBeInTheDocument()
    expect(lastSettings(analyzeCalls)).toEqual({})
    const ranking = screen.getByRole('list', { name: '월 500M 토큰 · Balanced 등급의 월 비용' })
    expect(within(ranking).getAllByRole('listitem')[0]).toHaveTextContent('가장 낮음')
    expect(screen.getByRole('note', { name: '처리량 출처' })).toHaveAttribute(
      'data-tone',
      'warning',
    )
    expect(screen.getByRole('img', { name: /로그 척도/ })).toBeInTheDocument()
  })

  it('GPU당 월 처리량을 바꾸면 그 처리량으로 다시 분석하고 전환 지점 문장을 갱신한다', async () => {
    // Arrange
    const user = userEvent.setup()
    const { analyzeCalls } = setup()
    const input = await screen.findByLabelText('GPU당 월 처리량(B 토큰)')
    expect(input).toHaveValue('1')

    // Act
    await user.clear(input)
    await user.type(input, '10')

    // Assert
    expect(
      await screen.findByText(
        '월 사용량이 2.4B 토큰에 이르면 GPU 임대의 월 비용이 API api-balanced 이하가 된다.',
      ),
    ).toBeInTheDocument()
    expect(lastSettings(analyzeCalls)).toEqual({ tokensPerGpuPerMonth: '10000000000' })
  })

  it('연차 버튼을 누르면 그 연차의 월 사용량으로 옮긴다', async () => {
    // Arrange
    const user = userEvent.setup()
    const { analyzeCalls } = setup()
    const group = await screen.findByRole('group', { name: '연차 사용량' })

    // Act
    await user.click(within(group).getByRole('button', { name: '1년차 250M' }))

    // Assert
    expect(
      await screen.findByRole('list', { name: '월 250M 토큰 · Balanced 등급의 월 비용' }),
    ).toBeInTheDocument()
    expect(lastSettings(analyzeCalls)).toEqual({ monthlyTokens: '250000000' })
    expect(within(group).getByRole('button', { name: '1년차 250M' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('조작 값이 기본값이면 분석 기록을 따로 표시하지 않고, 계산을 바꾸면 분석 조건을 반영한 계산 실행 ID를 표시한다', async () => {
    // Arrange
    const user = userEvent.setup()
    setup()
    const group = await screen.findByRole('group', { name: '연차 사용량' })
    const before = screen.queryByText(/분석 조건을 반영한 계산 실행/)

    // Act
    await user.click(within(group).getByRole('button', { name: '1년차 250M' }))

    // Assert
    expect(before).not.toBeInTheDocument()
    expect(
      await screen.findByText(/^분석 조건을 반영한 계산 실행 run-[0-9a-f]{16}$/),
    ).toBeInTheDocument()
    expect(screen.queryByText(/가격 기준 .* 계산 실행 run-/)).not.toBeInTheDocument()
  })

  it('사용량 막대를 움직이면 로그 척도의 사용량으로 분석한다', async () => {
    // Arrange
    const { analyzeCalls } = setup()
    const slider = await screen.findByRole('slider', { name: '월 토큰 사용량' })

    // Act
    fireEvent.change(slider, { target: { value: '0' } })

    // Assert
    await waitFor(() => expect(lastSettings(analyzeCalls)).toEqual({ monthlyTokens: '1000000' }))
  })

  it('처리량 입력이 잘못되면 입력 칸에 오류를 표시하고 이전 입력 기준 결과임을 알린다', async () => {
    // Arrange
    const user = userEvent.setup()
    setup()
    const input = await screen.findByLabelText('GPU당 월 처리량(B 토큰)')

    // Act
    await user.clear(input)
    await user.type(input, 'abc')

    // Assert
    await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'true'))
    expect(screen.getByRole('status', { name: '분석 상태' })).toHaveTextContent('이전 입력 기준')
  })

  it('자체 운영 대안과 운영 고정비를 바꾸면 그 값으로 분석하고 되돌릴 수 있다', async () => {
    // Arrange
    const user = userEvent.setup()
    const { analyzeCalls } = setup()
    const select = await screen.findByLabelText('자체 운영 대안')

    // Act
    await user.selectOptions(select, 'gpu-instance')
    const cost = screen.getByLabelText('운영 고정비(월, USD)')
    await user.clear(cost)
    await user.type(cost, '0')

    // Assert
    await waitFor(() =>
      expect(lastSettings(analyzeCalls)).toEqual({
        selfHostOptionId: 'gpu-instance',
        operatingCostPerMonth: '0',
      }),
    )

    // Act
    await user.click(screen.getByRole('button', { name: '조작 값 되돌리기' }))

    // Assert
    await waitFor(() => expect(lastSettings(analyzeCalls)).toEqual({}))
    expect(screen.getByLabelText('운영 고정비(월, USD)')).toHaveValue('1000')
  })

  it('측정값 파일을 가져와 적용하면 시나리오의 처리량을 측정값으로 바꾸고 출처를 표시한다', async () => {
    // Arrange
    const user = userEvent.setup()
    const { importCalls, analyzeCalls, onScenarioChange } = setup()
    const file = new File(['model,hardware\n'], 'bench.csv', { type: 'text/csv' })

    // Act
    await user.upload(await screen.findByLabelText('측정값 CSV 파일'), file)

    // Assert
    const table = await screen.findByRole('table', { name: '가져온 측정값' })
    expect(importCalls).toEqual([{ text: 'model,hardware\n', releaseId: 'synthetic-release' }])
    expect(within(table).getByText('Llama 4 Scout')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: '가져오지 못한 행' })).toHaveTextContent(
      '3행 GPU당 처리량: 0 이상의 10진 숫자가 아니다',
    )

    // Act
    await user.click(within(table).getByRole('button', { name: '2행 측정값 적용' }))

    // Assert
    await waitFor(() =>
      expect(screen.getByRole('note', { name: '처리량 출처' })).toHaveAttribute(
        'data-tone',
        'info',
      ),
    )
    expect(screen.getByRole('note', { name: '처리량 출처' })).toHaveTextContent(
      '출처 Bench · Llama 4 Scout · A100 · 50 tok/s/user · 측정일 2026-09-01',
    )
    expect(analyzeCalls.at(-1)?.scenario.throughput).toEqual(measured.measurements[0]?.throughput)
    expect(onScenarioChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ throughput: measured.measurements[0]?.throughput }),
    )
    expect(within(table).getByRole('button', { name: '2행 측정값 적용' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    // Act
    await user.click(screen.getByRole('button', { name: '측정값 해제' }))

    // Assert
    await waitFor(() => expect(analyzeCalls.at(-1)?.scenario.throughput).toBeUndefined())
  })

  it('측정값 파일을 읽을 수 없으면 사유를 알린다', async () => {
    // Arrange
    const user = userEvent.setup()
    setup(
      failure(
        new ApplicationError('INVALID_MEASUREMENT_FILE', '처리량 측정값 파일을 읽을 수 없다.', [
          { path: 'measuredAt', code: 'MISSING_COLUMN', message: 'measuredAt 열이 없다' },
        ]),
      ),
    )

    // Act
    await user.upload(
      await screen.findByLabelText('측정값 CSV 파일'),
      new File(['x'], 'bad.csv', { type: 'text/csv' }),
    )

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent('측정일 열이 없다')
  })

  it('월 비용의 근거 보기에서 산식과 입력값을 확인한다', async () => {
    // Arrange
    const user = userEvent.setup()
    setup()

    // Act
    await user.click(await screen.findByRole('button', { name: 'GPU 임대 월 비용 근거 보기' }))

    // Assert
    const dialog = screen.getByRole('dialog', { name: 'GPU 임대 월 비용 근거' })
    expect(within(dialog).getByText('필요 GPU 수')).toBeInTheDocument()
    expect(within(dialog).getByText('GPU 임대 비용')).toBeInTheDocument()
  })
})
