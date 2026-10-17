import { describe, expect, it, vi } from 'vitest'
import {
  RegisteredPublicSelectionAdapter,
  type RegisteredPublicSelectionDependencies,
} from '@/infrastructure/enterprise/registered-public-selection-reader'
import type { SupplyChainEvidenceSelection } from '@/domain/enterprise/public-evidence-selection'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  createBundledBenchmarkRepository,
  createBundledGpuPriceRepository,
} from '@/infrastructure/reference-data/bundled-benchmarks'

const model: Extract<SupplyChainEvidenceSelection, { kind: 'model_endpoint' }> = {
  kind: 'model_endpoint',
  performance: { sourceKey: 'epoch', snapshotId: 'epoch-fixed', snapshotHash: 'a'.repeat(64) },
  catalog: {
    releaseId: 'public-fixed',
    modelId: 'model-fixed',
    sourceOptionId: 'option-fixed',
    priceRevisionId: 'price-fixed',
  },
}
function fixture() {
  const snapshot = {
    snapshotId: 'epoch-fixed',
    contentHash: 'a'.repeat(64),
    source: {
      key: 'epoch',
      scope: { kind: 'public' },
      name: 'Epoch',
      title: 'ECI',
      url: 'https://epoch.ai',
      license: 'CC BY 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
      citation: '고정 합성 시험의 Epoch 참조',
      retrievedAt: '2026-10-01',
    },
    metrics: [{ id: 'eci', name: 'ECI', kind: 'index' }],
    excluded: [],
    models: [
      {
        subject: { kind: 'catalog', catalogModelId: 'model-fixed' },
        sourceModel: '고정모델',
        organization: '공개',
        accessibility: 'Open weights',
        releaseDate: null,
        scores: [{ metric: 'eci', value: Decimal.parse('7') }],
      },
    ],
  }
  const catalog = {
    releaseId: 'public-fixed',
    sourceNote: '합성 공개 참조 fixture',
    models: [{ id: 'model-fixed', name: '고정모델' }],
    aliases: [],
    profiles: [],
    metrics: [],
    nameNotes: [],
    priceRecords: [
      {
        modelName: '고정모델',
        source: 'published_price',
        inputPerMillion: Decimal.ZERO,
        outputPerMillion: Decimal.ONE,
        sourceRef: 'fixed',
        modelId: 'model-fixed',
        optionId: 'option-fixed',
        priceRevisionId: 'price-fixed',
        recordPurpose: 'calculation',
      },
    ],
  }
  const publicRelease = vi.fn(async () => ({
    hash: 'b'.repeat(64),
    asOf: '2026-10-01',
    prices: [
      {
        id: 'price-fixed',
        scope: { kind: 'public' },
        modelId: 'model-fixed',
        optionId: 'option-fixed',
        rate: '0',
        currency: 'USD',
        unitQuantity: '1000000',
        dimension: 'input_token',
        conditions: {},
        contentHash: 'd'.repeat(64),
      },
    ],
  }))
  const deps = {
    modelPerformance: { getSnapshot: vi.fn(async () => snapshot) },
    modelCatalogs: { getCatalog: vi.fn(async () => catalog) },
    benchmarks: createBundledBenchmarkRepository(),
    gpuCatalog: async () => createBundledGpuPriceRepository().getCatalog(),
    publicRelease,
    hasher: new NodeSha256Hasher(),
  } as unknown as RegisteredPublicSelectionDependencies
  return {
    reader: new RegisteredPublicSelectionAdapter(deps),
    deps,
    snapshot,
    catalog,
    publicRelease,
  }
}

describe('공개 발행 참조의 서버 대사', () => {
  it('ECI의 원값·CI·단위와 endpoint 가격의 출처를 typed 행으로 분리합니다', async () => {
    const f = fixture()
    Object.assign(f.snapshot.models[0]!.scores[0]!, {
      value: Decimal.ZERO,
      low: Decimal.ZERO,
      high: Decimal.ONE,
    })
    const result = await f.reader.read(model, 'read')
    expect(result.publicEvidence).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          sourceKey: 'epoch',
          snapshotId: 'epoch-fixed',
          snapshotHash: 'a'.repeat(64),
          metric: 'eci',
          value: '0',
          low: '0',
          high: '1',
          unit: 'index',
        }),
        expect.objectContaining({
          sourceKey: 'model_catalog',
          sourceRecordKey: 'price-fixed',
          metric: 'input_token',
          value: '0',
          low: null,
          high: null,
          conditions: expect.objectContaining({ priceBasis: 'endpoint_catalog_price' }),
        }),
      ]),
    )
    expect(new Set(result.publicEvidence.map((row) => row.id)).size).toBe(
      result.publicEvidence.length,
    )
  })
  it('AA 무료가격 참조와 median의 0/null은 typed 행에서 보존하고 endpoint 단가와 합치지 않습니다', async () => {
    const f = fixture()
    f.snapshot.source.key = 'artificial-analysis'
    Object.assign(f.snapshot.models[0]!, {
      referenceValues: {
        pricing: {
          currency: 'USD',
          unit: 'USD/1M tokens',
          inputTokens: Decimal.ZERO,
          outputTokens: null,
          cacheReadTokens: null,
          cacheWriteTokens: Decimal.ONE,
        },
        performance: {
          statistic: 'median',
          outputTokensPerSecond: Decimal.ZERO,
          timeToFirstTokenSeconds: null,
          timeToFirstAnswerTokenSeconds: Decimal.ONE,
          endToEndSeconds: null,
        },
      },
    })
    const result = await f.reader.read(
      { ...model, performance: { ...model.performance, sourceKey: 'artificial-analysis' } },
      'read',
    )
    expect(result.publicEvidence).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          sourceKey: 'artificial-analysis',
          metric: 'reference_price_input',
          value: '0',
          unit: 'USD/1M tokens',
          conditions: expect.objectContaining({ priceBasis: 'public_model_reference' }),
        }),
        expect.objectContaining({ metric: 'reference_price_output', value: null }),
        expect.objectContaining({
          metric: 'output_tokens_per_second_median',
          value: '0',
          conditions: expect.objectContaining({ statistic: 'median' }),
        }),
        expect.objectContaining({ metric: 'ttft_seconds_median', value: null }),
      ]),
    )
    expect(
      result.publicEvidence.some((row) => row.metric.includes('p99') && row.value !== null),
    ).toBe(false)
  })
  it('모델 identity·endpoint·price revision을 같이 확인하며 공개 지수를 업무 품질로 바꾸지 않습니다', async () => {
    const f = fixture(),
      result = await f.reader.read(model, 'read')
    expect(result.selection).toEqual(model)
    expect(result.referenceManifest).toHaveLength(3)
    expect(result.referenceManifestHash).toMatch(/^[a-f0-9]{64}$/)
    expect(result.missingFields).toEqual(expect.arrayContaining(['customer_quality', 'tail_slo']))
    expect(result.conditions).toContainEqual({
      field: 'price.input_token',
      value: '0',
      unit: 'USD/1000000 tokens',
    })
    expect(result.conditions).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'qualityRatio' })]),
    )
  })
  it('조직 성능 자료·다른source key·조작hash는 공개 선택으로 위장하지 않습니다', async () => {
    const f = fixture()
    f.snapshot.source.scope = { kind: 'organization' } as never
    await expect(f.reader.read(model, 'read')).rejects.toMatchObject({ code: 'NOT_FOUND' })
    f.snapshot.source.scope = { kind: 'public' }
    await expect(
      f.reader.read(
        { ...model, performance: { ...model.performance, sourceKey: 'artificial-analysis' } },
        'read',
      ),
    ).rejects.toMatchObject({ code: 'REVISION_CONFLICT' })
    await expect(
      f.reader.read(
        { ...model, performance: { ...model.performance, snapshotHash: 'e'.repeat(64) } },
        'read',
      ),
    ).rejects.toMatchObject({ code: 'REVISION_CONFLICT' })
  })
  it('다른모델·endpoint·price와 철회한 공개 릴리스는 거부합니다', async () => {
    const f = fixture()
    await expect(
      f.reader.read(
        { ...model, catalog: { ...model.catalog, sourceOptionId: 'other-option' } },
        'process',
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    f.publicRelease.mockRejectedValue(new Error('공개 릴리스 철회'))
    await expect(f.reader.read(model, 'process')).rejects.toThrow('공개 릴리스 철회')
  })
  it('GPU의 전체 recipe refs를 대사하고 price=null을 offer/확보 미확인으로 보존합니다', async () => {
    const f = fixture(),
      snapshot = await f.deps.benchmarks.getSnapshot(),
      curve = snapshot.curves[0]!
    const scenario = snapshot.scenarios.find(
      (row) =>
        row.benchmarkType === curve.key.benchmarkType &&
        row.isl === curve.key.isl &&
        row.osl === curve.key.osl,
    )!
    const selection = {
      kind: 'gpu_recipe' as const,
      benchmark: {
        snapshotId: snapshot.snapshotId,
        contentHash: snapshot.contentHash,
        modelKey: curve.key.model,
        scenarioId: scenario.id,
        precision: curve.key.precision,
        hardwareId: curve.key.hardwareId,
        curveId: curve.id,
      },
      price: null,
    }
    const result = await f.reader.read(selection, 'read')
    expect(result.selection).toEqual(selection)
    expect(result.missingFields).toEqual(
      expect.arrayContaining(['gpu_price', 'purchasable_offer', 'allocated_capacity', 'tail_slo']),
    )
    expect(result.conditions).toContainEqual({
      field: 'benchmark.framework',
      value: curve.key.framework,
      unit: null,
    })
    await expect(
      f.reader.read(
        { ...selection, benchmark: { ...selection.benchmark, precision: 'other-precision' } },
        'read',
      ),
    ).rejects.toMatchObject({ code: 'REVISION_CONFLICT' })
  })
})
