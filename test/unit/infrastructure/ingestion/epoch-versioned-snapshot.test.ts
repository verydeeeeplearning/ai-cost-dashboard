import { describe, expect, it } from 'vitest'
import { buildVersionedModelPerformanceSnapshot } from '@/infrastructure/ingestion/epoch/build-snapshot'
import type { EpochBenchmarkData } from '@/infrastructure/ingestion/epoch/connector'
import { modelPerformanceSnapshotSchema } from '@/infrastructure/reference-data/model-performance-snapshot-schema'
import { JsonModelPerformanceRepository } from '@/infrastructure/reference-data/json-model-performance-repository'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { modelPerformanceContentOf } from '@/application/reference-data/model-performance-content'

const sourceId = '10000000-0000-4000-8000-000000000001'
const mapping = {
  sourceId,
  providerModelId: 'New Model',
  channel: 'epoch',
  region: null,
  modelId: 'new-model',
  modelRevisionId: '20000000-0000-4000-8000-000000000001',
  aliasId: '30000000-0000-4000-8000-000000000001',
}
const data: EpochBenchmarkData = {
  archive: new Uint8Array(),
  eci: [],
  benchmarks: [{ model: 'New Model', benchmark: 'GPQA diamond', performance: '0.8' }],
  request: {
    url: 'https://epoch.ai/data/benchmark_data.zip',
    status: 200,
    bytes: 100,
    sha256: 'a'.repeat(64),
    retrievedAt: '2026-10-01T01:00:00Z',
    rows: { eci: 0, benchmarks: 1 },
  },
}
const settings = {
  sourceId,
  scope: { kind: 'public' as const },
  parserVersion: 'epoch-model-performance/1',
  mappings: [mapping],
}

describe('고정 대응과 정규 내용으로 생성한 Epoch 성능 형식 2', () => {
  it('실행·후보·근거 ID가 바뀌어도 같은 내용으로 생성하고 원문 내용의 위조는 읽기에서 거부한다', async () => {
    const first = await buildVersionedModelPerformanceSnapshot(data, settings)
    const alternate = {
      ...settings,
      runId: 'another-run',
      candidateIds: ['other-candidate'],
      evidenceIds: ['other-evidence'],
    }
    const later = await buildVersionedModelPerformanceSnapshot(data, alternate)
    expect(canonicalJson(modelPerformanceContentOf(later))).toBe(
      canonicalJson(modelPerformanceContentOf(first)),
    )
    const valid = new JsonModelPerformanceRepository(
      { [first.snapshotId]: async () => first },
      first.snapshotId,
    )
    expect((await valid.getSnapshot()).models[0]!.releaseDate).toBeNull()
    const changed = {
      ...first,
      models: first.models.map((model) => ({
        ...model,
        scores: [{ metric: 'gpqa_diamond', value: '0.7', conditions: {} }],
      })),
    }
    await expect(
      new JsonModelPerformanceRepository(
        { [first.snapshotId]: async () => changed },
        first.snapshotId,
      ).getSnapshot(),
    ).rejects.toMatchObject({ code: 'REFERENCE_DATA_INVALID' })
  })
  it('ECI가 없는 모델도 개별 벤치마크를 기록하고 없는 지표·출시일을 생성하지 않는다', async () => {
    const snapshot = await buildVersionedModelPerformanceSnapshot(data, settings)
    expect(modelPerformanceSnapshotSchema.parse(snapshot)).toEqual(snapshot)
    expect(snapshot.models).toEqual([
      expect.objectContaining({
        subject: { kind: 'catalog', catalogModelId: 'new-model' },
        modelRevisionId: mapping.modelRevisionId,
        modelAliasId: mapping.aliasId,
        releaseDate: null,
        scores: [{ metric: 'gpqa_diamond', value: '0.8', conditions: {} }],
      }),
    ])
    expect(snapshot.snapshotId).toBe('mperf-epoch-' + snapshot.contentHash)
  })

  it('조회 날짜가 달라도 같은 원문·고정 대응은 같은 ID이고 원문·파서·모델 개정이 다르면 새 ID다', async () => {
    const first = await buildVersionedModelPerformanceSnapshot(data, settings)
    const later = await buildVersionedModelPerformanceSnapshot(
      { ...data, request: { ...data.request, retrievedAt: '2026-10-02T12:00:00Z' } },
      settings,
    )
    expect(later.snapshotId).toBe(first.snapshotId)
    expect(later.contentHash).toBe(first.contentHash)
    for (const [value, options] of [
      [{ ...data, request: { ...data.request, sha256: 'b'.repeat(64) } }, settings],
      [data, { ...settings, parserVersion: 'epoch-model-performance/2' }],
      [
        data,
        {
          ...settings,
          mappings: [{ ...mapping, modelRevisionId: '20000000-0000-4000-8000-000000000002' }],
        },
      ],
    ] as const)
      expect((await buildVersionedModelPerformanceSnapshot(value, options)).snapshotId).not.toBe(
        first.snapshotId,
      )
  })

  it('preview·조건 불일치·미대응 모델을 승인 모델에 합치지 않고 제외 사유를 남긴다', async () => {
    const snapshot = await buildVersionedModelPerformanceSnapshot(
      {
        ...data,
        benchmarks: [
          ...data.benchmarks,
          { model: 'New Model Preview', benchmark: 'GPQA diamond', performance: '0.9' },
        ],
      },
      { ...settings, mappings: [{ ...mapping, channel: 'other' }] },
    )
    expect(snapshot.models).toEqual([])
    expect(snapshot.sourceExclusions.map(({ providerModelId }) => providerModelId)).toEqual([
      'New Model',
      'New Model Preview',
    ])
  })

  it('범위 밖 대응·모호한 개정·잘못된 점수·신뢰 구간은 스냅숏으로 발행할 자료가 될 수 없다', async () => {
    await expect(
      buildVersionedModelPerformanceSnapshot(data, {
        ...settings,
        mappings: [{ ...mapping, sourceId: '10000000-0000-4000-8000-000000000002' }],
      }),
    ).rejects.toThrow()
    await expect(
      buildVersionedModelPerformanceSnapshot(data, {
        ...settings,
        mappings: [
          mapping,
          { ...mapping, modelRevisionId: '20000000-0000-4000-8000-000000000002' },
        ],
      }),
    ).rejects.toThrow()
    await expect(
      buildVersionedModelPerformanceSnapshot(
        { ...data, benchmarks: [{ ...data.benchmarks[0]!, performance: '1.1' }] },
        settings,
      ),
    ).rejects.toThrow()
    await expect(
      buildVersionedModelPerformanceSnapshot(
        {
          ...data,
          eci: [
            {
              model: 'New Model',
              displayName: 'New Model',
              organization: 'Lab',
              accessibility: '',
              releaseDate: '2026-09-30',
              eci: '50',
              eciLow: '60',
              eciHigh: '80',
            },
          ],
        },
        settings,
      ),
    ).rejects.toThrow()
  })
})
