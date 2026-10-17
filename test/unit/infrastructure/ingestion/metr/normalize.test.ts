import { describe, expect, it } from 'vitest'
import { Decimal } from '@/domain/value-objects/decimal'
import { normalizeMetrTimeHorizons } from '@/infrastructure/ingestion/metr/normalize'
import source10 from '../../../../fixtures/model-performance/metr-20261013/benchmark_results_1_0.scalars.json'
import source11 from '../../../../fixtures/model-performance/metr-20261013/benchmark_results_1_1.scalars.json'

const pin11 = {
  url: 'https://metr.org/assets/benchmark_results_1_1.yaml',
  retrievedAt: '2026-10-13T01:39:34.5055293Z',
  rawHash: 'aae31902b0519a4da73e16643915e5e8aca13cd3315c3aac893ce3d6dfe92ad9',
  projectionHash: 'a763861f102813d214292272d06cee9e07f4bb270ea6167f4cebbbefa7c2128e',
  bytes: 16255,
}

describe('METR 고정 원값 정규화', () => {
  it('실제 TH1.1의 50/80 성공 수준·전문가 분·scaffold·원값 CI와 미확인 평가일·권리를 보존합니다', async () => {
    expect(await normalizeMetrTimeHorizons(source11, pin11)).toMatchObject({
      schemaVersion: 3,
      source: {
        key: 'metr',
        rawHash: pin11.rawHash,
        referenceRights: 'unconfirmed',
        lastActiveUpdate: '2026-09-08',
        reliabilityLimit: { value: Decimal.parse('960'), unit: 'min' },
      },
      metrics: [
        {
          id: 'p50_horizon_length',
          kind: 'duration',
          unit: 'min',
          family: 'external_time_horizon',
          basis: 'human_task_length',
        },
        {
          id: 'p80_horizon_length',
          kind: 'duration',
          unit: 'min',
          family: 'external_time_horizon',
          basis: 'human_task_length',
        },
      ],
      models: expect.arrayContaining([
        expect.objectContaining({
          sourceModel: 'claude_3_5_sonnet_20240620_inspect',
          releaseDate: '2024-06-20',
          measurements: [
            expect.objectContaining({
              metric: 'p50_horizon_length',
              value: Decimal.parse('11.395377'),
              low: Decimal.parse('5.489734'),
              high: Decimal.parse('22.384214'),
              confidence: { level: null, method: null, sourceRef: null },
              evaluatedAt: null,
              derivation: 'unknown',
              conditions: expect.objectContaining({
                successThreshold: Decimal.parse('0.5'),
                suiteVersion: 'TH1.1',
                scaffolds: source11.results.claude_3_5_sonnet_20240620_inspect.scaffolds,
              }),
            }),
            expect.objectContaining({
              metric: 'p80_horizon_length',
              value: Decimal.parse('1.671757'),
              conditions: expect.objectContaining({ successThreshold: Decimal.parse('0.8') }),
            }),
          ],
        }),
      ]),
    })
  })

  it('TH1.0과 TH1.1을 다른 suite로 보존하며 1.0 값을 1.1 값으로 채우지 않습니다', async () => {
    const firstModel = Object.values(source10.results)[0]!
    expect(
      await normalizeMetrTimeHorizons(source10, {
        ...pin11,
        url: 'https://metr.org/assets/benchmark_results_1_0.yaml',
        rawHash: 'f15fd2f13cd8d28f06f5430fabf21dcd1284193ec152bdedc34e11dcc525df66',
        projectionHash: 'f33b867045233847e379da8466183c14d439fc99fa4fce54c9e3c2e737fa245f',
        bytes: 14328,
      }),
    ).toMatchObject({
      models: expect.arrayContaining([
        expect.objectContaining({
          measurements: expect.arrayContaining([
            expect.objectContaining({
              value: Decimal.parse(String(firstModel.metrics.p50_horizon_length.estimate)),
              conditions: expect.objectContaining({ suiteVersion: 'TH1.0' }),
            }),
          ]),
        }),
      ]),
    })
  })

  it('공식 TH1.1 문서의 TH1.0 관측행은 원래 suite·scaffold·집계 조건과 비교 제한을 보존합니다', async () => {
    const normalized = await normalizeMetrTimeHorizons(source11, pin11)
    const row = normalized.models.find((model) => model.sourceModel === 'gpt2')
    expect(row?.measurements[0]).toMatchObject({
      value: Decimal.parse(source11.results.gpt2.metrics.p50_horizon_length.estimate),
      conditions: {
        suiteVersion: 'TH1.0',
        scaffolds: source11.results.gpt2.scaffolds,
        inferenceConditions: {
          documentSuiteVersion: 'TH1.1',
          documentLongTasksVersion: source11.long_tasks_version,
          rowLongTasksVersion: 'not_declared_per_row',
          comparisonScope: 'same_row_suite_and_scaffold',
        },
      },
    })
  })

  it('미매핑 공식 모델은 source_model이며 자가 구축·catalog·실제 endpoint를 만들지 않습니다', async () => {
    const normalized = await normalizeMetrTimeHorizons(source11, pin11)
    for (const model of normalized.models)
      expect(model.subject).toEqual({ kind: 'source_model', sourceModelKey: model.sourceModel })
  })

  it('합성 경계 반례의 원값 0과 누락·CI 미제공은 구분합니다', async () => {
    const document = structuredClone(source11)
    const row = document.results.claude_3_5_sonnet_20240620_inspect
    const sparse = {
      ...row,
      metrics: { p50_horizon_length: { estimate: '0', ci_low: null, ci_high: null } },
    }
    expect(
      await normalizeMetrTimeHorizons({ ...document, results: { selected: sparse } }, pin11),
    ).toMatchObject({
      models: [
        {
          measurements: [
            expect.objectContaining({
              metric: 'p50_horizon_length',
              value: Decimal.ZERO,
              low: null,
              high: null,
            }),
            expect.objectContaining({
              metric: 'p80_horizon_length',
              value: null,
              low: null,
              high: null,
              confidence: null,
            }),
          ],
        },
      ],
    })
  })

  it.each([
    'negative',
    'inverted_ci',
    'unsupported_row_suite',
    'mismatched_source',
    'empty_scaffold',
  ] as const)('%s 원문은 미확인 값이나 합격 값으로 바꾸지 않고 거부합니다', async (reason) => {
    const document = structuredClone(source11)
    const row = document.results.claude_3_5_sonnet_20240620_inspect
    if (reason === 'negative') row.metrics.p50_horizon_length.estimate = '-1'
    if (reason === 'inverted_ci') row.metrics.p50_horizon_length.ci_low = '50'
    if (reason === 'unsupported_row_suite') row.benchmark_name = 'METR-Horizon-v2.0'
    if (reason === 'empty_scaffold') row.scaffolds = []
    await expect(
      normalizeMetrTimeHorizons(
        document,
        reason === 'mismatched_source'
          ? { ...pin11, url: 'https://metr.org/assets/benchmark_results_1_0.yaml' }
          : pin11,
      ),
    ).rejects.toMatchObject({ code: 'REFERENCE_DATA_INVALID' })
  })
})
