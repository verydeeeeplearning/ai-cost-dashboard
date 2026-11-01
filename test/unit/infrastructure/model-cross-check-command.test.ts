import { describe, expect, it, vi, afterEach } from 'vitest'
import legacyJson from '@/infrastructure/reference-data/model-benchmarks/2026-10-15-epoch.json'
import { modelPerformanceSnapshotSchema } from '@/infrastructure/reference-data/model-performance-snapshot-schema'
import { pairEpochScores } from '@/infrastructure/ingestion/artificial-analysis/cross-check'
import mappingJson from '@/infrastructure/reference-data/model-benchmarks/model-mapping.json'
import { modelMappingSchema } from '@/infrastructure/reference-data/model-performance-snapshot-schema'
import { main } from '../../../scripts/model-cross-check'

const mocks = vi.hoisted(() => ({
  getModels: vi.fn(),
  readFile: vi.fn(),
  writeJsonFile: vi.fn(),
  mkdir: vi.fn(),
}))
vi.mock('@/infrastructure/ingestion/artificial-analysis/connector', () => ({
  ArtificialAnalysisConnector: class {
    getModels = mocks.getModels
  },
}))
vi.mock('node:fs/promises', () => ({
  readFile: mocks.readFile,
  mkdir: mocks.mkdir,
  readdir: vi.fn(async () => ['2026-10-15-epoch.json']),
}))
vi.mock('../../../scripts/lib/json-file', () => ({ writeJsonFile: mocks.writeJsonFile }))

function fixture(version: 1 | 2 | 3) {
  const legacy = structuredClone(legacyJson)
  legacy.models = [
    {
      ...legacy.models[0]!,
      subject: { kind: 'catalog', catalogModelId: 'claude-sonnet-4-6' },
      sourceModel: 'Fixture',
      scores: [{ metric: 'eci', value: '0' }],
    },
  ]
  if (version === 1) return legacy
  const hash = 'a'.repeat(64),
    uuid = '00000000-0000-4000-8000-000000000001'
  const v2 = {
    ...legacy,
    schemaVersion: 2,
    snapshotId: 'mperf-epoch-' + hash,
    contentHash: hash,
    source: {
      ...legacy.source,
      key: 'epoch',
      sourceId: uuid,
      scope: { kind: 'public' },
      parserVersion: 'fixture/1',
      rawHash: hash,
      request: { ...legacy.source.request, sha256: hash },
    },
    models: legacy.models.map((model) => ({
      ...model,
      modelRevisionId: uuid,
      modelAliasId: uuid,
      providerModelId: 'fixture',
      channel: 'epoch',
      region: null,
      scores: model.scores.map((score) => ({ ...score, conditions: {} })),
    })),
    sourceExclusions: [],
  }
  if (version === 2) return v2
  return {
    ...v2,
    schemaVersion: 3,
    source: { ...v2.source, kind: 'synthetic_fixture', referenceRights: 'unconfirmed' },
    metrics: [
      {
        id: 'eci',
        name: 'ECI',
        kind: 'index',
        unit: 'index',
        family: 'model_quality',
        basis: 'source_score',
      },
    ],
    models: legacy.models.map(({ scores, ...model }) => ({
      ...model,
      measurements: scores.map((score) => ({
        ...score,
        low: null,
        high: null,
        confidence: null,
        derivation: 'unknown',
        evaluatedAt: null,
        conditions: {
          successThreshold: null,
          suiteVersion: null,
          scaffolds: [],
          inferenceConditions: {},
        },
      })),
    })),
  }
}

afterEach(() => vi.restoreAllMocks())

describe('내부 교차 확인 명령', () => {
  it.each([1, 2, 3] as const)(
    '형식 %s의 ECI를 읽고 버전과 비교 개수를 출력한다',
    async (version) => {
      const snapshot = modelPerformanceSnapshotSchema.parse(fixture(version))
      mocks.readFile.mockResolvedValue(JSON.stringify(snapshot))
      mocks.getModels.mockResolvedValue({
        models: [{ slug: 'claude-sonnet-4-6', name: 'Fixture', intelligenceIndex: 0 }],
        intelligenceIndexVersion: '5',
        raw: { pages: [{ tier: 'free' }] },
      })
      mocks.writeJsonFile.mockClear()
      const log = vi.spyOn(console, 'log').mockImplementation(() => {})
      await main()
      expect(log).toHaveBeenCalledWith('Artificial Analysis Intelligence Index v5')
      expect(log).toHaveBeenCalledWith('두 지수가 모두 있는 모델 1개, 순서가 반대인 쌍 0개')
      expect(
        log.mock.calls.some(([line]) =>
          String(line).includes('비교 스냅숏: ' + snapshot.snapshotId),
        ),
      ).toBe(true)
      expect(mocks.writeJsonFile).toHaveBeenCalledWith(
        expect.stringMatching(/^\.data\/artificial-analysis\/.*-models.json$/),
        { pages: [{ tier: 'free' }] },
      )
    },
  )

  it('형식 3의 null ECI와 출처 전용 모델은 비교에서 제외한다', () => {
    const snapshot = modelPerformanceSnapshotSchema.parse(fixture(3))
    if (snapshot.schemaVersion !== 3) throw new Error('형식 3 fixture가 필요하다.')
    const model = snapshot.models[0]!
    const changed = {
      ...snapshot,
      models: [
        { ...model, measurements: model.measurements.map((row) => ({ ...row, value: null })) },
        {
          ...model,
          sourceModel: 'Unmapped',
          subject: { kind: 'source_model' as const, sourceModelKey: 'unmapped' },
        },
      ],
    }
    const paired = pairEpochScores(changed, modelMappingSchema.parse(mappingJson), [
      { slug: 'claude-sonnet-4-6', name: 'Fixture', intelligenceIndex: 0 },
    ])
    expect(paired[0]).toMatchObject({ left: undefined, right: 0 })
    expect(paired[1]).toMatchObject({ slug: undefined, right: undefined, left: 0 })
  })

  it('형식 3의 ECI가 시간 지표이면 요청·파일 저장 전에 거부한다', async () => {
    const snapshot = fixture(3)
    snapshot.metrics = [
      {
        id: 'eci',
        name: 'ECI',
        kind: 'duration',
        unit: 'min',
        family: 'external_time_horizon',
        basis: 'human_task_length',
      },
    ] as typeof snapshot.metrics
    snapshot.models = [] as typeof snapshot.models
    mocks.readFile.mockResolvedValue(JSON.stringify(snapshot))
    mocks.getModels.mockClear()
    mocks.writeJsonFile.mockClear()
    await expect(main()).rejects.toThrow('원천 ECI')
    expect(mocks.getModels).not.toHaveBeenCalled()
    expect(mocks.writeJsonFile).not.toHaveBeenCalled()
  })
})
