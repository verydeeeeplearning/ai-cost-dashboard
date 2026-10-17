import { describe, expect, it } from 'vitest'
import { planObservedGpuCapacity } from '@/application/enterprise/mappers/observed-gpu-capacity'
import type { PublicEconomicReferenceMetadata } from '@/domain/enterprise/public-economic-reference'

const metadata: PublicEconomicReferenceMetadata = {
  kind: 'benchmark',
  revisionId: 'fixed-benchmark',
  itemId: 'curve',
  sourceRevisionId: null,
  sourceKind: 'public_benchmark',
  publisher: 'test',
  sourceLocation: 'https://example.test/run/1',
  timestamps: { retrievedAt: '2026-10-01', observedAt: '2026-09-30', publishedAt: null },
  effectivePeriod: null,
  sourcePeriod: null,
  normalizedHash: 'a'.repeat(64),
  rawBytesHash: null,
  parserVersion: 'benchmark-snapshot/1',
  unit: 'tokens_per_second_per_gpu',
  currency: null,
  syntheticDependency: false,
  coverage: 'partial',
  missingScope: ['고객 품질 미확인'],
  conditions: {
    model: 'model',
    hardwareId: 'gpu',
    framework: 'engine',
    precision: 'fp8',
    inputTokens: '8192',
    outputTokens: '1024',
    benchmarkType: 'fixed',
  },
}
const input = () => ({
  benchmark: {
    kind: 'benchmark' as const,
    fixed: {
      revisionId: metadata.revisionId,
      itemId: metadata.itemId,
      normalizedHash: metadata.normalizedHash,
    },
    points: [['50', '100', 8]],
  },
  metadata,
  workload: {
    model: 'model',
    hardwareId: 'gpu',
    framework: 'engine',
    precision: 'fp8',
    inputTokens: '8192',
    outputTokens: '1024',
  },
  operatingPoint: { userTokensPerSecond: '50', concurrency: 8 },
  requests: '200000',
  hours: '744',
  utilization: '0.5',
  headroomFactor: '1',
  gpusPerUnit: 8,
  peakWindow: { requests: '1800', seconds: '60' },
})

describe('공개 GPU 운영점의 월·피크 처리량 계획', () => {
  it('입력·출력 합산 처리량으로 월 16개와 피크 5536개 GPU를 각각 산정합니다', () => {
    const result = planObservedGpuCapacity(input())
    expect(result.monthly).toMatchObject({ requiredGpus: '14', provisionedGpus: '16' })
    expect(result.peak).toMatchObject({
      status: 'calculated',
      requiredGpus: '5530',
      provisionedGpus: '5536',
    })
    expect(result.provisionedGpus).toBe('5536')
    expect(result.throughputTokenBasis).toBe('input_plus_output')
    expect(result.selectionRecommended).toBe(false)
    expect(result.customerQualityConfirmed).toBe(false)
    expect(result.completeResponseTimeConfirmed).toBe(false)
  })
  it('피크 입력이 없으면 월평균으로 대체하지 않습니다', () => {
    const result = planObservedGpuCapacity({ ...input(), peakWindow: null })
    expect(result.monthly.status).toBe('calculated')
    expect(result.peak).toEqual({ status: 'unknown', reasonCode: 'PEAK_WINDOW_NOT_DECLARED' })
    expect(result.provisionedGpus).toBeNull()
  })
  it('토큰 처리량 의미를 확인한 parser만 사용합니다', () => {
    const value = input()
    expect(() =>
      planObservedGpuCapacity({
        ...value,
        metadata: { ...value.metadata, parserVersion: 'unknown/1' },
      }),
    ).toThrow()
  })
  it('측정한 입력·출력 길이가 다르거나 지문이 바뀌면 거부합니다', () => {
    const value = input()
    expect(() =>
      planObservedGpuCapacity({ ...value, workload: { ...value.workload, inputTokens: '8000' } }),
    ).toThrow()
    expect(() =>
      planObservedGpuCapacity({
        ...value,
        benchmark: {
          ...value.benchmark,
          fixed: { ...value.benchmark.fixed, normalizedHash: 'b'.repeat(64) },
        },
      }),
    ).toThrow()
  })
  it('다른 동시성이나 곡선 사이 보간으로 운영점을 만들지 않습니다', () => {
    const value = input()
    expect(() =>
      planObservedGpuCapacity({
        ...value,
        operatingPoint: { userTokensPerSecond: '50', concurrency: 7 },
      }),
    ).toThrow()
    expect(() =>
      planObservedGpuCapacity({
        ...value,
        operatingPoint: { userTokensPerSecond: '51', concurrency: 8 },
      }),
    ).toThrow()
  })
  it('피크 구간의 요청이 월 요청보다 많거나 시간이 월 가동 시간을 넘으면 거부합니다', () => {
    expect(() =>
      planObservedGpuCapacity({ ...input(), peakWindow: { requests: '200001', seconds: '60' } }),
    ).toThrow()
    expect(() =>
      planObservedGpuCapacity({ ...input(), peakWindow: { requests: '1', seconds: '3000000' } }),
    ).toThrow()
  })
  it('가동률과 여유율을 각각 한 번 적용하고 임대 묶음으로 올립니다', () => {
    const result = planObservedGpuCapacity({
      ...input(),
      utilization: '1',
      headroomFactor: '1.25',
      peakWindow: { requests: '100', seconds: '128' },
    })
    expect(result.peak).toMatchObject({ requiredGpus: '90', provisionedGpus: '96' })
    expect(result.provisionedGpus).toBe('96')
  })
  it('중복 운영점·0 처리량·잘못된 비율은 거부합니다', () => {
    const value = input()
    expect(() =>
      planObservedGpuCapacity({
        ...value,
        benchmark: {
          ...value.benchmark,
          points: [...value.benchmark.points, ...value.benchmark.points],
        },
      }),
    ).toThrow()
    expect(() =>
      planObservedGpuCapacity({
        ...value,
        benchmark: { ...value.benchmark, points: [['50', '0', 8]] },
      }),
    ).toThrow()
    expect(() => planObservedGpuCapacity({ ...value, utilization: '0' })).toThrow()
    expect(() => planObservedGpuCapacity({ ...value, utilization: '1.1' })).toThrow()
    expect(() => planObservedGpuCapacity({ ...value, headroomFactor: '0.9' })).toThrow()
  })
})
