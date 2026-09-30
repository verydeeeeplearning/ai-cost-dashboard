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
  measuredCurve,
  RESPONSE_TARGET_50,
  syntheticScenario,
  withWorkload,
} from '../../../support/application'
import {
  comparisonSnapshot,
  FakeBenchmarkRepository,
  FakeSelfHostCandidateRepository,
} from '../../../support/benchmarks'
import { hardwareScenario } from '../../../support/hardware-options'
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
    },
  ],
  curves: [
    {
      model: 'Llama 4 Scout',
      hardware: 'A100',
      source: 'Bench',
      rowNumbers: [2],
      excludedRowNumbers: [],
      throughput: {
        tokensPerGpuPerMonth: '10000854000',
        source: 'measured',
        sourceRef: 'Bench · Llama 4 Scout · A100',
        measuredAt: '2026-09-01',
        curve: [{ interactivity: '50', tokensPerGpuPerMonth: '10000854000' }],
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

function setup(
  importResult: Result<ThroughputImportDto> = success(measured),
  initialScenario: ScenarioInput = syntheticScenario(),
) {
  const dependencies = {
    referenceData: new FakeReferenceDataRepository(crossoverRelease()),
    hasher: new FakeHasher(),
    benchmarks: new FakeBenchmarkRepository(comparisonSnapshot()),
    candidates: new FakeSelfHostCandidateRepository(),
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
  const screenOf = (scenario: ScenarioInput) => (
    <CrossoverScreen
      initialScenario={scenario}
      services={services}
      onScenarioChange={onScenarioChange}
    />
  )
  const { rerender } = render(screenOf(initialScenario))
  return {
    analyzeCalls,
    importCalls,
    onScenarioChange,
    /** 저장소의 시나리오가 바뀐 것처럼 화면을 다시 그린다. */
    rerender: (scenario: ScenarioInput) => rerender(screenOf(scenario)),
  }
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

  it('측정값 파일을 가져와 곡선을 적용하면 시나리오의 처리량을 측정값으로 바꾸고 출처를 표시한다', async () => {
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
    const curves = screen.getByRole('list', { name: '처리량 곡선' })
    const apply = () =>
      within(curves).getByRole('button', { name: 'Llama 4 Scout · A100 · Bench 곡선 적용' })
    await user.click(apply())

    // Assert
    await waitFor(() =>
      expect(screen.getByRole('note', { name: '처리량 출처' })).toHaveAttribute(
        'data-tone',
        'info',
      ),
    )
    expect(screen.getByRole('note', { name: '처리량 출처' })).toHaveTextContent(
      '출처 Bench · Llama 4 Scout · A100 · 측정일 2026-09-01',
    )
    const throughput = measured.curves[0]?.throughput
    expect(analyzeCalls.at(-1)?.scenario.throughput).toEqual(throughput)
    expect(onScenarioChange).toHaveBeenLastCalledWith(expect.objectContaining({ throughput }))
    expect(apply()).toHaveAttribute('aria-pressed', 'true')

    // Act
    await user.click(screen.getByRole('button', { name: '측정값 해제' }))

    // Assert
    await waitFor(() => expect(analyzeCalls.at(-1)?.scenario.throughput).toBeUndefined())
  })

  it('사용량에 포함한 업무의 응답 속도 목표를 조작판에 표시한다', async () => {
    // Act
    setup(
      success(measured),
      withWorkload(syntheticScenario({ throughput: measuredCurve('60') }), 'chat', {
        responseTarget: RESPONSE_TARGET_50,
      }),
    )

    // Assert
    const targets = await screen.findByRole('list', { name: '응답 속도 목표' })
    expect(targets).toHaveTextContent('업무 chat 50 토큰/초')
    expect(screen.getByRole('note', { name: '처리량 출처' })).toHaveTextContent(
      '응답 속도별 처리량 곡선(측정점 2개, 최대 응답 속도 60 토큰/초)을 적용했다.',
    )
  })

  it('처리량 곡선을 적용하면 GPU당 월 처리량 입력값의 적용 범위를 안내한다', async () => {
    // Act
    setup(
      success(measured),
      withWorkload(syntheticScenario({ throughput: measuredCurve('60') }), 'chat', {
        responseTarget: RESPONSE_TARGET_50,
      }),
    )

    // Assert
    expect(await screen.findByLabelText('GPU당 월 처리량(B 토큰)')).toHaveAccessibleDescription(
      '처리량 곡선을 적용한 상태에서 이 값은 응답 속도 목표가 없는 업무에 적용한다. 값을 바꾸면 곡선 대신 이 값을 모든 업무에 추정값으로 적용한다.',
    )
  })

  it('처리량 값이 적용한 곡선을 대체하면 곡선을 다시 가져오라고 하지 않고 되돌리기를 안내한다', async () => {
    // Arrange
    const user = userEvent.setup()
    const { analyzeCalls } = setup(
      success(measured),
      withWorkload(syntheticScenario({ throughput: measuredCurve('60') }), 'chat', {
        responseTarget: RESPONSE_TARGET_50,
      }),
    )
    const input = await screen.findByLabelText('GPU당 월 처리량(B 토큰)')

    // Act
    await user.clear(input)
    await user.type(input, '2')
    await waitFor(() =>
      expect(lastSettings(analyzeCalls)).toEqual({ tokensPerGpuPerMonth: '2000000000' }),
    )

    // Assert
    expect(
      await screen.findByText(
        '분석 조건의 처리량 값이 처리량 곡선을 대체해 목표 응답 속도를 반영하지 못했다. 되돌리기를 선택하면 곡선을 다시 사용한다.',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByText(/측정값을 가져와 곡선을 적용한다/)).toBeNull()
    expect(input).toHaveAccessibleDescription(
      '처리량 곡선을 적용한 상태에서 이 값은 응답 속도 목표가 없는 업무에 적용한다. 값을 바꾸면 곡선 대신 이 값을 모든 업무에 추정값으로 적용한다.',
    )
  })

  it('처리량 곡선이 없으면 응답 속도 목표를 반영하지 못했다고 알린다', async () => {
    // Act
    setup(
      success(measured),
      withWorkload(syntheticScenario(), 'chat', { responseTarget: RESPONSE_TARGET_50 }),
    )

    // Assert
    expect(
      await screen.findByText(
        '처리량 곡선이 없어 목표 응답 속도를 반영하지 못했다. 측정값을 가져와 곡선을 적용한다.',
      ),
    ).toBeInTheDocument()
  })

  it('분석 상태는 차트 제목 줄에, 분석 계산 실행 ID는 비교 결과 아래에 두어 조작 중에 차트와 조작판의 위치를 바꾸지 않는다', async () => {
    // Arrange
    const user = userEvent.setup()
    setup()
    const input = await screen.findByLabelText('운영 고정비(월, USD)')

    // Act
    await user.clear(input)
    await user.type(input, '2000')

    // Assert
    const record = await screen.findByText(/^분석 조건을 반영한 계산 실행 run-/)
    expect(record.closest('[data-area="verdict"]')).not.toBeNull()
    expect(document.querySelector('[data-area="chart"] [data-status-chip]')).not.toBeNull()
  })

  it('분석 상태 알림은 aria-busy 영역 밖에 두어 계산 중 알림을 보류하지 않게 하고, 차트 제목 줄의 같은 문구는 보조 기술에서 숨긴다', async () => {
    // Arrange
    const user = userEvent.setup()
    setup()
    const input = await screen.findByLabelText('GPU당 월 처리량(B 토큰)')

    // Act
    await user.clear(input)
    await user.type(input, 'abc')

    // Assert
    const status = screen.getByRole('status', { name: '분석 상태' })
    expect(status.closest('[aria-busy]')).toBeNull()
    await waitFor(() => expect(status).toHaveTextContent(/이전 입력 기준/))
    const chip = document.querySelector('[data-area="chart"] [data-status-chip]')
    expect(chip).toHaveAttribute('aria-hidden', 'true')
    expect(chip).toHaveTextContent(status.textContent ?? '')
  })

  it('분석 조건, 차트, 월 비용 순위, 비교 결과 순서로 읽는다', async () => {
    // Act
    setup()

    // Assert
    const follows = (first: Node, second: Node) =>
      (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
    const controls = await screen.findByRole('region', { name: '분석 조건' })
    const chart = screen.getByRole('img', { name: /로그 척도/ })
    const ranking = screen.getByRole('list', { name: '월 500M 토큰 · Balanced 등급의 월 비용' })
    const verdict = screen.getByRole('region', { name: '비교 결과' })
    expect(follows(controls, chart)).toBe(true)
    expect(follows(chart, ranking)).toBe(true)
    expect(follows(ranking, verdict)).toBe(true)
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

describe('CrossoverScreen 하드웨어 대안', () => {
  it('하드웨어 대안을 선택하면, 측정 곡선의 처리량을 출처로 표시하고, 처리량 입력은 적용하지 않는다고 알린다', async () => {
    // Arrange
    const user = userEvent.setup()
    const { analyzeCalls } = setup(success(measured), hardwareScenario())

    // Act
    await user.selectOptions(await screen.findByLabelText('자체 운영 대안'), 'hw-b200')

    // Assert
    await waitFor(() =>
      expect(screen.getByRole('note', { name: '처리량 출처' })).toHaveTextContent(
        '측정 곡선의 GPU당 월 처리량은 2.68B 토큰(근사값)이다.',
      ),
    )
    const banner = screen.getByRole('note', { name: '처리량 출처' })
    expect(banner).toHaveAttribute('data-tone', 'info')
    expect(banner).toHaveTextContent(
      '선택한 하드웨어 대안은 SemiAnalysis InferenceX™의 업무별 측정 곡선으로 GPU 수를 산정한다.',
    )
    const throughput = screen.getByLabelText('GPU당 월 처리량(B 토큰)')
    expect(throughput).toBeDisabled()
    expect(throughput).toHaveValue('2.68056')
    expect(throughput).toHaveAccessibleDescription(
      '하드웨어 대안은 업무별 측정 곡선으로 GPU 수를 산정하므로, 하드웨어 대안에는 GPU당 월 처리량 입력값을 적용하지 않는다.',
    )
    expect(lastSettings(analyzeCalls)).toEqual({ selfHostOptionId: 'hw-b200' })
  })
})

describe('CrossoverScreen 입력 오류 복구', () => {
  it('처음 계산에서 입력 오류가 있으면 오류 항목을 알리고, 기본 시나리오로 다시 시작할 수 있게 한다', async () => {
    // Arrange
    const invalid = {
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
    const onStartWithDefault = vi.fn()
    render(
      <CrossoverScreen
        initialScenario={syntheticScenario()}
        services={{
          calculateScenario: async () => invalid,
          analyzeCrossover: async () => invalid,
          importMeasurements: async () => success(measured),
        }}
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
})

describe('CrossoverScreen 표시 통화', () => {
  it('원화로 표시해도 운영 고정비 입력 칸은 기준정보 통화(USD)의 금액을 보여준다', async () => {
    // Act
    setup(success(measured), syntheticScenario({ displayCurrency: 'KRW' }))

    // Assert
    expect(await screen.findByLabelText('운영 고정비(월, USD)')).toHaveValue('1000')
  })
})

describe('CrossoverScreen 문맥 막대의 표시 통화', () => {
  it('문맥 막대에서 바꾼 표시 통화를 반영하고, 화면에서 바꾼 분석 조작 값은 유지한다', async () => {
    // Arrange
    const user = userEvent.setup()
    const { analyzeCalls, rerender } = setup()
    const cost = await screen.findByLabelText('운영 고정비(월, USD)')
    await user.clear(cost)
    await user.type(cost, '2000')
    await waitFor(() =>
      expect(lastSettings(analyzeCalls)).toEqual({ operatingCostPerMonth: '2000' }),
    )

    // Act
    rerender(syntheticScenario({ displayCurrency: 'KRW' }))

    // Assert
    await waitFor(() => expect(analyzeCalls.at(-1)?.scenario.displayCurrency).toBe('KRW'))
    expect(lastSettings(analyzeCalls)).toEqual({ operatingCostPerMonth: '2000' })
    expect(screen.getByLabelText('운영 고정비(월, USD)')).toHaveValue('2000')
  })
})

describe('CrossoverScreen 예상하지 못한 오류', () => {
  it('처음 계산에서 유스케이스가 예외를 던지면 계산 중 상태에 남지 않고 새로 고침을 안내한다', async () => {
    // Act
    render(
      <CrossoverScreen
        initialScenario={syntheticScenario()}
        services={{
          calculateScenario: () => Promise.reject(new Error('결함')),
          analyzeCrossover: () => Promise.reject(new Error('결함')),
          importMeasurements: async () => success(measured),
        }}
      />,
    )

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '전환 지점을 계산할 수 없다(UNEXPECTED_ERROR): 예상하지 못한 오류가 발생했다. 페이지를 새로 고친 뒤 다시 시도한다.',
    )
    expect(screen.queryByText('전환 지점을 계산하는 중이다.')).not.toBeInTheDocument()
  })

  it('다시 계산에서 유스케이스가 예외를 던지면 입력 오류가 아니라 이전 입력 기준 결과를 표시한다고 알린다', async () => {
    // Arrange
    const dependencies = {
      referenceData: new FakeReferenceDataRepository(crossoverRelease()),
      hasher: new FakeHasher(),
    }
    const analyze = new AnalyzeCrossover(dependencies)
    const calculate = new CalculateScenario(dependencies)
    let broken = false
    const user = userEvent.setup()
    render(
      <CrossoverScreen
        initialScenario={syntheticScenario()}
        services={{
          calculateScenario: (input) => calculate.execute(input),
          analyzeCrossover: (input, settings) =>
            broken ? Promise.reject(new Error('결함')) : analyze.execute(input, settings),
          importMeasurements: async () => success(measured),
        }}
      />,
    )
    const cost = await screen.findByLabelText('운영 고정비(월, USD)')
    broken = true

    // Act
    await user.clear(cost)
    await user.type(cost, '0')

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent('UNEXPECTED_ERROR')
    expect(screen.getByRole('status', { name: '분석 상태' })).toHaveTextContent(
      '다시 계산하지 못해 이전 입력 기준 결과를 표시한다.',
    )
    for (const value of ['1', '2']) {
      await user.clear(cost)
      await user.type(cost, value)
      await screen.findByRole('alert')
      expect(screen.getAllByRole('alert')).toHaveLength(1)
    }
  })
})
