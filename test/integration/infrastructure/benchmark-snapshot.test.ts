import { describe, expect, it } from 'vitest'
import { contentHash } from '@/application/platform/catalog/content-hash'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import type {
  InferenceXBenchmarkRow,
  InferenceXGpuSpecs,
  InferenceXOptions,
  InferenceXResponse,
} from '@/infrastructure/ingestion/inferencex/connector'
import {
  buildBenchmarkSnapshot,
  type BuildSnapshotInput,
} from '@/infrastructure/ingestion/inferencex/build-snapshot'
import benchmarks from '../../support/inferencex/benchmarks-minimax-m3.json'
import gpuSpecs from '../../support/inferencex/gpu-specs.json'
import options from '../../support/inferencex/options.json'

const BASE_URL = 'https://inferencex.semianalysis.com/api/v1'
const hasher = new Sha256Hasher()

const response = <T>(data: T, path: string, bytes: number): InferenceXResponse<T> => ({
  data,
  request: {
    url: `${BASE_URL}${path}`,
    status: 200,
    bytes,
    retrievedAt: '2026-09-29T05:00:00.000Z',
    apiVersion: 'v1',
  },
})

const input = (rows: readonly InferenceXBenchmarkRow[] = benchmarks): BuildSnapshotInput => ({
  retrievedAt: '2026-09-29',
  options: response(options as InferenceXOptions, '/views/options', 5158),
  gpuSpecs: response(gpuSpecs as InferenceXGpuSpecs, '/views/gpu-specs', 2148),
  models: [
    {
      key: 'minimaxm3',
      displayName: 'MiniMax-M3',
      response: response(rows, '/benchmarks?model=MiniMax-M3', 55840),
    },
  ],
})

/** 측정 행의 병렬 구성이다. fixture의 행은 모두 분리 구성이 아니므로, 입력 처리와 출력 처리의 병렬 구성이 같다. */
const parallelOf = (row: {
  readonly prefill_tp: number
  readonly prefill_ep: number
  readonly prefill_dp_attention: boolean
}) => `TP${row.prefill_tp} EP${row.prefill_ep}${row.prefill_dp_attention ? ' DP' : ''}`

describe('buildBenchmarkSnapshot', () => {
  it('출처, 하드웨어, 시나리오, 모델을 기록하고, 스냅숏 ID를 조회일로 정한다', async () => {
    // Act
    const snapshot = await buildBenchmarkSnapshot(input(), hasher)

    // Assert
    expect(snapshot.schemaVersion).toBe(1)
    expect(snapshot.snapshotId).toBe('inferencex-2026-09-29')
    expect(snapshot.source).toEqual({
      name: 'SemiAnalysis InferenceX™',
      apiBaseUrl: BASE_URL,
      apiVersion: 'v1',
      retrievedAt: '2026-09-29',
      requests: [
        { url: `${BASE_URL}/views/options`, bytes: 5158, retrievedAt: '2026-09-29T05:00:00.000Z' },
        {
          url: `${BASE_URL}/views/gpu-specs`,
          bytes: 2148,
          retrievedAt: '2026-09-29T05:00:00.000Z',
        },
        {
          url: `${BASE_URL}/benchmarks?model=MiniMax-M3`,
          bytes: 55840,
          retrievedAt: '2026-09-29T05:00:00.000Z',
          rows: benchmarks.length,
        },
      ],
    })
    expect(snapshot.models).toEqual([{ key: 'minimaxm3', displayName: 'MiniMax-M3' }])
    expect(snapshot.hardware.map(({ id }) => id)).toEqual([
      'h100',
      'h200',
      'b200',
      'b300',
      'gb200',
      'gb300',
      'mi300x',
      'mi325x',
      'mi355x',
    ])
    expect(snapshot.hardware.find(({ id }) => id === 'gb200')).toEqual({
      id: 'gb200',
      vendor: 'nvidia',
      name: 'GB200 NVL72',
      memoryGb: '186',
      rentalUnits: ['4', '72'],
      referenceCostPerHour: { owning: '1.86', rental: '4' },
    })
    expect(snapshot.hardware.find(({ id }) => id === 'mi355x')?.rentalUnits).toEqual(['1', '8'])
    expect(snapshot.scenarios).toEqual([
      { id: '1k/1k', benchmarkType: 'fixed', isl: 1024, osl: 1024, active: false },
      { id: '1k/8k', benchmarkType: 'fixed', isl: 1024, osl: 8192, active: false },
      { id: '8k/1k', benchmarkType: 'fixed', isl: 8192, osl: 1024, active: true },
      { id: 'agentic-traces', benchmarkType: 'agentx', isl: null, osl: null, active: true },
    ])
  })

  it('고정 길이 측정 행만 곡선 조건별로 묶고, 비지배점을 소수 6자리로 기록하며, 제외 사유를 집계한다', async () => {
    // Act
    const snapshot = await buildBenchmarkSnapshot(input(), hasher)

    // Assert
    expect(
      snapshot.curves.map(({ hardwareId, framework, precision }) => [
        hardwareId,
        framework,
        precision,
      ]),
    ).toEqual([
      ['b200', 'vllm', 'fp8'],
      ['mi355x', 'vllm', 'fp8'],
    ])
    const [b200] = snapshot.curves
    expect(b200).toMatchObject({
      model: 'minimaxm3',
      specDecoding: 'none',
      disaggregated: false,
      benchmarkType: 'fixed',
      isl: 8192,
      osl: 1024,
      date: '2026-07-27',
      image: 'vllm/vllm-openai:nightly-4080263bb2c5d10deac17aaeb88e0823bc35bca9',
      dominatedCount: 20,
      reducedCount: 0,
    })
    expect(b200?.runUrl).toMatch(
      /^https:\/\/github\.com\/SemiAnalysisAI\/InferenceX\/actions\/runs\//,
    )
    expect(b200?.points).toHaveLength(10)
    expect(b200?.points[0]).toEqual(['15.453045', '8473.654165', 256])
    expect(b200?.points.at(-1)).toEqual(['221.542544', '236.53541', 1])
    expect(b200?.id).toBe(
      JSON.stringify([
        'minimaxm3',
        'b200',
        'vllm',
        'fp8',
        'none',
        false,
        'fixed',
        8192,
        1024,
        '2026-07-27',
      ]),
    )
    expect(snapshot.excluded).toEqual([
      { model: 'minimaxm3', reason: 'AGENTIC_SCENARIO', count: 2 },
      { model: 'minimaxm3', reason: 'MISSING_MEAN_INTERACTIVITY', count: 1 },
      { model: 'minimaxm3', reason: 'UNKNOWN_HARDWARE', count: 1 },
    ])
  })

  it('병렬 구성(TP, EP, DP)만 다른 측정 행은 곡선 1개로 묶고, 병렬 구성과 관계없이 비지배점을 선택한다(SC6)', async () => {
    // Arrange: fixture의 B200 고정 길이 행은 병렬 구성 6개로 측정했다.
    const b200 = benchmarks.filter(
      (row) => row.hardware === 'b200' && row.benchmark_type === 'single_turn',
    )
    expect(new Set(b200.map(parallelOf)).size).toBe(6)

    // Act
    const snapshot = await buildBenchmarkSnapshot(input(), hasher)

    // Assert: B200 곡선은 1개이고, 비지배점 10개는 병렬 구성 3개의 측정점이다.
    const curves = snapshot.curves.filter(({ hardwareId }) => hardwareId === 'b200')
    expect(curves).toHaveLength(1)
    const configs = curves[0]?.points.map(([interactivity, , concurrency]) => {
      const row = b200.find(
        (candidate) =>
          candidate.conc === concurrency &&
          Math.abs((candidate.metrics.mean_intvty ?? 0) - Number(interactivity)) < 1e-6,
      )
      return row === undefined ? undefined : parallelOf(row)
    })
    expect(new Set(configs)).toEqual(new Set(['TP4 EP1', 'TP4 EP4', 'TP8 EP1']))
  })

  it('다른 모델 키의 행은 사유와 함께 제외한다', async () => {
    // Arrange
    const other = { ...benchmarks[0], id: '999003', model: 'minimaxm2.5' } as InferenceXBenchmarkRow

    // Act
    const snapshot = await buildBenchmarkSnapshot(input([...benchmarks, other]), hasher)

    // Assert
    expect(snapshot.excluded).toContainEqual({
      model: 'minimaxm3',
      reason: 'OTHER_MODEL_KEY',
      count: 1,
    })
  })

  it('내용 해시는 해시 필드를 제외한 문서의 SHA-256이며, 같은 입력이면, 같고, 측정값이 바뀌면, 달라진다', async () => {
    // Arrange
    const changed = benchmarks.map((row) =>
      row.id === benchmarks[0]?.id
        ? { ...row, metrics: { ...row.metrics, tput_per_gpu: row.metrics.tput_per_gpu + 1000 } }
        : row,
    )

    // Act
    const first = await buildBenchmarkSnapshot(input(), hasher)
    const second = await buildBenchmarkSnapshot(input(), hasher)
    const third = await buildBenchmarkSnapshot(input(changed), hasher)

    // Assert
    const { contentHash: hash, ...rest } = first
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    expect(hash).toBe(await contentHash(rest, hasher))
    expect(second.contentHash).toBe(hash)
    expect(third.contentHash).not.toBe(hash)
  })
})
