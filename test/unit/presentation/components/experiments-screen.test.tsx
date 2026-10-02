import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi, type Mock } from 'vitest'
import type { ScenarioInput, ImprovementPreview } from '@/application/dtos/scenario-input'
import { AdoptImprovements } from '@/application/use-cases/adopt-improvements'
import { valueOrThrow } from '@/application/errors'
import { ApplicationError, failure } from '@/application/errors'
import { CalculateScenario } from '@/application/use-cases/calculate-scenario'
import { RunOptimizationExperiments } from '@/application/use-cases/run-optimization-experiments'
import {
  ExperimentsScreen,
  type ExperimentsServices,
} from '@/presentation/components/experiments-screen'
import { formatMoneyFull } from '@/presentation/view-models/format'
import {
  FakeHasher,
  FakeReferenceDataRepository,
  releaseWithDiscounts,
  syntheticScenario,
} from '../../../support/application'
import {
  comparisonSnapshot,
  FakeBenchmarkRepository,
  FakeSelfHostCandidateRepository,
} from '../../../support/benchmarks'
import { hardwareScenario } from '../../../support/hardware-options'
import { experimentsFixture, OVERLAPPING_EXPERIMENTS } from '../../../support/presentation'

function setup(
  initialScenario: ScenarioInput = syntheticScenario(),
  overrides: Partial<ExperimentsServices> = {},
  referenceData: FakeReferenceDataRepository = new FakeReferenceDataRepository(
    releaseWithDiscounts(),
  ),
  onAdopt?: (
    input: ScenarioInput,
    preview: ImprovementPreview,
    isCurrent: () => boolean,
  ) => Promise<void>,
) {
  const dependencies = { referenceData, hasher: new FakeHasher() }
  const calculate = new CalculateScenario(dependencies)
  const run = new RunOptimizationExperiments(dependencies)
  const services: ExperimentsServices = {
    calculateScenario: (input) => calculate.execute(input),
    runExperiments: (input) => run.execute(input),
    ...overrides,
  }
  const onScenarioChange = vi.fn()
  const onStartWithDefault = vi.fn()
  render(
    <ExperimentsScreen
      initialScenario={initialScenario}
      services={services}
      onScenarioChange={onScenarioChange}
      onStartWithDefault={onStartWithDefault}
      {...(onAdopt === undefined ? {} : { onAdopt })}
    />,
  )
  return { onScenarioChange, onStartWithDefault, user: userEvent.setup() }
}

const lastScenario = (mock: Mock) => mock.mock.calls.at(-1)?.[0] as ScenarioInput

describe('ExperimentsScreen', () => {
  it('문맥 막대에서 원본 수요가 바뀌면 현재 실험 조작값을 유지하면서 새 수요로 미리보기를 계산한다', async () => {
    const original = syntheticScenario({
      experiments: { contextReduction: { enabled: true, workloadIds: ['chat'], reduction: '0.2' } },
    })
    const deps = { referenceData: new FakeReferenceDataRepository(), hasher: new FakeHasher() }
    const calculate = new CalculateScenario(deps)
    const run = new RunOptimizationExperiments(deps)
    const onScenarioChange = vi.fn()
    const services = {
      calculateScenario: (input: ScenarioInput) => calculate.execute(input),
      runExperiments: vi.fn((input: ScenarioInput) => run.execute(input, { adoption: true })),
    }
    const rendered = render(
      <ExperimentsScreen
        initialScenario={original}
        services={services}
        onScenarioChange={onScenarioChange}
      />,
    )
    await screen.findByRole('region', { name: '실험 결과 요약' })
    const changed = {
      ...original,
      periods: original.periods.map((row) => ({
        ...row,
        employees: String(Number(row.employees) * 2),
      })),
    }
    rendered.rerender(
      <ExperimentsScreen
        initialScenario={changed}
        services={services}
        onScenarioChange={onScenarioChange}
      />,
    )
    await waitFor(() => expect(lastScenario(onScenarioChange).periods).toEqual(changed.periods))
    expect(lastScenario(onScenarioChange).experiments).toEqual(original.experiments)
    await waitFor(() =>
      expect(services.runExperiments.mock.calls.at(-1)?.[0].periods).toEqual(changed.periods),
    )
  })

  it('계산된 미리보기의 고정 근거로만 명시 채택을 요청하며 원본을 미리 바꾸지 않는다', async () => {
    const original = syntheticScenario({
      experiments: { contextReduction: { enabled: true, workloadIds: ['chat'], reduction: '0.2' } },
    })
    const deps = {
      referenceData: new FakeReferenceDataRepository(releaseWithDiscounts()),
      hasher: new FakeHasher(),
    }
    const run = new RunOptimizationExperiments(deps)
    const adopt = vi.fn(async (input: ScenarioInput, binding: ImprovementPreview) => {
      valueOrThrow(await new AdoptImprovements(deps).execute(input, { mode: 'adopt', ...binding }))
    })
    const { user, onScenarioChange } = setup(
      original,
      { runExperiments: (input) => run.execute(input, { adoption: true }) },
      deps.referenceData,
      adopt,
    )
    const button = await screen.findByRole('button', { name: '개선안 채택' })
    await waitFor(() => expect(button).toBeEnabled())
    expect(lastScenario(onScenarioChange).adoptedImprovements).toBeUndefined()
    await user.click(button)
    await waitFor(() => expect(adopt).toHaveBeenCalledOnce())
    expect(adopt).toHaveBeenCalledWith(
      expect.objectContaining({ workloads: original.workloads }),
      expect.objectContaining({
        rules: original.experiments,
        inputHash: expect.any(String),
        previewHash: expect.any(String),
      }),
      expect.any(Function),
    )
    expect(original.adoptedImprovements).toBeUndefined()
  })

  it('채택할 수 없는 측정 문맥은 금액 대신 조건 확인을 안내하고 채택을 막는다', async () => {
    const raw = syntheticScenario()
    const original = {
      ...raw,
      selection: { ...raw.baselineSelection, chat: 'gpu-rental' },
      throughput: {
        tokensPerGpuPerMonth: '50000000',
        source: 'measured' as const,
        sourceRef: '측정',
        asOf: '2026-10-02',
      },
      experiments: { contextReduction: { enabled: true, workloadIds: ['chat'], reduction: '0.2' } },
    }
    const deps = { referenceData: new FakeReferenceDataRepository(), hasher: new FakeHasher() }
    const run = new RunOptimizationExperiments(deps)
    setup(
      original,
      { runExperiments: (input) => run.execute(input, { adoption: true }) },
      deps.referenceData,
      vi.fn(),
    )
    expect(await screen.findByRole('button', { name: '개선안 채택' })).toBeDisabled()
    expect(
      screen.getByText('가격·측정·적용 조건을 확인한 뒤 개선안을 채택한다.'),
    ).toBeInTheDocument()
  })

  it('채택 중 입력을 바꾸면 늦게 도착한 실패가 새 입력의 오류로 표시되지 않는다', async () => {
    const original = syntheticScenario({
      experiments: { contextReduction: { enabled: true, workloadIds: ['chat'], reduction: '0.2' } },
    })
    const deps = { referenceData: new FakeReferenceDataRepository(), hasher: new FakeHasher() }
    const run = new RunOptimizationExperiments(deps)
    let fail: (error: Error) => void = () => {
      throw new Error('요청이 없다')
    }
    const adopt = vi.fn(
      () =>
        new Promise<void>((_resolve, reject) => {
          fail = reject
        }),
    )
    const { user } = setup(
      original,
      { runExperiments: (input) => run.execute(input, { adoption: true }) },
      deps.referenceData,
      adopt,
    )
    const button = await screen.findByRole('button', { name: '개선안 채택' })
    await waitFor(() => expect(button).toBeEnabled())
    await user.click(button)
    await user.click(screen.getByRole('checkbox', { name: '컨텍스트 조정 실험 켜기' }))
    await act(async () => {
      fail(new Error('이전 입력의 채택 실패'))
    })
    expect(screen.queryByText('이전 입력의 채택 실패')).not.toBeInTheDocument()
  })

  it('채택 중 화면을 해제하면 늦게 도착한 성공이 현재 입력을 바꾸지 않는다', async () => {
    const original = syntheticScenario({
      experiments: { contextReduction: { enabled: true, workloadIds: ['chat'], reduction: '0.2' } },
    })
    const deps = { referenceData: new FakeReferenceDataRepository(), hasher: new FakeHasher() }
    const run = new RunOptimizationExperiments(deps)
    const commit = vi.fn()
    const active = vi.fn()
    let finish = () => {}
    const pending = new Promise<void>((resolve) => {
      finish = resolve
    })
    const rendered = render(
      <ExperimentsScreen
        initialScenario={original}
        services={{
          calculateScenario: (input) => new CalculateScenario(deps).execute(input),
          runExperiments: (input) => run.execute(input, { adoption: true }),
        }}
        onAdopt={async (_input, _preview, isCurrent) => {
          active(isCurrent)
          await pending
          if (isCurrent()) commit()
        }}
      />,
    )
    const button = await screen.findByRole('button', { name: '개선안 채택' })
    await waitFor(() => expect(button).toBeEnabled())
    await userEvent.setup().click(button)
    expect(active).toHaveBeenCalledWith(expect.any(Function))
    rendered.unmount()
    await act(async () => {
      finish()
    })
    expect(commit).not.toHaveBeenCalled()
  })

  it('추가 미리보기의 늦은 응답이 새 조작값과 현재 채택안을 덮어쓰지 않는다', async () => {
    const original = syntheticScenario({
      schemaVersion: 6,
      adoptedImprovements: {
        contextReduction: { enabled: true, workloadIds: ['chat'], reduction: '0.2' },
      },
      experiments: { contextReduction: { enabled: true, workloadIds: ['chat'], reduction: '0.3' } },
    })
    const run = new RunOptimizationExperiments({
      referenceData: new FakeReferenceDataRepository(releaseWithDiscounts()),
      hasher: new FakeHasher(),
    })
    let delayed = false
    let finish: () => void = () => {
      throw new Error('지연 요청이 없다')
    }
    const { user, onScenarioChange } = setup(original, {
      runExperiments: async (input) => {
        const result = await run.execute(input)
        if (input.experiments?.contextReduction?.enabled !== false || delayed) return result
        delayed = true
        return new Promise((resolve) => {
          finish = () => resolve(result)
        })
      },
    })
    const toggle = await screen.findByRole('checkbox', { name: '컨텍스트 조정 실험 켜기' })
    const card = screen.getByRole('region', { name: '컨텍스트 조정' })
    await waitFor(() => expect(within(card).getByText('계산함')).toBeInTheDocument())
    await user.click(toggle)
    await waitFor(() => expect(delayed).toBe(true))
    await user.click(toggle)
    await waitFor(() => expect(within(card).getByText('계산함')).toBeInTheDocument())
    await act(async () => {
      finish()
    })
    expect(toggle).toBeChecked()
    expect(within(card).getByText('계산함')).toBeInTheDocument()
    expect(lastScenario(onScenarioChange).adoptedImprovements).toEqual(original.adoptedImprovements)
    expect(lastScenario(onScenarioChange).experiments).toEqual(original.experiments)
  })

  it('근거 버튼이 있는 업무 행 머리글은 업무 이름만 읽는다', async () => {
    setup()
    const table = await screen.findByRole('table', { name: '업무별 실험 효과' })
    const row = within(table).getByRole('rowheader', { name: '업무 chat' })
    expect(row).toHaveAccessibleName('업무 chat')
    expect(within(row).getByRole('button')).toHaveAccessibleName(/근거 보기$/)
  })
  it('실험 6종을 꺼진 상태로 표시하고, 기준 시나리오의 누적 비용을 표시한다', async () => {
    // Act
    setup()

    // Assert
    const settings = await screen.findByRole('region', { name: '실험 설정' })
    expect(within(settings).getAllByRole('checkbox', { name: /실험 켜기$/ })).toHaveLength(6)
    expect(within(settings).getAllByText('꺼짐')).toHaveLength(6)
    const totals = screen.getByRole('region', { name: '실험 결과 요약' })
    expect(within(totals).getByText('$35.5K')).toBeInTheDocument()
    expect(within(totals).getByText('계산한 실험 없음')).toBeInTheDocument()
    expect(screen.getByText(/계산한 실험이 없다/)).toBeInTheDocument()
  })

  it('실험을 처음 켜면 적용할 수 있는 업무를 모두 고르고, 값을 입력하기 전에는 입력 필요로 표시한다', async () => {
    // Arrange
    const { onScenarioChange, user } = setup()

    // Act
    await user.click(await screen.findByRole('checkbox', { name: '캐시 사용 실험 켜기' }))

    // Assert
    const card = screen.getByRole('region', { name: '캐시 사용' })
    await waitFor(() => expect(within(card).getByText('입력 필요')).toBeInTheDocument())
    expect(within(card).getByRole('checkbox', { name: '업무 chat' })).toBeChecked()
    expect(within(card).getByRole('checkbox', { name: '업무 agent' })).toBeChecked()
    const gpu = within(card).getByRole('checkbox', { name: '업무 analysis' })
    expect(gpu).toHaveAttribute('aria-disabled', 'true')
    expect(gpu).toHaveAccessibleDescription('GPU 대안 선택')
    expect(within(card).getByText('입력할 값: 캐시 읽기 비중(%), 캐시 쓰기 비중(%)')).toBeVisible()
    expect(lastScenario(onScenarioChange).experiments?.promptCaching).toEqual({
      enabled: true,
      workloadIds: ['chat', 'agent'],
      readShare: '',
      writeShare: '',
    })
  })

  it('백분율로 입력한 값을 비율로 기록하고, 계산한 실험의 기준 대비 차이를 표시한다', async () => {
    // Arrange
    const { onScenarioChange, user } = setup()
    await user.click(await screen.findByRole('checkbox', { name: '캐시 사용 실험 켜기' }))
    const card = screen.getByRole('region', { name: '캐시 사용' })
    await user.click(within(card).getByRole('checkbox', { name: '업무 agent' }))

    // Act
    await user.type(within(card).getByLabelText('캐시 읽기 비중(%)'), '50')
    await user.type(within(card).getByLabelText('캐시 쓰기 비중(%)'), '10')

    // Assert
    await waitFor(() => expect(within(card).getByText('계산함')).toBeInTheDocument())
    expect(lastScenario(onScenarioChange).experiments?.promptCaching).toEqual({
      enabled: true,
      workloadIds: ['chat'],
      readShare: '0.5',
      writeShare: '0.1',
    })
    expect(within(card).getByText('기준 대비 -$1.53K(4.31% 낮음)')).toBeInTheDocument()
    expect(within(card).getByText('적용 업무 1개 · 제외 업무 0개')).toBeInTheDocument()
  })

  it('범위를 벗어난 값은 입력 칸 아래에 오류를 표시하고 입력 오류로 표시한다', async () => {
    // Arrange
    const { user } = setup()
    await user.click(await screen.findByRole('checkbox', { name: '배치 처리 실험 켜기' }))
    const card = screen.getByRole('region', { name: '배치 처리' })

    // Act
    await user.type(within(card).getByLabelText('배치 처리 비중(%)'), '150')

    // Assert
    await waitFor(() => expect(within(card).getByText('입력 오류')).toBeInTheDocument())
    const input = within(card).getByLabelText('배치 처리 비중(%)')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription(/0%보다 크고 100% 이하로 입력한다\./)
  })

  it('입력 칸 하나에 속하지 않는 오류는 실험 카드에 표시한다', async () => {
    // Arrange
    const { user } = setup()
    await user.click(await screen.findByRole('checkbox', { name: '캐시 사용 실험 켜기' }))
    const card = screen.getByRole('region', { name: '캐시 사용' })

    // Act
    await user.type(within(card).getByLabelText('캐시 읽기 비중(%)'), '70')
    await user.type(within(card).getByLabelText('캐시 쓰기 비중(%)'), '40')

    // Assert
    await waitFor(() => expect(within(card).getByText('입력 오류')).toBeInTheDocument())
    expect(
      within(card).getByText('캐시 읽기 비중과 쓰기 비중의 합은 100% 이하여야 한다.'),
    ).toBeVisible()
    // 두 칸의 합에 대한 오류이므로 두 입력 칸 모두 오류 상태로 표시하고 오류 문구를 연결한다.
    for (const label of ['캐시 읽기 비중(%)', '캐시 쓰기 비중(%)']) {
      const input = within(card).getByLabelText(label)
      expect(input).toHaveAttribute('aria-invalid', 'true')
      expect(input).toHaveAccessibleDescription(
        /캐시 읽기 비중과 쓰기 비중의 합은 100% 이하여야 한다\./,
      )
    }
  })

  it('적용할 수 있는 업무가 없는 범위 실험은 입력 필요 대신 적용할 업무 없음으로 표시하고, 입력할 값을 표시하지 않는다', async () => {
    // Arrange: 캐시 단가가 없는 기준정보에서는 API 업무도 캐시 사용 실험을 적용할 수 없다.
    const { user } = setup(syntheticScenario(), {}, new FakeReferenceDataRepository())

    // Act
    await user.click(await screen.findByRole('checkbox', { name: '캐시 사용 실험 켜기' }))

    // Assert
    const card = screen.getByRole('region', { name: '캐시 사용' })
    await waitFor(() => expect(within(card).getByText('적용할 업무 없음')).toBeInTheDocument())
    expect(within(card).queryByText('입력 필요')).toBeNull()
    expect(within(card).queryByText(/^입력할 값:/)).toBeNull()
    expect(
      within(card).getByText('현재 선택 조합에는 이 실험을 적용할 수 있는 업무가 없다.'),
    ).toBeVisible()
  })

  it('여유율의 소수 자릿수가 계산 엔진의 상한(12자리)을 넘으면 자릿수를 안내한다', async () => {
    // Arrange
    const { user } = setup()
    await user.click(await screen.findByRole('checkbox', { name: 'GPU 운영 조건 실험 켜기' }))
    const card = screen.getByRole('region', { name: 'GPU 운영 조건' })

    // Act
    await user.type(within(card).getByLabelText('여유율(배)'), '1.1234567890123')

    // Assert
    const input = within(card).getByLabelText('여유율(배)')
    await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'true'))
    expect(input).toHaveAccessibleDescription(/소수 12자리까지 입력한다\./)
  })

  it('상위 모델 비중은 현재 대안의 고정비를, 캐시와 배치 비중은 도입 전에 확인할 조건을 안내한다', async () => {
    // Arrange
    const { user } = setup()

    // Act
    for (const name of ['모델 구성', '캐시 사용', '배치 처리']) {
      await user.click(await screen.findByRole('checkbox', { name: `${name} 실험 켜기` }))
    }

    // Assert
    expect(
      within(screen.getByRole('region', { name: '모델 구성' })).getByLabelText('상위 모델 비중(%)'),
    ).toHaveAccessibleDescription(/비중이 0%여도 현재 대안의 고정비는 유지한다\./)
    expect(
      within(screen.getByRole('region', { name: '캐시 사용' })).getByLabelText('캐시 쓰기 비중(%)'),
    ).toHaveAccessibleDescription(
      /캐시 유효 기간, 최소 길이, 저장 비용은 공급업체마다 다르므로 도입 전에 확인해야 한다\./,
    )
    expect(
      within(screen.getByRole('region', { name: '배치 처리' })).getByLabelText('배치 처리 비중(%)'),
    ).toHaveAccessibleDescription(/업무의 처리 기한을 확인해야 한다\./)
  })

  it('업무별 실험 효과 표는 금액 기준, 나눈 요청의 합산, 공유 비용의 배분 규칙을 설명한다', async () => {
    // Arrange
    setup()

    // Assert: 설명의 문장 전체를 비교한다. 여러 업무가 함께 사용하는 대안의 공유 비용은 토큰 비중으로 나누고, 토큰이
    // 모두 없으면, 업무 수로 똑같이 나누므로, 실험을 적용하지 않은 업무의 금액도 바뀔 수 있다.
    expect(
      await screen.findByText(
        /^금액은 기간 누적이다\. 모델 구성 실험으로 나눈 요청의 금액은 원래 업무에 합산한다\. 또한 여러 업무가 함께 사용하는 대안의 공유 비용\(GPU 대안의 비용 전체, API 대안의 고정비\)은 업무별 토큰 비중으로 나누고, 대안을 선택한 업무에 토큰이 모두 없으면, 업무 수로 똑같이 나눈다\. 따라서 실험을 적용하지 않은 업무의 금액도 바뀔 수 있다\.$/,
      ),
    ).toBeVisible()
  })

  it('하위 대안과 여유율은 고르거나 입력한 값을 그대로 기록하고, 실험을 끄면 입력 칸을 숨긴다', async () => {
    // Arrange
    const { onScenarioChange, user } = setup()
    await user.click(await screen.findByRole('checkbox', { name: '모델 구성 실험 켜기' }))
    await user.click(screen.getByRole('checkbox', { name: 'GPU 운영 조건 실험 켜기' }))
    const routing = screen.getByRole('region', { name: '모델 구성' })
    const gpu = screen.getByRole('region', { name: 'GPU 운영 조건' })

    // Act
    await user.selectOptions(within(routing).getByLabelText('하위 대안'), 'api-balanced')
    await user.type(within(gpu).getByLabelText('여유율(배)'), '1.2')
    await user.click(screen.getByRole('checkbox', { name: 'GPU 운영 조건 실험 켜기' }))

    // Assert
    const experiments = lastScenario(onScenarioChange).experiments
    expect(experiments?.modelRouting?.routedOptionId).toBe('api-balanced')
    expect(experiments?.gpuOperations).toEqual({
      enabled: false,
      utilization: '',
      headroomFactor: '1.2',
    })
    expect(within(gpu).queryByLabelText('여유율(배)')).not.toBeInTheDocument()
    await waitFor(() => expect(within(gpu).getByText('꺼짐')).toBeInTheDocument())
  })

  it('실험 두 개를 함께 적용하면 결합 결과와 실험 간 중복 효과를 표시한다', async () => {
    // Act
    setup({ ...syntheticScenario(), experiments: OVERLAPPING_EXPERIMENTS })

    // Assert
    const totals = await screen.findByRole('region', { name: '실험 결과 요약' })
    await waitFor(() => expect(within(totals).getByText('$32.6K')).toBeInTheDocument())
    expect(within(totals).getByText('-$2.95K')).toBeInTheDocument()
    expect(within(totals).getByText('$383')).toBeInTheDocument()
    expect(
      screen.getByText(
        /^모든 실험을 함께 적용한 비용이 실험별 차이를 더해 예상한 비용보다 \$383 많다\(실험 간 중복 효과\)\./,
      ),
    ).toBeInTheDocument()
  })

  it('업무별로 기준 금액, 실험별 차이, 결합 결과를 표로 표시한다', async () => {
    // Act
    setup({ ...syntheticScenario(), experiments: OVERLAPPING_EXPERIMENTS })

    // Assert
    const table = await screen.findByRole('table', { name: '업무별 실험 효과' })
    await waitFor(() =>
      expect(within(table).getByRole('columnheader', { name: '캐시 사용' })).toBeVisible(),
    )
    // 열 제목은 2단이다. 위 행은 실험별 차이와 모든 실험 적용 묶음이고, 아래 행은 실험 이름과 결합 결과 항목이다.
    const [groups, columns] = within(table).getAllByRole('row')
    expect(
      within(groups ?? table)
        .getAllByRole('columnheader')
        .map((header) => [header.textContent, header.getAttribute('colspan')]),
    ).toEqual([
      ['업무', null],
      ['기준 시나리오', null],
      ['실험별 차이', '2'],
      ['모든 실험 적용', '2'],
    ])
    expect(
      within(columns ?? table)
        .getAllByRole('columnheader')
        .map((header) => header.textContent),
    ).toEqual(['캐시 사용', '배치 처리', '누적 비용', '기준 대비 차이'])
    const agent = within(table).getByRole('row', { name: /업무 agent/ })
    expect(
      within(agent)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(['$7.2K', '-$1.53K', '-$1.8K', '$4.25K', '-$2.95K'])
  })

  it('모델 구성 실험은 적용하지 않은 업무의 사유와 품질 영향을 표시한다', async () => {
    // Act
    setup({
      ...syntheticScenario(),
      experiments: {
        modelRouting: {
          enabled: true,
          workloadIds: ['chat', 'analysis', 'agent'],
          topShare: '0.3',
          routedOptionId: 'api-balanced',
        },
      },
    })

    // Assert
    const card = await screen.findByRole('region', { name: '모델 구성' })
    await waitFor(() => expect(within(card).getByText('계산함')).toBeInTheDocument())
    expect(within(card).getByLabelText('하위 대안')).toHaveValue('api-balanced')
    expect(within(card).getByLabelText('상위 모델 비중(%)')).toHaveValue('30')
    // agent 월 $200 중 70%를 api-balanced로 처리하면 월 $74다. 2년 누적 차이는 -$4,536이다.
    expect(within(card).getByText('기준 대비 -$4.54K(12.8% 낮음)')).toBeInTheDocument()
    expect(within(card).getByText('적용 업무 1개 · 제외 업무 2개')).toBeInTheDocument()
    // 이미 고른 업무는 적용할 수 없는 사유가 생겨도 뺄 수 있도록 선택을 유지하고, 사유는 업무 옆에 한 번만 표시한다.
    const chat = within(card).getByRole('checkbox', { name: '업무 chat' })
    expect(chat).toBeChecked()
    expect(chat).toBeEnabled()
    expect(chat).toHaveAccessibleDescription('하위 대안의 품질 등급이 낮지 않음')
    expect(within(card).getAllByText('하위 대안의 품질 등급이 낮지 않음')).toHaveLength(2)
    const impact =
      '업무 agent: 요청의 70%를 요구 품질 등급(Flagship)보다 낮은 Balanced 등급 대안으로 처리한다.'
    expect(within(card).getByText(impact)).toBeInTheDocument()
    const effects = screen.getByRole('region', { name: '실험 효과' })
    expect(
      within(effects).getByRole('list', { name: '모든 실험을 함께 적용할 때 확인할 영향' }),
    ).toHaveTextContent(`모델 구성${impact}`)
  })

  it('적용할 수 없는 업무를 키보드로 해제해도 확인란에 초점이 남고, 다시 고를 수 없다', async () => {
    // Arrange: chat은 하위 대안(api-balanced)이 현재 대안보다 낮은 등급이 아니어서 적용할 수 없지만 선택되어 있다.
    const { user } = setup({
      ...syntheticScenario(),
      experiments: {
        modelRouting: {
          enabled: true,
          workloadIds: ['chat', 'analysis', 'agent'],
          topShare: '0.3',
          routedOptionId: 'api-balanced',
        },
      },
    })
    const card = await screen.findByRole('region', { name: '모델 구성' })
    const chat = await within(card).findByRole('checkbox', { name: '업무 chat' })
    chat.focus()

    // Act
    await user.keyboard(' ')

    // Assert
    await waitFor(() => expect(chat).not.toBeChecked())
    expect(chat).toHaveFocus()
    expect(chat).toHaveAttribute('aria-disabled', 'true')
    await user.keyboard(' ')
    expect(chat).not.toBeChecked()
  })

  it('모델 구성 실험으로 나눈 요청에만 캐시를 적용할 수 있는 업무는 고를 수 있고, 나눈 요청에만 적용한다고 안내한다', async () => {
    // Arrange: analysis는 캐시 단가가 없는 api-balanced를 선택하고, 요청의 70%를 캐시 단가가 있는 api-basic으로 나눈다.
    const { user } = setup({
      ...syntheticScenario({
        selection: { chat: 'api-basic', analysis: 'api-balanced', agent: 'api-flagship' },
      }),
      experiments: {
        modelRouting: {
          enabled: true,
          workloadIds: ['analysis'],
          topShare: '0.3',
          routedOptionId: 'api-basic',
        },
        promptCaching: { enabled: true, workloadIds: ['chat'], readShare: '', writeShare: '' },
      },
    })
    const card = await screen.findByRole('region', { name: '캐시 사용' })
    const analysis = await within(card).findByRole('checkbox', { name: '업무 analysis' })
    await waitFor(() =>
      expect(analysis).toHaveAccessibleDescription('나눈 요청에만 적용(원래 요청: 캐시 단가 없음)'),
    )
    expect(analysis).not.toHaveAttribute('aria-disabled')

    // Act
    await user.click(analysis)

    // Assert
    expect(analysis).toBeChecked()
  })

  it('GPU 운영 조건은 기준정보의 가동률과 여유율을 안내하고, 둘 중 하나 이상을 입력하게 한다', async () => {
    // Arrange
    const { user } = setup(
      syntheticScenario({ throughput: { tokensPerGpuPerMonth: '30000000', source: 'estimated' } }),
    )

    // Act
    await user.click(await screen.findByRole('checkbox', { name: 'GPU 운영 조건 실험 켜기' }))

    // Assert
    const card = screen.getByRole('region', { name: 'GPU 운영 조건' })
    await waitFor(() =>
      expect(within(card).getByText('가동률과 여유율 중 하나 이상을 입력한다.')).toBeVisible(),
    )
    expect(within(card).getByLabelText('목표 가동률(%)')).toHaveAccessibleDescription(
      /^기준 가동률 75%\(Sheet!U1\)\./,
    )
    expect(within(card).getByLabelText('여유율(배)')).toHaveAccessibleDescription(
      /^기준 여유율 1배\(Sheet!H1\)\./,
    )
    expect(within(card).getByText('적용할 수 있는 업무: 업무 analysis')).toBeInTheDocument()

    // Act
    await user.type(within(card).getByLabelText('목표 가동률(%)'), '90')

    // Assert
    await waitFor(() => expect(within(card).getByText('계산함')).toBeInTheDocument())
    // analysis 월 토큰은 1년차 5천만, 2년차 1억이다. GPU당 월 처리량 3천만에서는 GPU 2개, 4개가 필요하고,
    // 가동률 90%(처리량 3,600만)에서는 2개, 3개가 필요하다. 2년차 GPU 1개 × $1 × 730시간 × 12개월 = $8,760이다.
    // 기준 시나리오는 API 업무 $18,000 + GPU (2 + 4)개 × $8,760 = $70,560이므로 변화율은 12.4%다.
    expect(within(card).getByText('기준 대비 -$8.76K(12.4% 낮음)')).toBeInTheDocument()
    expect(
      within(card).getByText('GPU 가동률을 75%에서 90%로 높이면 요청 대기 시간이 늘 수 있다.'),
    ).toBeInTheDocument()
  })

  it('백분율 입력 칸은 비율로 바꿔도 공유 링크 길이 제한을 넘지 않는 길이까지만 받고, 소수 10자리까지 입력하게 한다', async () => {
    // Arrange
    const { user } = setup(
      syntheticScenario({ throughput: { tokensPerGpuPerMonth: '30000000', source: 'estimated' } }),
    )
    await user.click(await screen.findByRole('checkbox', { name: 'GPU 운영 조건 실험 켜기' }))
    const card = screen.getByRole('region', { name: 'GPU 운영 조건' })
    const utilization = within(card).getByLabelText('목표 가동률(%)')

    // Act
    await user.type(utilization, '33.33333333333')

    // Assert
    expect(utilization).toHaveAttribute('maxLength', '38')
    await waitFor(() =>
      expect(utilization).toHaveAccessibleDescription(/^백분율은 소수 10자리까지 입력한다\./),
    )
  })

  it('비용이 바뀌지 않은 실험은 변화 없음으로 표시한다', async () => {
    // Act
    setup({
      ...syntheticScenario(),
      experiments: { gpuOperations: { enabled: true, utilization: '0.9', headroomFactor: '' } },
    })

    // Assert
    // 기본 처리량(GPU당 월 10억 토큰)에서는 가동률을 높여도 analysis 업무에 필요한 GPU 수가 1개로 같다.
    const card = await screen.findByRole('region', { name: 'GPU 운영 조건' })
    await waitFor(() =>
      expect(within(card).getByText('기준 대비 $0(변화 없음)')).toBeInTheDocument(),
    )
    const totals = screen.getByRole('region', { name: '실험 결과 요약' })
    expect(within(totals).getByText('기준 시나리오 대비 변화 없음')).toBeInTheDocument()
  })

  it('약정 조건은 현재 단가 조건을 고를 수 없다', async () => {
    // Arrange
    const { user } = setup()

    // Act
    await user.click(await screen.findByRole('checkbox', { name: '약정 조건 실험 켜기' }))

    // Assert
    const card = screen.getByRole('region', { name: '약정 조건' })
    const select = within(card).getByLabelText('새 단가 조건')
    expect(within(select).getByRole('option', { name: '1년 예약(현재)' })).toBeDisabled()
    expect(within(select).getByRole('option', { name: '온디맨드' })).toBeEnabled()
  })

  it('처음 계산이 실패하면 오류와 기본 시나리오로 시작 버튼을 표시한다', async () => {
    // Arrange
    const error = new ApplicationError('INVALID_SCENARIO', '시나리오 입력이 규칙을 벗어났다.', [
      { path: 'periods.Y1.employees', code: 'OUT_OF_RANGE', message: '허용 범위를 벗어났다' },
    ])
    const { onStartWithDefault, user } = setup(syntheticScenario(), {
      runExperiments: async () => failure(error),
    })

    // Act
    await user.click(await screen.findByRole('button', { name: '기본 시나리오로 시작' }))

    // Assert
    expect(screen.getByRole('alert')).toHaveTextContent('INVALID_SCENARIO')
    expect(onStartWithDefault).toHaveBeenCalledOnce()
  })

  it('처음 계산에서 유스케이스가 예외를 던지면 계산 중 상태에 남지 않고 새로 고침을 안내한다', async () => {
    // Act
    setup(syntheticScenario(), { runExperiments: () => Promise.reject(new Error('결함')) })

    // Assert
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('UNEXPECTED_ERROR')
    expect(alert).toHaveTextContent(
      '예상하지 못한 오류가 발생했다. 페이지를 새로 고친 뒤 다시 시도한다.',
    )
    expect(screen.queryByText('비용 절감 실험을 계산하는 중이다.')).not.toBeInTheDocument()
  })

  it('다시 계산에서 유스케이스가 예외를 던지면 입력 오류가 아니라 이전 입력 기준 결과를 표시한다고 알린다', async () => {
    // Arrange
    const run = new RunOptimizationExperiments({
      referenceData: new FakeReferenceDataRepository(releaseWithDiscounts()),
      hasher: new FakeHasher(),
    })
    let broken = false
    const { user } = setup(syntheticScenario(), {
      runExperiments: (input) => (broken ? Promise.reject(new Error('결함')) : run.execute(input)),
    })
    const toggle = await screen.findByRole('checkbox', { name: '약정 조건 실험 켜기' })
    broken = true

    // Act
    await user.click(toggle)

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent('UNEXPECTED_ERROR')
    expect(screen.getByRole('status', { name: '계산 상태' })).toHaveTextContent(
      '다시 계산하지 못해 이전 입력 기준 결과를 표시한다.',
    )
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await user.click(toggle)
      await screen.findByRole('alert')
      expect(screen.getAllByRole('alert')).toHaveLength(1)
    }
  })
})

describe('ExperimentsScreen 근거 보기', () => {
  it('지표의 기준 시나리오, 결합 차이, 실험 간 중복 효과에서 금액의 근거 보기를 연다', async () => {
    // Arrange
    const { user } = setup({ ...syntheticScenario(), experiments: OVERLAPPING_EXPERIMENTS })
    const totals = await screen.findByRole('region', { name: '실험 결과 요약' })

    // Act
    await user.click(within(totals).getByRole('button', { name: '기준 시나리오 합계 근거 보기' }))

    // Assert
    const base = screen.getByRole('dialog', { name: '기준 시나리오 합계 근거' })
    expect(within(base).getByText('1년차 · GPU 임대')).toBeInTheDocument()
    expect(within(base).getByText('기준 시나리오 1년차~2년차 누적')).toBeInTheDocument()
    await user.click(within(base).getByRole('button', { name: '닫기' }))

    // Act
    await user.click(within(totals).getByRole('button', { name: '결합 차이 근거 보기' }))

    // Assert
    const difference = screen.getByRole('dialog', { name: '결합 차이 근거' })
    expect(difference).toHaveTextContent(
      '결합 차이 = 모든 실험 적용 누적 금액 − 기준 시나리오 누적 금액',
    )
    await user.click(within(difference).getByRole('button', { name: '닫기' }))

    // Act
    await user.click(within(totals).getByRole('button', { name: '실험 간 중복 효과 근거 보기' }))

    // Assert
    const overlap = screen.getByRole('dialog', { name: '실험 간 중복 효과 근거' })
    expect(within(overlap).getByText('캐시 사용 실험 적용 1년차~2년차 누적')).toBeInTheDocument()
    expect(within(overlap).getByText('배치 처리 실험 적용 1년차~2년차 누적')).toBeInTheDocument()
  })

  it('모든 실험 적용 지표의 근거 보기는 결합 결과의 누적 금액 근거를 열고, 근거 창에 실험 계산의 계산 실행 ID를 표시한다', async () => {
    // Arrange: 결합 결과와 기준 시나리오의 누적 금액, 개요와 실험의 계산 실행 ID가 서로 달라야 근거를 구분할 수 있다.
    const { view, overview } = await experimentsFixture(OVERLAPPING_EXPERIMENTS)
    const combined = view.combined?.cumulative
    if (combined?.status !== 'calculated' || view.base.cumulative.status !== 'calculated') {
      throw new Error('결합 결과와 기준 시나리오의 누적 금액이 있어야 한다')
    }
    expect(combined.value.amount).not.toBe(view.base.cumulative.value.amount)
    expect(overview.record.runId).not.toBe(view.record.runId)
    const { user } = setup({ ...syntheticScenario(), experiments: OVERLAPPING_EXPERIMENTS })
    const totals = await screen.findByRole('region', { name: '실험 결과 요약' })

    // Act
    await user.click(within(totals).getByRole('button', { name: '모든 실험 적용 합계 근거 보기' }))

    // Assert
    const dialog = screen.getByRole('dialog', { name: '모든 실험 적용 합계 근거' })
    const cumulative = within(dialog).getByRole('region', {
      name: /^모든 실험 적용 1년차~2년차 누적/,
    })
    expect(within(cumulative).getByTitle(formatMoneyFull(combined.value))).toBeInTheDocument()
    expect(dialog).toHaveTextContent(view.record.runId)
    expect(dialog).not.toHaveTextContent(overview.record.runId)
  })

  it('실험 카드의 결과와 업무별 표의 행에서 근거 보기를 열고, 닫으면 연 버튼으로 초점을 돌려준다', async () => {
    // Arrange
    const { user } = setup({ ...syntheticScenario(), experiments: OVERLAPPING_EXPERIMENTS })
    const opener = await screen.findByRole('button', { name: '캐시 사용 실험 결과 근거 보기' })

    // Act
    await user.click(opener)

    // Assert
    const experiment = screen.getByRole('dialog', { name: '캐시 사용 실험 결과 근거' })
    expect(experiment).toHaveTextContent('차이 = 실험 적용 누적 금액 − 기준 시나리오 누적 금액')
    expect(within(experiment).getByText('1년차 · API api-flagship')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(opener).toHaveFocus()

    // Act
    await user.click(screen.getByRole('button', { name: '업무 agent 실험별 금액 근거 보기' }))

    // Assert
    const workload = screen.getByRole('dialog', { name: '업무 agent 실험별 금액 근거' })
    expect(
      within(workload).getByText('기준 시나리오 · 1년차 · API api-flagship'),
    ).toBeInTheDocument()
    expect(within(workload).getByText('캐시 사용 · 1년차 · API api-flagship')).toBeInTheDocument()
    expect(
      within(workload).getByText('모든 실험 적용 · 2년차 · API api-flagship'),
    ).toBeInTheDocument()
  })

  it('가동률을 바꾼 GPU 운영 조건 실험의 업무별 근거는 환산한 처리량을 계산값으로 표시하고, 환산 전 처리량과 두 가동률을 출처와 함께 표시한다', async () => {
    // Arrange
    const { user } = setup({
      ...syntheticScenario(),
      experiments: { gpuOperations: { enabled: true, utilization: '0.9', headroomFactor: '' } },
    })

    // Act
    await user.click(
      await screen.findByRole('button', { name: '업무 analysis 실험별 금액 근거 보기' }),
    )

    // Assert: 기준정보 처리량 1,000,000,000(Sheet!T1, 가동률 75%)을 목표 가동률 90%로 환산했다.
    const dialog = screen.getByRole('dialog', { name: '업무 analysis 실험별 금액 근거' })
    const section = within(dialog).getByRole('region', { name: /^GPU 운영 조건 · 1년차/ })
    const row = (name: RegExp) => within(section).getByRole('row', { name })
    expect(row(/^GPU당 월 처리량/)).toHaveTextContent(/1,200,000,000.*계산값/)
    expect(row(/^환산 전 GPU당 월 처리량/)).toHaveTextContent(/1,000,000,000.*Sheet!T1/)
    expect(row(/^기준 가동률/)).toHaveTextContent(/75%.*Sheet!U1/)
    expect(row(/^목표 가동률/)).toHaveTextContent(/90%.*사용자 입력/)
    expect(row(/^여유율/)).toHaveTextContent(/1배.*Sheet!H1/)
  })

  it('효과 차트의 표 보기에서 실험별 차이 합계와 결합 결과의 근거 보기를 연다', async () => {
    // Arrange
    const { user } = setup({ ...syntheticScenario(), experiments: OVERLAPPING_EXPERIMENTS })
    const effects = await screen.findByRole('region', { name: '실험 효과' })
    await user.click(within(effects).getByRole('button', { name: '표' }))

    // Act
    await user.click(within(effects).getByRole('button', { name: '실험별 차이 합계 근거 보기' }))

    // Assert
    const sum = screen.getByRole('dialog', { name: '실험별 차이 합계 근거' })
    expect(sum).toHaveTextContent('실제로 계산한 시나리오가 아니다.')
    await user.click(within(sum).getByRole('button', { name: '닫기' }))

    // Act
    await user.click(within(effects).getByRole('button', { name: '결합 차이 근거 보기' }))

    // Assert
    expect(screen.getByRole('dialog', { name: '결합 차이 근거' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '닫기' }))

    // Act
    await user.click(within(effects).getByRole('button', { name: '배치 처리 실험 결과 근거 보기' }))

    // Assert
    expect(screen.getByRole('dialog', { name: '배치 처리 실험 결과 근거' })).toBeInTheDocument()
  })

  it('계산한 실험이 없으면 기준 시나리오 합계와 업무별 금액의 근거만 연다', async () => {
    // Act
    setup()

    // Assert
    const totals = await screen.findByRole('region', { name: '실험 결과 요약' })
    expect(
      within(totals).getByRole('button', { name: '기준 시나리오 합계 근거 보기' }),
    ).toBeInTheDocument()
    expect(within(totals).getAllByRole('button')).toHaveLength(1)
    expect(
      screen.getByRole('button', { name: '업무 chat 실험별 금액 근거 보기' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /실험 결과 근거 보기$/ })).not.toBeInTheDocument()
  })
})

describe('ExperimentsScreen 하드웨어 대안', () => {
  it('모델 구성 실험의 하위 대안 선택지에는 좌석형 대안과 하드웨어 대안을 두지 않는다', async () => {
    // Arrange
    const dependencies = {
      referenceData: new FakeReferenceDataRepository(),
      hasher: new FakeHasher(),
      benchmarks: new FakeBenchmarkRepository(comparisonSnapshot()),
      candidates: new FakeSelfHostCandidateRepository(),
    }
    const calculate = new CalculateScenario(dependencies)
    const run = new RunOptimizationExperiments(dependencies)
    render(
      <ExperimentsScreen
        initialScenario={hardwareScenario()}
        services={{
          calculateScenario: (input) => calculate.execute(input),
          runExperiments: (input) => run.execute(input),
        }}
        onScenarioChange={vi.fn()}
        onStartWithDefault={vi.fn()}
      />,
    )
    const user = userEvent.setup()

    // Act
    await user.click(await screen.findByRole('checkbox', { name: '모델 구성 실험 켜기' }))

    // Assert
    const routing = screen.getByRole('region', { name: '모델 구성' })
    const choices = within(within(routing).getByLabelText('하위 대안'))
      .getAllByRole('option')
      .map((option) => option.getAttribute('value'))
    expect(choices).toEqual([
      '',
      'api-basic',
      'api-balanced',
      'api-flagship',
      'gpu-rental',
      'gpu-instance',
    ])
  })
})

describe('ExperimentsScreen 예시 값', () => {
  it('예시 값으로 계산을 누르면 캐시 사용 실험에 예시 비중을 적용하고, 결과에 예시 값 표지를 표시한다', async () => {
    // Arrange
    const { onScenarioChange, user } = setup()
    await user.click(await screen.findByRole('checkbox', { name: '캐시 사용 실험 켜기' }))
    const card = screen.getByRole('region', { name: '캐시 사용' })

    // Act
    await user.click(within(card).getByRole('button', { name: '예시 값으로 계산' }))

    // Assert
    await waitFor(() => expect(within(card).getByText('계산함')).toBeInTheDocument())
    expect(within(card).getByLabelText('캐시 읽기 비중(%)')).toHaveValue('50')
    expect(within(card).getByLabelText('캐시 쓰기 비중(%)')).toHaveValue('10')
    expect(lastScenario(onScenarioChange).experiments?.promptCaching).toMatchObject({
      readShare: '0.5',
      writeShare: '0.1',
    })
    expect(within(card).getByText('예시 값')).toBeInTheDocument()
  })

  it('예시 값을 바꾸면 예시 값 표지를 표시하지 않는다', async () => {
    // Arrange
    const { user } = setup()
    await user.click(await screen.findByRole('checkbox', { name: '배치 처리 실험 켜기' }))
    const card = screen.getByRole('region', { name: '배치 처리' })
    await user.click(within(card).getByRole('button', { name: '예시 값으로 계산' }))
    await waitFor(() => expect(within(card).getByText('예시 값')).toBeInTheDocument())

    // Act
    const input = within(card).getByLabelText('배치 처리 비중(%)')
    await user.clear(input)
    await user.type(input, '40')

    // Assert
    await waitFor(() => expect(within(card).queryByText('예시 값')).not.toBeInTheDocument())
  })

  it('입력 칸의 안내 값은 예시 값과 같은 원본에서 읽는다', async () => {
    // Arrange
    const { user } = setup()

    // Act
    await user.click(await screen.findByRole('checkbox', { name: 'GPU 운영 조건 실험 켜기' }))

    // Assert
    const card = screen.getByRole('region', { name: 'GPU 운영 조건' })
    expect(within(card).getByLabelText(/가동률/)).toHaveAttribute('placeholder', '예: 85')
    expect(within(card).getByLabelText(/여유율/)).toHaveAttribute('placeholder', '예: 1.1')
  })

  it('하위 대안이나 단가 조건을 골라야 하는 실험은 예시 값 버튼을 두지 않는다', async () => {
    // Arrange
    const { user } = setup()

    // Act
    await user.click(await screen.findByRole('checkbox', { name: '모델 구성 실험 켜기' }))

    // Assert
    const card = screen.getByRole('region', { name: '모델 구성' })
    expect(within(card).queryByRole('button', { name: '예시 값으로 계산' })).toBeNull()
  })
})
