import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { Result } from '@/application/errors'
import { FORBIDDEN_EXPRESSIONS } from '@/domain/services/decision-statement'
import { createContainer } from '@/infrastructure/config/container'

function valueOf<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.value
}

async function defaultScenario(): Promise<ScenarioInput> {
  return valueOf(await createContainer().createDefaultScenario.execute())
}

describe('createContainer', () => {
  it('기준정보 방식을 설정하지 않으면 번들을 사용하고, http 방식은 현재 공개 버전과 발행 자료를 API로 읽는다', async () => {
    // Arrange
    const calls: string[] = []
    const fetchJson = async (path: string) => {
      calls.push(path)
      return { status: 503, body: { code: 'STORAGE_UNAVAILABLE' } }
    }

    // Act
    const bundled = valueOf(await createContainer().createDefaultScenario.execute())
    const http = valueOf(
      await createContainer({ catalogMode: 'http', fetchJson }).createDefaultScenario.execute(),
    )

    // Assert: 조회 장애이면 같은 ID의 번들 기본값으로 새 견적을 시작한다
    expect(bundled.releaseId).toBe('2026-06-workbook')
    expect(http.releaseId).toBe('2026-06-workbook')
    expect(calls).toEqual(['/api/catalog/current', '/api/catalog/releases/2026-06-workbook/data'])
  })

  it('실제 기준정보의 기본 시나리오를 만들고 업무 수요를 계산한다', async () => {
    // Arrange
    const container = createContainer()
    const scenario = await defaultScenario()

    // Act
    const overview = valueOf(await container.calculateScenario.execute(scenario))

    // Assert
    expect(scenario.releaseId).toBe('2026-06-workbook')
    expect(overview.record.verification).toBe('unverified')
    // 생산성 업무 1년차: 6,000명 × 0.8 × 10회 × 1.1 × 22일 = 월 1,161,600회, 요청당 800 + 1,200 토큰
    const productivity = overview.workloads.find((item) => item.workloadId === 'productivity')
    expect(productivity?.demand[0]).toMatchObject({
      users: '4800',
      monthlyInputTokens: '929280000',
      monthlyOutputTokens: '1393920000',
      monthlyTotalTokens: '2323200000',
    })
    expect(productivity?.demand[0]?.evidence.inputs[0]?.sourceRef).toBe('Tokenomics Summary!C6')
  })

  it('조립한 유스케이스로 조합, 결론, 전환 지점, 내보내기를 같은 계산 실행 ID로 계산한다', async () => {
    // Arrange
    const container = createContainer()
    const scenario = await defaultScenario()

    // Act
    const [mix, summary, crossover, file] = await Promise.all([
      container.buildDeploymentMix.execute(scenario).then(valueOf),
      container.composeDecisionSummary.execute(scenario).then(valueOf),
      container.analyzeCrossover.execute(scenario).then(valueOf),
      container.exportResultCsv.execute(scenario).then(valueOf),
    ])

    // Assert
    // Open API Basic 1년차: 월 입력 929.28M × $0.1 + 출력 1,393.92M × $0.2 = $371.712, 12개월
    const cell = mix.cells.find(
      (item) => item.workloadId === 'productivity' && item.optionId === 'open-api-basic',
    )
    expect(cell?.periods?.[0]?.cost).toEqual({
      status: 'calculated',
      value: { amount: '4460.544', currency: 'USD' },
    })
    expect(summary.record.runId).toBe(mix.record.runId)
    expect(crossover.record.runId).toBe(mix.record.runId)
    expect(summary.statements.map((statement) => statement.questionType)).toEqual([
      'budget',
      'deployment_mix',
      'savings',
    ])
    expect(crossover).toMatchObject({
      selfHostOptionId: 'neocloud-a100',
      apiOptionIds: ['closed-api-balanced', 'open-api-balanced'],
    })
    expect(file.fileName).toBe(`ai-cost-${mix.record.runId}.csv`)
    expect(file.content.startsWith('﻿업무,배포 방식,기간')).toBe(true)
    const serialized = JSON.stringify(summary)
    for (const expression of FORBIDDEN_EXPRESSIONS) {
      expect(serialized).not.toContain(expression)
    }
  })

  it('보고서와 JSON 내보내기를 실제 기준정보로 만들고, 요약 화면과 같은 계산 실행 ID와 누적 금액을 사용한다', async () => {
    // Arrange
    const container = createContainer()
    const scenario = await defaultScenario()

    // Act
    const [summary, report, file] = await Promise.all([
      container.composeDecisionSummary.execute(scenario).then(valueOf),
      container.buildReport.execute(scenario).then(valueOf),
      container.exportResultJson.execute(scenario).then(valueOf),
    ])

    // Assert
    expect(report.summary).toEqual(summary)
    // 보고서는 기준정보의 확인 사항을 원문 그대로 표시하므로, 확인 사항까지 금지 표현이 없는지 확인한다.
    const serialized = JSON.stringify(report)
    for (const expression of FORBIDDEN_EXPRESSIONS) {
      expect(serialized).not.toContain(expression)
    }
    expect(file.fileName).toBe(`ai-cost-${summary.record.runId}.json`)
    expect(file.mimeType).toBe('application/json;charset=utf-8')
    const document = JSON.parse(file.content) as {
      readonly record: { readonly runId: string; readonly releaseId: string }
      readonly selected: { readonly cumulative: { readonly amount: string | null } }
    }
    expect(document.record).toMatchObject({
      runId: summary.record.runId,
      releaseId: '2026-06-workbook',
    })
    expect(document.selected.cumulative.amount).toBe(
      summary.budget.cumulative.status === 'calculated'
        ? summary.budget.cumulative.value.amount
        : null,
    )
  })

  it('처리량 측정값 파일을 읽어 기준정보의 가동률로 월 처리량을 구하고 시나리오에 적용한다', async () => {
    // Arrange
    const container = createContainer()
    const scenario = await defaultScenario()
    const csv = [
      '모델,하드웨어,응답 속도,GPU당 처리량,출처,측정일',
      'Llama 4 Scout,A100,50,2500,InferenceX,2026-09-01',
      'Llama 4 Scout,A100,50,0,InferenceX,2026-09-01',
    ].join('\n')

    // Act
    const imported = valueOf(await container.importThroughputMeasurements.execute(csv))
    const [measurement] = imported.measurements
    const [curve] = imported.curves
    if (measurement === undefined || curve === undefined) throw new Error('측정값이 없다')
    const crossover = valueOf(
      await container.analyzeCrossover.execute({ ...scenario, throughput: curve.throughput }),
    )

    // Assert: 2,500 × 3,600 × 730 × 0.75(Infra TCO!AD49)
    expect(imported.utilization).toEqual({ value: '0.75', sourceRef: 'Infra TCO!AD49' })
    expect(measurement.tokensPerGpuPerMonth).toBe('4927500000')
    expect(imported.errors.map(({ rowNumber, field }) => [rowNumber, field])).toEqual([
      [3, 'tokensPerSecondPerGpu'],
    ])
    expect(crossover.throughput).toEqual({
      tokensPerGpuPerMonth: '4927500000',
      source: 'measured',
      sourceRef: 'InferenceX · Llama 4 Scout · A100',
      measuredAt: '2026-09-01',
      curve: [{ interactivity: '50', tokensPerGpuPerMonth: '4927500000' }],
    })
  })

  it('공유 링크로 기본 시나리오를 복원한다', async () => {
    // Arrange
    const { shareStateCodec } = createContainer()
    const scenario = await defaultScenario()

    // Act
    const restored = shareStateCodec.decode(shareStateCodec.encode({ version: 1, scenario }))

    // Assert
    expect(restored.scenario).toEqual(scenario)
  })

  it('브라우저 저장소가 없는 환경에서도 저장은 오류 결과로 끝나고 계산은 계속한다', async () => {
    // Arrange
    const container = createContainer({
      storage: () => {
        throw new ReferenceError('localStorage is not defined')
      },
    })
    const scenario = await defaultScenario()

    // Act
    const saved = await container.scenarioRepository.save({
      id: 'draft',
      name: '초안',
      savedAt: '2026-09-25T00:00:00.000Z',
      scenario,
    })
    const overview = await container.calculateScenario.execute(scenario)

    // Assert
    expect(saved).toMatchObject({ ok: false, error: { code: 'STORAGE_UNAVAILABLE' } })
    expect(overview.ok).toBe(true)
  })

  it('비용 절감 실험을 실제 기준정보로 계산하고, 실험을 켜지 않으면 다른 화면과 같은 계산 실행 ID를 사용한다', async () => {
    // Arrange
    const container = createContainer()
    const scenario = await defaultScenario()
    const mix = valueOf(await container.buildDeploymentMix.execute(scenario))

    // Act
    const off = valueOf(await container.runOptimizationExperiments.execute(scenario))
    const on = valueOf(
      await container.runOptimizationExperiments.execute({
        ...scenario,
        experiments: { commitment: { enabled: true, pricingCondition: 'on_demand' } },
      }),
    )

    // Assert
    expect(off.record.runId).toBe(mix.record.runId)
    expect(off.experiments.map(({ status }) => status)).toEqual([
      'disabled',
      'disabled',
      'disabled',
      'disabled',
      'disabled',
      'disabled',
    ])
    expect(off.combined).toBeUndefined()
    // 기본 조합의 Open API 대안에는 캐시 단가가 없고, research 업무는 GPU 대안(neocloud-a100)을 선택했다.
    const caching = off.experiments.find(({ kind }) => kind === 'prompt_caching')
    expect(caching?.applicability.map(({ skip }) => skip?.reason)).toEqual([
      'NO_CACHE_PRICING',
      'NO_CACHE_PRICING',
      'GPU_OPTION',
      'NO_CACHE_PRICING',
    ])
    expect(on.record.runId).not.toBe(mix.record.runId)
    expect(on.base).toEqual(off.base)
    // NeoCloud A100의 온디맨드 단가($2.21/GPU시간)는 1년 예약 단가($1.28)보다 높으므로 비용이 늘어난다.
    expect(on.combined?.kinds).toEqual(['commitment'])
    const difference = on.combined?.difference
    expect(difference?.status).toBe('calculated')
    expect(difference?.status === 'calculated' && Number(difference.value.amount) > 0).toBe(true)
  })

  it('실제 기준정보의 기본 시나리오를 이름을 붙여 저장하고, 목록에서 불러온 뒤 삭제한다', async () => {
    // Arrange
    const items = new Map<string, string>()
    const storage = {
      get length() {
        return items.size
      },
      key: (index: number) => [...items.keys()][index] ?? null,
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => {
        items.set(key, value)
      },
      removeItem: (key: string) => {
        items.delete(key)
      },
    }
    const container = createContainer({ storage: () => storage })
    const scenario = await defaultScenario()

    // Act
    const saved = valueOf(await container.saveScenario.execute({ name: ' 기본안 ', scenario }))
    const library = valueOf(await container.listScenarios.execute())
    const loaded = valueOf(await container.loadScenario.execute(saved.id))
    const deleted = valueOf(await container.deleteScenario.execute(saved.id))

    // Assert
    const { replaced, ...summary } = saved
    expect(replaced).toBe(false)
    expect(summary.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
    expect(Number.isNaN(Date.parse(summary.savedAt))).toBe(false)
    expect(library).toEqual({ entries: [summary], corruptCount: 0 })
    expect(loaded).toEqual({ ...summary, name: '기본안', scenario })
    expect(deleted).toEqual({ id: saved.id })
    expect(items.size).toBe(0)
  })

  describe('기본 저장소', () => {
    afterEach(() => {
      vi.unstubAllGlobals()
    })

    it('저장소를 지정하지 않으면 브라우저 저장소(localStorage)에 저장한다', async () => {
      // Arrange
      const items = new Map<string, string>()
      vi.stubGlobal('localStorage', {
        get length() {
          return items.size
        },
        key: (index: number) => [...items.keys()][index] ?? null,
        getItem: (key: string) => items.get(key) ?? null,
        setItem: (key: string, value: string) => items.set(key, value),
      })
      const scenario = await defaultScenario()

      // Act
      const saved = await createContainer().scenarioRepository.save({
        id: 'draft',
        name: '초안',
        savedAt: '2026-09-25T00:00:00.000Z',
        scenario,
      })

      // Assert
      expect(saved.ok).toBe(true)
      expect(items.has('ai-cost-dashboard:scenario:draft')).toBe(true)
    })
  })
})

describe('createContainer 업무 단위 견적', () => {
  it('업무 단위 견적의 기준안(Closed API) 연간 비용은 워크북 Cost Analysis 시트의 Claude 모델 비용과 같다', async () => {
    // Arrange
    const container = createContainer()
    const scenario = valueOf(await container.createDefaultScenario.execute(undefined, 'tasks'))

    // Act
    const mix = valueOf(await container.buildDeploymentMix.execute(scenario))

    // Assert: Cost Analysis I21(Haiku), I56, I90, I124, I158(Sonnet), I185, I204(Opus), I219
    const baselineCost = (workloadId: string) => {
      const optionId = scenario.baselineSelection[workloadId] ?? ''
      const cell = mix.cells.find(
        (item) => item.workloadId === workloadId && item.optionId === optionId,
      )
      const cost = cell?.periods?.[0]?.cost
      return cost?.status === 'calculated' ? cost.value.amount : cost?.status
    }
    expect(
      [
        'newsletter-draft',
        'internal-helpdesk',
        'email-draft',
        'social-post',
        'data-summary',
        'screenshot-analysis',
        'codebase-qa',
        'agentic-coding',
      ].map(baselineCost),
    ).toEqual(['145200', '102960', '237600', '147840', '712800', '202752', '4804800', '39600000'])
  })

  it('견적 방식을 바꾸면 업무 단위 견적의 기본 시나리오로 계산한다', async () => {
    // Arrange
    const container = createContainer()
    const scenario = await defaultScenario()

    // Act
    const switched = valueOf(await container.switchWorkloadSet.execute(scenario, 'tasks'))
    const overview = valueOf(await container.calculateScenario.execute(switched))

    // Assert
    expect(overview.workloadSet.name).toBe('업무 단위 견적')
    expect(overview.workloadSets.map(({ id }) => id)).toEqual(['enterprise', 'tasks'])
    expect(overview.periods.map(({ label, employees }) => [label, employees])).toEqual([
      ['연간', '20000'],
    ])
    // 뉴스레터 초안: 20,000명 × 일 5회 × 22일 × 12개월 × 요청당 입력 500·출력 1,000 = 입력 13,200M, 출력 26,400M
    const newsletter = overview.workloads.find(
      ({ workloadId }) => workloadId === 'newsletter-draft',
    )
    expect(newsletter?.demand[0]).toMatchObject({
      users: '20000',
      monthlyInputTokens: '1100000000',
      monthlyOutputTokens: '2200000000',
    })
  })
})

describe('createContainer 모델 목록', () => {
  it('실제 기준정보의 모델 34개와 연결하지 않은 이름 4개를 반환한다', async () => {
    // Act
    const catalog = valueOf(await createContainer().listModelCatalog.execute())

    // Assert
    expect(catalog.release).toMatchObject({ releaseId: '2026-06-workbook', currency: 'USD' })
    expect(catalog.totalModels).toBe(34)
    expect(catalog.models).toHaveLength(34)
    expect(catalog.unlinkedNames.map(({ name }) => name)).toEqual([
      'Sarvam-105B',
      'Qwen3.6',
      'DeepSeek V4',
      'Meta Llama 4 (Scout / Maverick)',
    ])
    // Qwen3.6은 GPU 대안 3개의 모델 표기에 있지만 모델에 연결하지 않는다.
    expect(
      catalog.unlinkedNames.find(({ name }) => name === 'Qwen3.6')?.options.map(({ id }) => id),
    ).toEqual(['hyperscaler-a100', 'neocloud-a100', 'on-premise-a100'])
  })

  it('자체 운영 후보 4개를 번들 벤치마크 스냅숏의 측정 범위와 함께 반환하고, 목록 ID가 같은 모델에만 벤치마크 키를 연결한다', async () => {
    // Act
    const catalog = valueOf(await createContainer().listModelCatalog.execute())

    // Assert
    expect(catalog.benchmarkSource).toEqual({
      snapshotId: 'inferencex-2026-09-29',
      name: 'SemiAnalysis InferenceX™',
      retrievedAt: '2026-09-29',
    })
    expect(
      catalog.selfHostCandidates?.map(({ name, qualityTier, catalogModelId, hardwareIds }) => [
        name,
        qualityTier,
        catalogModelId,
        hardwareIds.length,
      ]),
    ).toEqual([
      ['Qwen-3.5-397B-A17B', 'balanced', undefined, 9],
      ['Kimi-K2.5', 'balanced', 'kimi-k2-5', 8],
      ['DeepSeek-V4-Pro', 'flagship', 'deepseek-v4-pro', 8],
      ['MiniMax-M3', 'flagship', 'minimax-m3', 9],
    ])
    const linked = catalog.models.filter(({ benchmark }) => benchmark !== undefined)
    expect(linked.map(({ id, benchmark }) => [id, benchmark?.modelKey])).toEqual([
      ['deepseek-v4-pro', 'dsv4'],
      ['minimax-m3', 'minimaxm3'],
      ['kimi-k2-5', 'kimik2.5'],
    ])
    // DeepSeek-V4-Flash는 이름이 비슷한 DeepSeek-V4.1-Flash와 연결하지 않는다.
    expect(catalog.models.find(({ id }) => id === 'deepseek-v4-flash')?.benchmark).toBeUndefined()
  })

  it('모델 성능 비교는 기본 시나리오의 첫 업무로 모델 24개를 Epoch AI 지수와 대표 단가로 비교하고, 대응하지 않은 모델 10개를 따로 반환한다', async () => {
    // Act
    const view = valueOf(
      await createContainer().compareModelPerformance.execute(await defaultScenario()),
    )

    // Assert
    expect(view).toMatchObject({
      workloadId: 'productivity',
      metric: 'eci',
      source: { name: 'Epoch AI', license: 'CC BY 4.0', snapshotId: 'epoch-2026-09-30' },
      price: { releaseId: '2026-06-workbook', currency: 'USD' },
    })
    expect(view.points).toHaveLength(24)
    expect(view.missing.map(({ modelId }) => modelId)).toContain('grok-4-3')
    expect(view.missing).toHaveLength(10)
    // Claude Haiku 4.5: 요청당 800 + 1,200토큰, (800 × $1 + 1,200 × $5) ÷ 2,000 = $3.4
    expect(view.points.find(({ modelId }) => modelId === 'claude-haiku-4-5')).toMatchObject({
      score: { value: '142.42' },
      blendedPricePerMillion: { amount: '3.4', currency: 'USD' },
      applicableOptions: [{ optionId: 'closed-api-basic' }],
    })
    expect(view.points.some(({ onFrontier }) => onFrontier)).toBe(true)
    // 공개 가중치이면서 InferenceX 측정이 있는 후보 모델(Kimi K2.5, DeepSeek-V4-Pro, MiniMax-M3)은 자체 운영 지표가 있다.
    expect(
      view.points.filter(({ selfHost }) => selfHost !== undefined).map(({ modelId }) => modelId),
    ).toEqual(expect.arrayContaining(['kimi-k2-5', 'deepseek-v4-pro', 'minimax-m3']))
    expect(view.points.find(({ modelId }) => modelId === 'kimi-k2-5')?.selfHost).toMatchObject({
      snapshotId: 'inferencex-2026-09-29',
      costPerMillion: { currency: 'USD' },
    })
  })

  it('하드웨어 비교는 기본 시나리오의 첫 업무를 번들 스냅숏과 가격 목록으로 비교하고, 모든 측정 하드웨어의 운영점 값을 계산한다', async () => {
    // Arrange
    const container = createContainer()

    // Act
    const view = valueOf(await container.compareHardware.execute(await defaultScenario()))

    // Assert: 생산성·운영 업무(요청당 800·1,200토큰)는 1k/1k 측정값을 근사값으로 사용한다.
    expect(view).toMatchObject({
      workloadId: 'productivity',
      model: { key: 'qwen3.5', qualityTier: 'balanced' },
      scenario: { id: '1k/1k', approximated: true, selection: 'length_match' },
      precision: 'fp8',
      operatingPointSource: 'common_range',
      source: { name: 'SemiAnalysis InferenceX™', snapshotId: 'inferencex-2026-09-29' },
      priceCatalog: { catalogId: 'gpu-prices-2026-09' },
      apiBaseline: { optionId: 'open-api-balanced' },
    })
    expect(view.hardware.map(({ hardwareId }) => hardwareId)).toEqual([
      'h100',
      'h200',
      'b200',
      'b300',
      'gb200',
      'gb300',
      'mi300x',
      'mi325x',
      'mi355x',
      'a100',
    ])
    expect(view.hardware.filter(({ operating }) => operating.status === 'out_of_range')).toEqual([])
    expect(view.envelope.length).toBeGreaterThan(0)
  })

  it('비교 화면의 B200을 리서치 업무에 적용하면, 공개 온디맨드 중앙값 가격과 운영점의 MTP 곡선을 저장하고, 요약을 다시 계산한다', async () => {
    // Arrange
    const container = createContainer()

    // Act
    const applied = valueOf(
      await container.applyHardwareOption.execute(await defaultScenario(), {
        hardwareId: 'b200',
        settings: { workloadId: 'research' },
      }),
    )
    const summary = valueOf(await container.composeDecisionSummary.execute(applied.scenario))

    // Assert: 리서치 업무(요청당 20,000·5,000토큰)는 8k/1k 곡선을 근사값으로 사용하고, 운영점은 모든 측정 하드웨어의
    // 공통 측정 범위에서 가장 낮은 47토큰/초다.
    expect(applied).toMatchObject({
      optionId: 'hw-b200',
      optionName: 'NeoCloud GPU · B200',
      workloadId: 'research',
    })
    expect(applied.scenario.selection.research).toBe('hw-b200')
    expect(applied.scenario.hardwareOptions).toMatchObject([
      {
        optionId: 'hw-b200',
        hardwareId: 'b200',
        hosting: 'neocloud',
        modelKey: 'qwen3.5',
        precision: 'fp8',
        snapshotId: 'inferencex-2026-09-29',
        gpusPerUnit: '1',
        price: {
          hourlyPerGpu: '7.15',
          source: 'public_list',
          pricingCondition: 'on_demand',
          entryId: 'nebius-b200-on-demand',
        },
        workloads: {
          research: {
            curveId: '["qwen3.5","b200","sglang","fp8","mtp",false,"fixed",8192,1024,"2026-09-18"]',
            operatingPoint: '47',
          },
        },
      },
    ])
    expect(summary.budget.cumulative).toEqual({
      status: 'calculated',
      value: { amount: '1561822.944', currency: 'USD' },
    })
    expect(summary.recommendedMix?.changes).toEqual([
      { workloadId: 'research', fromOptionId: 'hw-b200', toOptionId: 'open-api-balanced' },
    ])
    expect(
      summary.hardwareTippingPoints?.map(({ optionId, status, measured }) => [
        optionId,
        status,
        measured?.tokensPerGpuPerMonth,
      ]),
    ).toEqual([['hw-b200', 'not_met', '20098253580']])
  })

  it('검토 문서의 예시 조건(Qwen-3.5 FP8 8k/1k, 30토큰/초, 월 143B토큰)에서 B200 조직 견적 $3.70은 GPU 8개와 월 $44,108이다', async () => {
    // Arrange
    const container = createContainer()

    // Act
    const view = valueOf(
      await container.compareHardware.execute(await defaultScenario(), {
        modelKey: 'qwen3.5',
        scenarioId: '8k/1k',
        precision: 'fp8',
        operatingPoint: '30',
        monthlyTokens: '143000000000',
        operatingCostPerMonth: '22500',
        hardware: { b200: { orgQuote: '3.7' } },
      }),
    )

    // Assert: 30토큰/초에서 MTP 구성의 GPU당 11,579토큰/초이므로, 올림(143B × 1.2 ÷ 22.82B) = 8개다.
    const b200 = view.hardware.find(({ hardwareId }) => hardwareId === 'b200')
    expect(b200?.curve).toMatchObject({ specDecoding: 'mtp', framework: 'sglang' })
    expect(b200?.operating).toMatchObject({
      status: 'calculated',
      provisionedGpus: '8',
      monthlyTotal: { amount: '44108', currency: 'USD' },
    })
  })

  it('Nemotron 3 Ultra는 세 시트의 단가가 서로 달라 단가 기록 불일치로 판단한다', async () => {
    // Act
    const catalog = valueOf(await createContainer().listModelCatalog.execute())

    // Assert
    const ultra = catalog.models.find(({ id }) => id === 'nemotron-3-ultra')
    expect(ultra?.priceAgreement).toBe('inconsistent')
    expect(
      ultra?.tokenPrices.map(({ source, inputPerMillion, outputPerMillion, sourceRef }) => [
        source,
        inputPerMillion.amount,
        outputPerMillion.amount,
        sourceRef,
      ]),
    ).toEqual([
      ['model_price_sheet', '5', '2.5', 'AI Source Model Cost Data Colle!H26:I26'],
      ['cost_analysis', '0.6', '3.6', 'Cost Analysis!G37:H37'],
      ['research', '0.5', '2.5', 'AI Models Competitive Research!L13:M13'],
      ['deployment_option', '2.5', '5', 'Infra TCO!H39:I39'],
    ])
    expect(
      catalog.models
        .filter(({ priceAgreement }) => priceAgreement === 'inconsistent')
        .map(({ id }) => id),
    ).toEqual([
      'deepseek-v4-pro',
      'nemotron-3-super',
      'nemotron-3-ultra',
      'llama-4-maverick',
      'qwen3-6-flash',
      'qwen3-7-plus',
      'qwen3-7-max',
    ])
  })

  it('Llama 4 Scout의 API 대안 단가와 GPU 대안 3개의 단가를 함께 반환한다', async () => {
    // Act
    const catalog = valueOf(await createContainer().listModelCatalog.execute())

    // Assert
    const scout = catalog.models.find(({ id }) => id === 'llama-4-scout')
    expect(scout?.channels).toEqual(['api', 'gpu'])
    expect(
      scout?.gpuPrices.map(({ option, pricingCondition, per, price, sourceRef }) => [
        option.id,
        pricingCondition ?? 'purchase',
        per,
        price.amount,
        sourceRef,
      ]),
    ).toEqual([
      ['hyperscaler-a100', 'on_demand', 'unit', '40.97', 'Infra TCO!Y36'],
      ['neocloud-a100', 'on_demand', 'gpu', '2.21', 'Infra TCO!Y51'],
      ['neocloud-a100', 'reserved_1_month', 'gpu', '1.66', 'Infra TCO!Z51'],
      ['neocloud-a100', 'reserved_1_year', 'gpu', '1.28', 'Infra TCO!AA51'],
      ['on-premise-a100', 'purchase', 'unit', '232000', 'Infra TCO!Q70'],
    ])
  })

  it('공급 채널 필터는 대시보드 대안이나 단가 기록이 있는 모델만 남긴다', async () => {
    // Arrange
    const container = createContainer()

    // Act
    const [api, gpu, seat] = await Promise.all([
      container.listModelCatalog.execute({ channel: 'api' }),
      container.listModelCatalog.execute({ channel: 'gpu' }),
      container.listModelCatalog.execute({ channel: 'seat' }),
    ])

    // Assert
    // 모든 모델에 워크북 단가 기록이 있으므로, API 대안이 사용하지 않는 모델도 API 채널에 남는다.
    expect(valueOf(api).models).toHaveLength(34)
    expect(valueOf(gpu).models.map(({ id }) => id)).toEqual(['nemotron-3-super', 'llama-4-scout'])
    expect(valueOf(seat).models.map(({ id }) => id)).toEqual([
      'claude-opus-4-8',
      'gpt-5-5',
      'grok-4-3',
    ])
    const opus = valueOf(seat).models[0]
    expect(
      opus?.seatPrices.map(({ option, billing, pricePerSeatPerMonth }) => [
        option.id,
        billing,
        pricePerSeatPerMonth.amount,
      ]),
    ).toEqual([
      ['claude-team-standard', 'monthly', '25'],
      ['claude-team-standard', 'annual', '20'],
      ['claude-team-premium', 'monthly', '125'],
      ['claude-team-premium', 'annual', '100'],
    ])
  })
})
