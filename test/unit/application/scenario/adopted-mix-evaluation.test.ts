import { describe, expect, it } from 'vitest'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import {
  evaluateMix,
  evaluateSingleChange,
  workloadCumulative,
} from '@/application/scenario/mix-evaluation'
import { outcomeOf, assessAssumptions } from '@/application/scenario/assumption-assessment'
import { prepareScenario } from '@/application/scenario/prepare-scenario'
import { searchRecommendedMix } from '@/application/scenario/recommended-mix'
import { buildMixView } from '@/application/use-cases/build-deployment-mix'
import { composeSummary } from '@/application/use-cases/compose-decision-summary'
import { reportOf } from '@/application/use-cases/build-report'
import { toResultDocument } from '@/application/mappers/result-document'
import {
  parseResultDocument,
  resultDocumentSchema,
} from '@/infrastructure/persistence/result-document-schema'
import { CsvResultExporter } from '@/infrastructure/export/csv-result-exporter'
import { resultTableFromDocument } from '@/application/platform/calculation/result-table'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { d } from '../../../support/values'
import { priceRevisionInput } from '../../../support/price-revision'
import { createProjectFakes } from '../../../support/platform-project-fakes'
import { GetStoredReport } from '@/application/platform/use-cases/calculations/get-stored-report'
import { ExportStoredRun } from '@/application/platform/use-cases/calculations/export-stored-run'
import { ApproveBudgetBaseline } from '@/application/platform/use-cases/budgets/approve-budget-baseline'
import { JsonResultExporter } from '@/infrastructure/export/json-result-exporter'
import {
  FakeReferenceDataRepository,
  syntheticScenario,
  releaseWithDiscounts,
  syntheticRelease,
} from '../../../support/application'

const dependencies = () => ({
  referenceData: new FakeReferenceDataRepository(),
  hasher: new Sha256Hasher(),
})
const rules = { contextReduction: { enabled: true, workloadIds: ['chat'], reduction: '0.2' } }
function input(overrides: Partial<ScenarioInput> = {}): ScenarioInput {
  const base = syntheticScenario()
  return {
    ...base,
    selection: base.baselineSelection,
    schemaVersion: 6,
    adoptedImprovements: rules,
    ...overrides,
  }
}
const amount = (cost: ReturnType<typeof evaluateMix>['cumulative']) =>
  cost.status === 'calculated' ? cost.value.amount.toString() : cost.status
const usd = (value: string) => ({ status: 'calculated', value: { amount: value, currency: 'USD' } })

describe('채택 규칙의 원본 기반 공통 평가', () => {
  it('계획의 1400→720→504→252달러 표본을 실제 조합 가격으로 계산하고 반복 보고·JSON·CSV에 보존한다', async () => {
    const release = syntheticRelease()
    const fixture = {
      ...release,
      periods: [{ ...release.periods[0]!, months: { value: d('1') } }],
      workloads: release.workloads.filter((workload) => workload.id === 'agent'),
      options: release.options.map((option) => {
        if (option.kind !== 'api' || !['api-basic', 'api-balanced'].includes(option.id))
          return option
        const modelId = option.id === 'api-basic' ? 'model-a' : 'model-b'
        const rates = option.id === 'api-basic' ? ['10', '20', '1'] : ['2', '4', '0.2']
        const batchRates = option.id === 'api-basic' ? ['5', '10', '0.5'] : ['1', '2', '0.1']
        const query = {
          scope: { kind: 'public' as const },
          modelId,
          optionId: option.id,
          provider: 'Fixture',
          channel: 'native_api',
          region: null,
          valuationDate: '2026-10-02',
        }
        return {
          ...option,
          qualityTier: option.id === 'api-basic' ? ('flagship' as const) : ('balanced' as const),
          pricing: {
            ...option.pricing,
            inputPerMillion: d(rates[0]!),
            outputPerMillion: d(rates[1]!),
          },
          priceSelection: {
            query,
            revisions: [false, true].flatMap((batch) =>
              (['input_token', 'output_token', 'cache_read'] as const).map((dimension, index) =>
                priceRevisionInput({
                  scope: query.scope,
                  modelId,
                  optionId: option.id,
                  provider: query.provider,
                  channel: query.channel,
                  region: query.region,
                  id: `${option.id}-${dimension}-${batch}`,
                  logicalKey: `${option.id}-${dimension}-${batch}`,
                  dimension,
                  unitQuantity: '1000000',
                  rate: (batch ? batchRates : rates)[index]!,
                  conditions: batch ? { batch: true } : {},
                }),
              ),
            ),
          },
        }
      }),
    }
    const original = input({
      periods: [{ periodId: 'Y1', employees: '1000' }],
      workloads: [
        {
          workloadId: 'agent',
          requiredTier: 'basic',
          dataRequirement: 'any',
          participationRates: { Y1: '0.1' },
          demand: { inputTokensPerRequest: '50000', outputTokensPerRequest: '10000' },
        },
      ],
      selection: { agent: 'api-basic' },
      baselineSelection: { agent: 'api-basic' },
      adoptedImprovements: {},
    })
    const routing = {
      modelRouting: {
        enabled: true,
        workloadIds: ['agent'],
        topShare: '0.5',
        routedOptionId: 'api-balanced',
      },
      contextReduction: { enabled: true, workloadIds: ['agent'], reduction: '0.2' },
    }
    const caching = {
      ...routing,
      promptCaching: { enabled: true, workloadIds: ['agent'], readShare: '0.5', writeShare: '0' },
    }
    const batching = {
      ...caching,
      batchProcessing: { enabled: true, workloadIds: ['agent'], share: '1' },
    }
    const before = structuredClone(original)
    for (const [adoptedImprovements, expected] of [
      [{}, '1400'],
      [routing, '720'],
      [caching, '504'],
      [batching, '252'],
    ] as const) {
      const scenario = { ...original, adoptedImprovements }
      for (let repeat = 0; repeat < 2; repeat++) {
        const prepared = await prepareScenario(JSON.parse(JSON.stringify(scenario)), {
          ...dependencies(),
          referenceData: new FakeReferenceDataRepository(fixture),
        })
        const selected = evaluateMix(prepared.model, scenario.selection, 'selected')
        expect(amount(selected.cumulative), JSON.stringify(selected.cumulative)).toBe(expected)
        expect(
          amount(evaluateMix(prepared.model, scenario.baselineSelection, 'baseline').cumulative),
        ).toBe('1400')
        expect(prepared.model.demands[0]?.result.monthly.input.toString()).toBe('100000000')
        expect(prepared.model.demands[0]?.result.monthly.output.toString()).toBe('20000000')
        expect(buildMixView(prepared).selected.cumulative).toEqual(usd(expected))
        const document = toResultDocument(reportOf(prepared), scenario)
        expect(document.selected.cumulative.amount).toBe(expected)
        expect(document.workloads[0]?.cumulative.amount).toBe(expected)
        expect(resultDocumentSchema.safeParse(document).error?.issues).toBeUndefined()
        expect(parseResultDocument(JSON.parse(JSON.stringify(document)))).toEqual(document)
        expect(
          new CsvResultExporter().exportTable(resultTableFromDocument(document), 'sample').content,
        ).toContain(`,${expected},USD,`)
      }
    }
    const f = createProjectFakes(['admin'], fixture)
    const storedScenario = f.seedScenario()
    const finalInput = { ...original, adoptedImprovements: batching }
    const saved = await f.unitOfWork.run(async (tx) =>
      f.writer.write(
        f.context,
        storedScenario,
        await f.writer.prepare({ input: finalInput }, tx),
        tx,
      ),
    )
    expect(saved.run.status).toBe('completed')
    const stored = await new GetStoredReport(f.unitOfWork).execute(f.context, saved.run.id)
    expect(stored.resultDocument.selected.cumulative.amount).toBe('252')
    const exporter = new ExportStoredRun({
      unitOfWork: f.unitOfWork,
      csv: new CsvResultExporter(),
      json: new JsonResultExporter(),
    })
    expect(JSON.parse((await exporter.execute(f.context, saved.run.id, 'json')).content)).toEqual(
      stored.resultDocument,
    )
    expect((await exporter.execute(f.context, saved.run.id, 'csv')).content).toContain(',252,USD,')
    const approved = await new ApproveBudgetBaseline(f).execute(
      f.context,
      storedScenario.projectId,
      {
        runId: saved.run.id,
        reason: '독립 결합 표본의 동일 실행을 검토했다',
        expectedCurrentBaselineId: null,
      },
    )
    expect(approved.baseline.run.id).toBe(saved.run.id)
    expect(approved.baseline.snapshot.cumulative).toBe('252')
    expect(approved.baseline.snapshot.display.cumulative).toBe('252')
    expect(original).toEqual(before)
  })
  it('같은 선택과 기준도 평가 역할을 구분하고 반복 계산에 문맥 축소를 한 번만 적용한다', async () => {
    const original = input()
    const before = structuredClone(original)
    const { model } = await prepareScenario(original, dependencies())
    for (let index = 0; index < 3; index++) {
      expect(amount(evaluateMix(model, original.selection, 'selected').cumulative)).toBe('18360')
      expect(amount(evaluateMix(model, original.selection, 'baseline').cumulative)).toBe('19080')
    }
    expect(original).toEqual(before)
    expect(model.demands[0]?.result.monthly.input.toString()).toBe('100000000')
  })

  it('원본 수요를 바꾸면 이전 변환을 재사용하지 않고 바뀐 수요에 규칙을 한 번 적용한다', async () => {
    const original = input()
    const changed = input({
      periods: original.periods.map((period) => ({
        ...period,
        employees: String(Number(period.employees) * 2),
      })),
    })
    const { model } = await prepareScenario(changed, dependencies())
    expect(amount(evaluateMix(model, changed.selection, 'selected').cumulative)).toBe('36720')
    expect(amount(evaluateMix(model, changed.baselineSelection, 'baseline').cumulative)).toBe(
      '38160',
    )
  })

  it('요약·조합 선택 칸·가정 영향의 기준 금액과 후보·추천 금액이 같은 규칙으로 계산된다', async () => {
    const prepared = await prepareScenario(input(), dependencies())
    const { model } = prepared
    const selected = evaluateMix(model, model.input.selection, 'selected')
    const mix = buildMixView(prepared)
    const summary = composeSummary(prepared)
    expect(mix.selected.cumulative).toEqual(usd('18360'))
    expect(mix.baseline.cumulative).toEqual(usd('19080'))
    expect(summary.budget.cumulative).toEqual(mix.selected.cumulative)
    expect(summary.savings.baselineCumulative).toEqual(mix.baseline.cumulative)
    expect(
      mix.cells.find((cell) => cell.workloadId === 'chat' && cell.selected)?.cumulative,
    ).toEqual(usd('10080'))
    const candidate = evaluateSingleChange(model, selected, 'chat', 'api-balanced')
    expect(amount(candidate.cumulative)).toBe('13320')
    expect(
      mix.cells.find((cell) => cell.workloadId === 'chat' && cell.optionId === 'api-balanced')
        ?.totalIfSelected,
    ).toEqual(usd('13320'))
    expect(searchRecommendedMix(model)?.total.amount.toString()).toBe('13320')
    const base = outcomeOf(model)
    expect(amount(base.total)).toBe('18360')
    expect(
      assessAssumptions(model, base).every(
        (assessment) => amount(assessment.base.total) === '18360',
      ),
    ).toBe(true)
  })

  it('라우팅 분기의 금액을 원래 업무로 합산하고 실제 변환된 수요 근거를 보존한다', async () => {
    const original = input({
      selection: { ...syntheticScenario().baselineSelection, chat: 'api-flagship' },
      adoptedImprovements: {
        ...rules,
        modelRouting: {
          enabled: true,
          workloadIds: ['chat'],
          topShare: '0.5',
          routedOptionId: 'api-balanced',
        },
      },
    })
    const prepared = await prepareScenario(original, dependencies())
    const selected = evaluateMix(prepared.model, original.selection, 'selected')
    expect(amount(selected.cumulative)).toBe('36000')
    expect(amount(workloadCumulative(selected.result, 'chat', selected.application?.origins))).toBe(
      '27720',
    )
    const mix = buildMixView(prepared)
    const cell = mix.cells.find((item) => item.workloadId === 'chat' && item.selected)
    expect(cell?.cumulative).toEqual(usd('27720'))
    expect(cell?.periods?.map((period) => period.cost)).toEqual([usd('9240'), usd('18480')])
    const document = toResultDocument(reportOf(prepared), original)
    expect(
      document.workloads.find((workload) => workload.workloadId === 'chat')?.cumulative.amount,
    ).toBe('27720')
    if (document.version !== 2) throw new Error('결과 형식이 다르다')
    expect(
      document.decisionEvidence.processingBranches
        .filter(
          (row) =>
            row.selection === 'selected' &&
            row.periodId === 'Y1' &&
            row.workloadId.startsWith('chat'),
        )
        .map((row) => row.monthlyInputTokens),
    ).toEqual(['40000000', '40000000'])
    expect(parseResultDocument(document)).toEqual(document)
  })

  it('잘못된 활성 규칙은 일반 계산에서도 무시하지 않고 거부한다', async () => {
    await expect(
      prepareScenario(
        input({
          adoptedImprovements: { contextReduction: { ...rules.contextReduction, reduction: '' } },
        }),
        dependencies(),
      ),
    ).rejects.toMatchObject({
      code: 'INVALID_SCENARIO',
      issues: [
        expect.objectContaining({
          path: 'adoptedImprovements.contextReduction.reduction',
          code: 'MISSING',
        }),
      ],
    })
  })

  it('채택 라우팅과 충돌하는 후보를 규칙 없는 저가 대안으로 계산하거나 추천하지 않는다', async () => {
    const original = input({
      selection: { ...syntheticScenario().baselineSelection, chat: 'api-flagship' },
      adoptedImprovements: {
        modelRouting: {
          enabled: true,
          workloadIds: ['chat'],
          topShare: '0.5',
          routedOptionId: 'api-balanced',
        },
      },
    })
    const prepared = await prepareScenario(original, dependencies())
    const selected = evaluateMix(prepared.model, original.selection, 'selected')
    const candidate = evaluateSingleChange(prepared.model, selected, 'chat', 'api-balanced')
    expect(candidate.cumulative).toMatchObject({
      status: 'unknown',
      reasonCode: 'ADOPTED_IMPROVEMENT_NOT_APPLICABLE',
    })
    const recommendation = searchRecommendedMix(prepared.model)
    expect(recommendation?.selection.chat).toBe('api-flagship')
    expect(recommendation?.total.amount.toString()).toBe('37980')
    const cell = buildMixView(prepared).cells.find(
      (row) => row.workloadId === 'chat' && row.optionId === 'api-balanced',
    )
    expect(cell?.cumulative?.status).toBe('unknown')
    expect(cell?.totalIfSelected?.status).toBe('unknown')
  })

  it('미리보기 조작값은 일반 실행 해시를 바꾸지 않고 채택과 제거는 원본 의미에 맞는 해시를 만든다', async () => {
    const original = syntheticScenario()
    const raw = await prepareScenario(original, dependencies())
    const adopted = await prepareScenario(
      { ...original, schemaVersion: 6, adoptedImprovements: rules },
      dependencies(),
    )
    const preview = await prepareScenario(
      {
        ...adopted.model.input,
        experiments: { batchProcessing: { enabled: true, workloadIds: ['chat'], share: '0.5' } },
      },
      dependencies(),
    )
    expect(adopted.record.inputHash).not.toBe(raw.record.inputHash)
    expect(preview.record.inputHash).toBe(adopted.record.inputHash)
    const removed = await prepareScenario(
      { ...original, schemaVersion: 6, adoptedImprovements: {} },
      dependencies(),
    )
    expect(removed.record).toEqual(raw.record)
  })

  it('라우팅·문맥·캐시·배치를 정해진 순서로 결합하고 업무·기간·전체 합계를 맞춘다', async () => {
    const original = input({
      adoptedImprovements: {
        modelRouting: {
          enabled: true,
          workloadIds: ['agent'],
          topShare: '0.5',
          routedOptionId: 'api-basic',
        },
        contextReduction: { enabled: true, workloadIds: ['agent'], reduction: '0.2' },
        promptCaching: { enabled: true, workloadIds: ['agent'], readShare: '0.5', writeShare: '0' },
        batchProcessing: { enabled: true, workloadIds: ['agent'], share: '0.5' },
      },
    })
    const prepared = await prepareScenario(original, {
      ...dependencies(),
      referenceData: new FakeReferenceDataRepository(releaseWithDiscounts()),
    })
    const selected = evaluateMix(prepared.model, original.selection, 'selected')
    // 월 비용은 상위 (8M × 2.75 + 5M × 10) × 0.75 = 54, 하위 (8M × 0.55 + 5M × 2) × 0.75 = 10.8이다.
    expect(
      amount(workloadCumulative(selected.result, 'agent', selected.application?.origins)),
    ).toBe('2332.8')
    expect(amount(selected.cumulative)).toBe('14212.8')
    expect(selected.result.periods.map((period) => amount(period.total))).toEqual([
      '4737.6',
      '9475.2',
    ])
    const mix = buildMixView(prepared)
    expect(mix.selected.cumulative).toEqual(usd('14212.8'))
    expect(composeSummary(prepared).budget.cumulative).toEqual(mix.selected.cumulative)
    expect(mix.cells.filter((cell) => cell.selected).map((cell) => cell.cumulative)).toEqual([
      usd('10800'),
      usd('1080'),
      usd('2332.8'),
    ])
  })
})
