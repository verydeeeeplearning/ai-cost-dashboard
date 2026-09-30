import { describe, expect, it } from 'vitest'
import { PlatformError } from '@/application/platform/platform-errors'
import type { PublishedBenchmarkReader } from '@/application/platform/ports/published-benchmarks'
import {
  ReadBenchmarkGroups,
  SelectBenchmarkCurve,
} from '@/application/platform/use-cases/benchmarks/benchmark-queries'
import type { ThroughputRevision } from '@/domain/platform/benchmarks/throughput-revision'

const CURVE_ID = '["minimaxm3","b200","vllm","fp8","none",false,"fixed",1024,1024,"2026-09-01"]'
const RELEASE = 'pub-20260930-abc'
const curve: ThroughputRevision = {
  id: '00000000-0000-4000-8000-000000000901',
  scope: { kind: 'public' },
  logicalKey: `benchmark:${CURVE_ID}`,
  contentHash: 'a'.repeat(64),
  payloadVersion: 1,
  curveId: CURVE_ID,
  model: 'minimaxm3',
  hardwareId: 'b200',
  framework: 'vllm',
  precision: 'fp8',
  specDecoding: 'none',
  disaggregated: false,
  benchmarkType: 'fixed',
  isl: 1024,
  osl: 1024,
  date: '2026-09-01',
  metrics: {
    interactivity: 'mean_intvty',
    throughput: 'tput_per_gpu',
    unit: 'tokens_per_second_per_gpu',
  },
  selectionRule: 'pareto-frontier/max-64',
  points: [
    { interactivity: '40', throughput: '1500', concurrency: 64 },
    { interactivity: '100', throughput: '600', concurrency: 8 },
  ],
  sourceRowCount: 3,
  dominatedCount: 1,
  reducedCount: 0,
  runUrl: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/1/attempts/1',
  evidenceIds: ['00000000-0000-4000-8000-000000000701'],
}

class FakeReader implements PublishedBenchmarkReader {
  filters: unknown[] = []
  async currentPublicReleaseId() {
    return RELEASE
  }
  async listReleaseCurves(
    releaseId: string,
    filter: Parameters<PublishedBenchmarkReader['listReleaseCurves']>[1],
  ) {
    this.filters.push({ releaseId, ...filter })
    return releaseId === RELEASE
      ? { items: [curve], nextCursor: null, publishedAt: '2026-09-30T00:00:00.000Z' }
      : null
  }
  async findReleaseCurve(releaseId: string, revisionId: string) {
    return releaseId === RELEASE && revisionId === curve.id ? curve : null
  }
  async findPublishedCurve(revisionId: string) {
    return revisionId === curve.id ? curve : null
  }
}

const codeOf = async (promise: Promise<unknown>) => {
  try {
    await promise
    return 'none'
  } catch (error) {
    return error instanceof PlatformError
      ? `${error.code}:${error.fieldErrors.map((issue) => issue.code).join(',')}`
      : String(error)
  }
}

describe('발행한 성능 곡선 조회(UC25, K1·K2)', () => {
  it('릴리스를 지정하지 않으면 공개 현재 버전의 곡선을 조건으로 걸러 반환한다', async () => {
    // Arrange
    const reader = new FakeReader()

    // Act
    const page = await new ReadBenchmarkGroups(reader).list({ model: 'minimaxm3', limit: 50 })

    // Assert
    expect(reader.filters).toEqual([{ releaseId: RELEASE, model: 'minimaxm3', limit: 50 }])
    expect(page).toMatchObject({ releaseId: RELEASE, nextCursor: null })
    expect(page.items[0]).toMatchObject({
      revisionId: curve.id,
      curveId: CURVE_ID,
      hardwareId: 'b200',
      isl: 1024,
      osl: 1024,
      measuredAt: '2026-09-01',
      points: curve.points,
      runUrl: curve.runUrl,
      evidenceIds: curve.evidenceIds,
      metrics: curve.metrics,
    })
  })

  it('공개 발행이 아닌 릴리스와 발행하지 않은 곡선은 NOT_FOUND다', async () => {
    // Arrange
    const queries = new ReadBenchmarkGroups(new FakeReader())

    // Act
    const results = await Promise.all([
      codeOf(queries.list({ releaseId: 'org-contract', limit: 50 })),
      codeOf(queries.get('00000000-0000-4000-8000-000000000999')),
    ])

    // Assert
    expect(results).toEqual(['NOT_FOUND:', 'NOT_FOUND:'])
    expect((await queries.get(curve.id)).revisionId).toBe(curve.id)
  })
})

describe('성능 곡선 선택(UC26, K3)', () => {
  const select = new SelectBenchmarkCurve(new FakeReader())
  const base = {
    releaseId: RELEASE,
    optionId: 'self-host-b200',
    workloadId: 'chat',
    revisionId: curve.id,
    utilization: '0.6',
  }

  it('목표 응답 속도가 없으면 최대 처리량 측정점, 있으면 측정점 사이 보간값을 가동률로 월 환산한다', async () => {
    // Act
    const maxThroughput = await select.execute(base)
    const targeted = await select.execute({ ...base, targetInteractivity: '70' })

    // Assert
    expect(maxThroughput).toMatchObject({
      optionId: 'self-host-b200',
      workloadId: 'chat',
      revisionId: curve.id,
      utilization: '0.6',
      basis: { curveId: CURVE_ID, operatingPoint: 'max_throughput', targetInteractivity: null },
      throughput: {
        tokensPerGpuPerMonth: '2365200000',
        source: 'measured',
        sourceRef: `benchmark-revision:${curve.id}`,
        measuredAt: '2026-09-01',
        curve: [
          { interactivity: '40', tokensPerGpuPerMonth: '2365200000' },
          { interactivity: '100', tokensPerGpuPerMonth: '946080000' },
        ],
      },
    })
    expect(targeted.throughput.tokensPerGpuPerMonth).toBe('1655640000')
    expect(targeted.basis).toMatchObject({ operatingPoint: 'target', targetInteractivity: '70' })
  })

  it('측정 범위 밖 목표, 잘못된 가동률, 릴리스에 없는 곡선은 거부한다', async () => {
    // Act
    const results = await Promise.all([
      codeOf(select.execute({ ...base, targetInteractivity: '150' })),
      codeOf(select.execute({ ...base, targetInteractivity: '30' })),
      codeOf(select.execute({ ...base, utilization: '0' })),
      codeOf(select.execute({ ...base, utilization: '1.5' })),
      codeOf(select.execute({ ...base, utilization: 'x' })),
      codeOf(select.execute({ ...base, releaseId: 'org-contract' })),
    ])

    // Assert
    expect(results).toEqual([
      'VALIDATION_FAILED:THROUGHPUT_OUT_OF_RANGE',
      'VALIDATION_FAILED:THROUGHPUT_OUT_OF_RANGE',
      'VALIDATION_FAILED:UTILIZATION_INVALID',
      'VALIDATION_FAILED:UTILIZATION_INVALID',
      'VALIDATION_FAILED:UTILIZATION_INVALID',
      'NOT_FOUND:',
    ])
  })
})
