import { describe, expect, it } from 'vitest'
import {
  BENCHMARK_SELECTION_RULE,
  normalizeBenchmarkRows,
  type ThroughputCandidatePayload,
} from '@/application/platform/catalog/normalize-benchmark-rows'
import type { SourceBenchmarkRow } from '@/application/platform/ports/source-connector'
import type { BenchmarkRow } from '@/domain/platform/benchmarks/benchmark-group'
import { Decimal } from '@/domain/value-objects/decimal'

const RUN = 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/1/attempts/1'

function row(overrides: Partial<BenchmarkRow> & { interactivity?: string; tput?: string }) {
  const { interactivity = '50', tput = '1000', ...rest } = overrides
  return {
    model: 'minimaxm3',
    hardware: 'b200',
    framework: 'vllm',
    precision: 'fp8',
    specDecoding: 'none',
    disaggregated: false,
    benchmarkType: 'fixed' as const,
    isl: 1024,
    osl: 1024,
    date: '2026-09-01',
    concurrency: 8,
    tputPerGpu: Decimal.parse(tput),
    meanInteractivity: Decimal.parse(interactivity),
    runUrl: RUN,
    ...rest,
  }
}

const source = (index: number, value: BenchmarkRow, image?: string): SourceBenchmarkRow => ({
  location: `minimaxm3[${index}]`,
  row: value,
  ...(image === undefined ? {} : { image }),
})

describe('InferenceX 측정 행 정규화(UC27, 2C 5-2)', () => {
  it('같은 조건의 행을 곡선 1개로 묶고, 비지배점만 원래 초당 GPU 처리량으로 기록한다', () => {
    // Arrange
    const rows = [
      source(0, row({ concurrency: 1, interactivity: '200', tput: '100' }), 'vllm:1'),
      source(1, row({ concurrency: 8, interactivity: '100', tput: '600' }), 'vllm:1'),
      source(2, row({ concurrency: 16, interactivity: '90', tput: '500' }), 'vllm:1'),
      source(3, row({ concurrency: 64, interactivity: '40', tput: '1500' }), 'vllm:1'),
    ]

    // Act
    const result = normalizeBenchmarkRows(rows)

    // Assert
    expect(result.candidates).toHaveLength(1)
    const [candidate] = result.candidates
    const payload = candidate!.payload as unknown as ThroughputCandidatePayload
    expect(candidate!.logicalKey).toBe(
      'benchmark:["minimaxm3","b200","vllm","fp8","none",false,"fixed",1024,1024,"2026-09-01"]',
    )
    expect(candidate!.rowLocation).toBe('minimaxm3[0] 외 3행')
    expect(candidate!.issues).toEqual([])
    expect(payload).toMatchObject({
      payloadVersion: 1,
      curveId: '["minimaxm3","b200","vllm","fp8","none",false,"fixed",1024,1024,"2026-09-01"]',
      model: 'minimaxm3',
      hardwareId: 'b200',
      isl: 1024,
      osl: 1024,
      metrics: {
        interactivity: 'mean_intvty',
        throughput: 'tput_per_gpu',
        unit: 'tokens_per_second_per_gpu',
      },
      selectionRule: BENCHMARK_SELECTION_RULE,
      sourceRowCount: 4,
      dominatedCount: 1,
      reducedCount: 0,
      runUrl: RUN,
      image: 'vllm:1',
    })
    expect(payload.points).toEqual([
      { interactivity: '40', throughput: '1500', concurrency: 64 },
      { interactivity: '100', throughput: '600', concurrency: 8 },
      { interactivity: '200', throughput: '100', concurrency: 1 },
    ])
  })

  it('길이·정밀도·분리 구성·측정일이 다르면 다른 곡선이고, 원본 하드웨어 이름은 기본 키로 묶는다', () => {
    // Arrange
    const rows = [
      source(0, row({ hardware: 'b200_sxm' })),
      source(1, row({ hardware: 'b200' })),
      source(2, row({ isl: 8192 })),
      source(3, row({ precision: 'fp4' })),
      source(4, row({ disaggregated: true })),
      source(5, row({ date: '2026-09-02' })),
    ]

    // Act
    const result = normalizeBenchmarkRows(rows)

    // Assert
    expect(result.candidates.map((candidate) => candidate.rowLocation)).toEqual([
      'minimaxm3[0] 외 1행',
      'minimaxm3[2]',
      'minimaxm3[3]',
      'minimaxm3[4]',
      'minimaxm3[5]',
    ])
    // 원본 하드웨어 이름이 다른 행을 묶은 곡선은 검토 경고를 남긴다(2C 5-5, Task 5.12).
    expect(result.candidates[0]!.issues).toContainEqual({
      code: 'HARDWARE_VARIANT_MIXED',
      severity: 'warning',
      field: 'hardware',
    })
    expect(result.candidates[1]!.issues.map(({ code }) => code)).not.toContain(
      'HARDWARE_VARIANT_MIXED',
    )
  })

  it('평균 응답 속도가 없거나 0 이하인 행은 사유를 기록하고, p99나 다른 지표로 대체하지 않는다', () => {
    // Arrange
    const withoutMean = Object.fromEntries(
      Object.entries(row({})).filter(([key]) => key !== 'meanInteractivity'),
    ) as unknown as BenchmarkRow
    const rows = [
      source(0, withoutMean),
      source(1, row({ tput: '0' })),
      source(2, row({ interactivity: '30', tput: '900' })),
    ]

    // Act
    const result = normalizeBenchmarkRows(rows)

    // Assert
    expect(result.skipped).toEqual([
      { location: 'minimaxm3[0]', code: 'MISSING_MEAN_INTERACTIVITY' },
      { location: 'minimaxm3[1]', code: 'NON_POSITIVE_VALUE' },
    ])
    const payload = result.candidates[0]!.payload as unknown as ThroughputCandidatePayload
    expect(payload.points).toEqual([{ interactivity: '30', throughput: '900', concurrency: 8 }])
    expect(result.candidates[0]!.issues).toEqual([
      { code: 'BENCHMARK_SINGLE_POINT', severity: 'warning', field: 'points' },
    ])
  })

  it('논리 키가 200자를 넘는 조건은 후보를 만들지 않고 사유를 기록한다', () => {
    // Arrange
    const rows = [source(0, row({ framework: 'f'.repeat(150) }))]

    // Act
    const result = normalizeBenchmarkRows(rows)

    // Assert
    expect(result.candidates).toEqual([])
    expect(result.skipped).toEqual([{ location: 'minimaxm3[0]', code: 'LOGICAL_KEY_TOO_LONG' }])
  })

  it('측정점이 64개를 넘으면 균등 간격으로 줄이고, 줄인 수를 기록한다', () => {
    // Arrange
    const rows = Array.from({ length: 80 }, (_, index) =>
      source(
        index,
        row({
          concurrency: index + 1,
          interactivity: String(1000 - index * 10),
          tput: String(100 + index * 10),
        }),
      ),
    )

    // Act
    const payload = normalizeBenchmarkRows(rows).candidates[0]!
      .payload as unknown as ThroughputCandidatePayload

    // Assert
    expect(payload.points).toHaveLength(64)
    expect(payload).toMatchObject({ sourceRowCount: 80, dominatedCount: 0, reducedCount: 16 })
  })

  it('측정점마다 실행 주소가 다르면, 곡선의 대표 실행과 다른 점에만 실행 주소를 남기고, 이미지가 여러 개면 기록하지 않는다', () => {
    // Arrange
    const other = 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/2/attempts/1'
    const rows = [
      source(0, row({ concurrency: 1, interactivity: '200', tput: '100' }), 'vllm:1'),
      source(1, row({ concurrency: 8, interactivity: '100', tput: '600' }), 'vllm:2'),
      source(2, row({ concurrency: 64, interactivity: '40', tput: '1500', runUrl: other })),
    ]

    // Act
    const payload = normalizeBenchmarkRows(rows).candidates[0]!
      .payload as unknown as ThroughputCandidatePayload

    // Assert
    expect(payload.runUrl).toBe(RUN)
    expect(payload.image).toBeUndefined()
    expect(payload.points[0]).toEqual({
      interactivity: '40',
      throughput: '1500',
      concurrency: 64,
      runUrl: other,
    })
  })
})
