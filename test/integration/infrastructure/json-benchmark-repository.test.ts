import { describe, expect, it, vi } from 'vitest'
import { ApplicationError } from '@/application/errors'
import { findCurves, summarizeSnapshot } from '@/application/reference-data/benchmark-snapshot'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import type {
  InferenceXBenchmarkRow,
  InferenceXGpuSpecs,
  InferenceXOptions,
} from '@/infrastructure/ingestion/inferencex/connector'
import {
  buildBenchmarkSnapshot,
  type BenchmarkSnapshotDocument,
} from '@/infrastructure/ingestion/inferencex/build-snapshot'
import { JsonBenchmarkRepository } from '@/infrastructure/reference-data/json-benchmark-repository'
import benchmarks from '../../support/inferencex/benchmarks-minimax-m3.json'
import gpuSpecs from '../../support/inferencex/gpu-specs.json'
import options from '../../support/inferencex/options.json'

const request = (path: string) => ({
  url: `https://inferencex.semianalysis.com/api/v1${path}`,
  status: 200,
  bytes: 1,
  retrievedAt: '2026-09-29T05:00:00.000Z',
  apiVersion: 'v1',
})

async function fixtureDocument(): Promise<BenchmarkSnapshotDocument> {
  return buildBenchmarkSnapshot(
    {
      retrievedAt: '2026-09-29',
      options: { data: options as InferenceXOptions, request: request('/views/options') },
      gpuSpecs: { data: gpuSpecs as InferenceXGpuSpecs, request: request('/views/gpu-specs') },
      models: [
        {
          key: 'minimaxm3',
          displayName: 'MiniMax-M3',
          response: {
            data: benchmarks as readonly InferenceXBenchmarkRow[],
            request: request('/benchmarks?model=MiniMax-M3'),
          },
        },
      ],
    },
    new Sha256Hasher(),
  )
}

const repositoryOf = (document: unknown) =>
  new JsonBenchmarkRepository(
    { 'inferencex-2026-09-29': async () => document },
    'inferencex-2026-09-29',
  )

const rejectionOf = (promise: Promise<unknown>) => promise.catch((error: unknown) => error)

describe('JsonBenchmarkRepository', () => {
  it('최신 스냅숏을 읽어 측정점을 10진수로 바꾸고, 하드웨어와 시나리오를 반환한다', async () => {
    // Arrange
    const repository = repositoryOf(await fixtureDocument())

    // Act
    const snapshot = await repository.getSnapshot()

    // Assert
    expect(snapshot.snapshotId).toBe('inferencex-2026-09-29')
    expect(snapshot.contentHash).toMatch(/^[0-9a-f]{64}$/)
    expect(snapshot.source.name).toBe('SemiAnalysis InferenceX™')
    const [b200] = snapshot.curves
    expect(b200?.key).toMatchObject({ model: 'minimaxm3', hardwareId: 'b200', date: '2026-07-27' })
    expect(b200?.points[0]?.interactivity.toString()).toBe('15.453045')
    expect(b200?.points[0]?.throughput.toString()).toBe('8473.654165')
    expect(b200?.points[0]?.concurrency).toBe(256)
    expect(b200?.runUrl).toMatch(/^https:\/\/github\.com\//)
    const gb200 = snapshot.hardware.find(({ id }) => id === 'gb200')
    expect(gb200?.memoryGb.toString()).toBe('186')
    expect(gb200?.rentalUnits.map(String)).toEqual(['4', '72'])
    expect(gb200?.referenceCostPerHour?.rental.toString()).toBe('4')
    expect(snapshot.scenarios.find(({ id }) => id === '8k/1k')?.active).toBe(true)
  })

  it('모델, 시나리오, 정밀도, 하드웨어로 곡선을 조회한다', async () => {
    // Arrange
    const snapshot = await repositoryOf(await fixtureDocument()).getSnapshot()

    // Act
    const all = findCurves(snapshot, { model: 'minimaxm3', scenarioId: '8k/1k', precision: 'fp8' })
    const b200 = findCurves(snapshot, {
      model: 'minimaxm3',
      scenarioId: '8k/1k',
      precision: 'fp8',
      hardwareId: 'b200',
    })
    const short = findCurves(snapshot, { model: 'minimaxm3', scenarioId: '1k/1k' })

    // Assert
    expect(all.map(({ key }) => key.hardwareId)).toEqual(['b200', 'mi355x'])
    expect(b200).toHaveLength(1)
    expect(short).toEqual([])
  })

  it('한 번 읽은 스냅숏은 다시 불러오지 않는다', async () => {
    // Arrange
    const document = await fixtureDocument()
    const load = vi.fn(async () => document)
    const repository = new JsonBenchmarkRepository(
      { 'inferencex-2026-09-29': load },
      'inferencex-2026-09-29',
    )

    // Act
    const [first, second] = await Promise.all([
      repository.getSnapshot(),
      repository.getSnapshot('inferencex-2026-09-29'),
    ])

    // Assert
    expect(first).toBe(second)
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('없는 스냅숏 ID는 BENCHMARK_SNAPSHOT_NOT_FOUND 오류로 거부한다', async () => {
    // Act
    const error = await rejectionOf(repositoryOf(await fixtureDocument()).getSnapshot('unknown'))

    // Assert
    expect((error as ApplicationError).code).toBe('BENCHMARK_SNAPSHOT_NOT_FOUND')
  })

  it('없는 스냅숏 ID의 조회 실패는 보관하지 않는다', async () => {
    // Arrange: 서버 요청의 스냅숏 ID는 형식만 검사하므로, 없는 ID의 실패를 보관하면, 요청마다 캐시가 늘어난다.
    // 불러오기 목록에 나중에 추가한 ID를 다시 조회해, 첫 조회의 실패를 보관하지 않았음을 확인한다.
    const document = await fixtureDocument()
    const loaders: Record<string, () => Promise<unknown>> = {}
    const repository = new JsonBenchmarkRepository(loaders, 'inferencex-2026-09-29')
    const error = await rejectionOf(repository.getSnapshot())
    loaders['inferencex-2026-09-29'] = async () => document

    // Act
    const snapshot = await repository.getSnapshot()

    // Assert
    expect((error as ApplicationError).code).toBe('BENCHMARK_SNAPSHOT_NOT_FOUND')
    expect(snapshot.snapshotId).toBe('inferencex-2026-09-29')
  })

  it.each<[string, (document: BenchmarkSnapshotDocument) => unknown]>([
    [
      '출처가 없다',
      (document) =>
        Object.fromEntries(Object.entries(document).filter(([key]) => key !== 'source')),
    ],
    ['내용 해시 형식이 아니다', (document) => ({ ...document, contentHash: 'abc' })],
    [
      '응답 속도가 높을수록 처리량이 높다',
      (document) => ({
        ...document,
        curves: document.curves.map((curve, index) =>
          index === 0
            ? {
                ...curve,
                points: [
                  ['10', '100', 1],
                  ['20', '200', 2],
                ],
              }
            : curve,
        ),
      }),
    ],
    [
      '곡선 ID가 곡선 조건과 다르다',
      (document) => ({
        ...document,
        curves: document.curves.map((curve, index) =>
          index === 0 ? { ...curve, id: 'other' } : curve,
        ),
      }),
    ],
    [
      '곡선의 하드웨어가 하드웨어 목록에 없다',
      (document) => ({
        ...document,
        hardware: document.hardware.filter(({ id }) => id !== 'b200'),
      }),
    ],
  ])('%s면 REFERENCE_DATA_INVALID 오류로 거부한다', async (_, mutate) => {
    // Arrange
    const repository = repositoryOf(mutate(await fixtureDocument()))

    // Act
    const error = await rejectionOf(repository.getSnapshot())

    // Assert
    expect(error).toBeInstanceOf(ApplicationError)
    expect((error as ApplicationError).code).toBe('REFERENCE_DATA_INVALID')
  })

  it('파일을 불러오지 못하면, REFERENCE_DATA_UNAVAILABLE 오류로 거부하고, 다음 요청에서 다시 불러온다', async () => {
    // Arrange
    const document = await fixtureDocument()
    const load = vi
      .fn<() => Promise<unknown>>()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(document)
    const repository = new JsonBenchmarkRepository(
      { 'inferencex-2026-09-29': load },
      'inferencex-2026-09-29',
    )

    // Act
    const error = await rejectionOf(repository.getSnapshot())
    const snapshot = await repository.getSnapshot()

    // Assert
    expect((error as ApplicationError).code).toBe('REFERENCE_DATA_UNAVAILABLE')
    expect(snapshot.snapshotId).toBe('inferencex-2026-09-29')
  })
})

describe('JsonBenchmarkRepository 스냅숏 요약', () => {
  const SNAPSHOT_ID = 'inferencex-2026-09-29'
  const summaryDocument = async () => ({
    schemaVersion: 1,
    ...summarizeSnapshot(await repositoryOf(await fixtureDocument()).getSnapshot()),
  })

  it('요약 파일이 있으면, 스냅숏을 불러오지 않고 요약을 반환한다', async () => {
    // Arrange
    const document = await summaryDocument()
    const loadSnapshot = vi.fn<() => Promise<unknown>>()
    const repository = new JsonBenchmarkRepository({ [SNAPSHOT_ID]: loadSnapshot }, SNAPSHOT_ID, {
      [SNAPSHOT_ID]: async () => document,
    })

    // Act
    const summary = await repository.getSummary()

    // Assert
    const { schemaVersion, ...expected } = document
    expect(schemaVersion).toBe(1)
    expect(summary).toEqual(expected)
    expect(loadSnapshot).not.toHaveBeenCalled()
    expect(Object.isFrozen(summary.models)).toBe(true)
  })

  it('요약 파일이 없으면, 스냅숏을 읽어 요약을 만든다', async () => {
    // Arrange
    const repository = repositoryOf(await fixtureDocument())

    // Act
    const summary = await repository.getSummary()

    // Assert
    expect(summary).toEqual(summarizeSnapshot(await repository.getSnapshot()))
    expect(summary.models[0]?.hardwareIds.length).toBeGreaterThan(0)
  })

  it('요약의 스냅숏 ID가 다르거나 필수 필드가 없으면, REFERENCE_DATA_INVALID 오류로 거부한다', async () => {
    // Arrange
    const document = await summaryDocument()
    const { models, ...withoutModels } = document
    const cases: unknown[] = [{ ...document, snapshotId: 'inferencex-2026-01-01' }, withoutModels]

    for (const content of cases) {
      const repository = new JsonBenchmarkRepository(
        { [SNAPSHOT_ID]: async () => fixtureDocument() },
        SNAPSHOT_ID,
        { [SNAPSHOT_ID]: async () => content },
      )

      // Act
      const error = await rejectionOf(repository.getSummary())

      // Assert
      expect(models.length).toBeGreaterThan(0)
      expect((error as ApplicationError).code).toBe('REFERENCE_DATA_INVALID')
    }
  })

  it('없는 스냅숏 ID의 요약은 BENCHMARK_SNAPSHOT_NOT_FOUND 오류로 거부한다', async () => {
    // Arrange
    const repository = repositoryOf(await fixtureDocument())

    // Act
    const error = await rejectionOf(repository.getSummary('inferencex-2026-01-01'))

    // Assert
    expect((error as ApplicationError).code).toBe('BENCHMARK_SNAPSHOT_NOT_FOUND')
  })

  it('없는 스냅숏 ID의 요약 조회 실패는 보관하지 않는다', async () => {
    // Arrange
    const document = await fixtureDocument()
    const loaders: Record<string, () => Promise<unknown>> = {}
    const repository = new JsonBenchmarkRepository(loaders, SNAPSHOT_ID)
    const error = await rejectionOf(repository.getSummary())
    loaders[SNAPSHOT_ID] = async () => document

    // Act
    const summary = await repository.getSummary()

    // Assert
    expect((error as ApplicationError).code).toBe('BENCHMARK_SNAPSHOT_NOT_FOUND')
    expect(summary.snapshotId).toBe(SNAPSHOT_ID)
  })
})
