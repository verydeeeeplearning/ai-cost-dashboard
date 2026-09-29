import { describe, expect, it } from 'vitest'
import { groupBenchmarkRows, type BenchmarkRow } from '@/domain/platform/benchmarks/benchmark-group'
import { d } from '../../../../support/values'

const row = (overrides: Partial<BenchmarkRow> = {}): BenchmarkRow => ({
  model: 'qwen-3.5-397b',
  hardware: 'b200',
  framework: 'sglang',
  precision: 'fp8',
  specDecoding: 'none',
  disaggregated: false,
  benchmarkType: 'fixed',
  isl: 8192,
  osl: 1024,
  date: '2026-09-25',
  concurrency: 64,
  tputPerGpu: d('8736.25'),
  meanInteractivity: d('30'),
  runUrl: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/1',
  ...overrides,
})

describe('groupBenchmarkRows', () => {
  it('모델·하드웨어·프레임워크·정밀도·추측 디코딩·분리 구성·종류·길이·측정일이 같은 행만 그룹 1개로 묶는다', () => {
    // Arrange
    const rows = [
      row(),
      row({ concurrency: 128, meanInteractivity: d('20'), tputPerGpu: d('10000') }),
      row({ model: 'deepseek-v4-pro' }),
      row({ isl: 1024, osl: 1024 }),
      row({ precision: 'fp4' }),
      row({ framework: 'vllm' }),
      row({ specDecoding: 'mtp' }),
      row({ disaggregated: true }),
      row({ date: '2026-09-18' }),
    ]

    // Act
    const { groups, excluded } = groupBenchmarkRows(rows)

    // Assert
    expect(excluded).toEqual([])
    expect(groups).toHaveLength(8)
    expect(groups[0]?.points.map(({ concurrency }) => concurrency)).toEqual([64, 128])
    expect(groups[0]?.key).toEqual({
      model: 'qwen-3.5-397b',
      hardwareId: 'b200',
      framework: 'sglang',
      precision: 'fp8',
      specDecoding: 'none',
      disaggregated: false,
      benchmarkType: 'fixed',
      isl: 8192,
      osl: 1024,
      date: '2026-09-25',
    })
    expect(new Set(groups.map(({ id }) => id)).size).toBe(8)
  })

  it('하드웨어 키의 접미사는 정규화해 같은 그룹으로 묶는다', () => {
    // Act
    const { groups } = groupBenchmarkRows([
      row({ hardware: 'h200_sxm' }),
      row({ hardware: 'h200', concurrency: 8, meanInteractivity: d('60') }),
    ])

    // Assert
    expect(groups).toHaveLength(1)
    expect(groups[0]?.key.hardwareId).toBe('h200')
  })

  it('평균 응답 속도가 없거나 값이 0 이하인 행은 사유와 함께 제외한다', () => {
    // Arrange
    const missing = row({ concurrency: 4, meanInteractivity: undefined })
    const zero = row({ concurrency: 8, tputPerGpu: d('0') })

    // Act
    const { groups, excluded } = groupBenchmarkRows([row(), missing, zero])

    // Assert
    expect(groups[0]?.points).toHaveLength(1)
    expect(excluded).toEqual([
      { row: missing, reason: 'MISSING_MEAN_INTERACTIVITY' },
      { row: zero, reason: 'NON_POSITIVE_VALUE' },
    ])
  })

  it('분리 구성 행의 처리량은 GPU당 전체 처리량이며, 입력·출력 처리량을 합산하지 않는다', () => {
    // Act
    const { groups } = groupBenchmarkRows([
      row({
        disaggregated: true,
        tputPerGpu: d('1000'),
        inputTputPerGpu: d('1200'),
        outputTputPerGpu: d('300'),
      }),
    ])

    // Assert
    expect(groups[0]?.points[0]?.throughput.toString()).toBe('1000')
    expect(groups[0]?.points[0]?.runUrl).toBe(
      'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/1',
    )
  })
})
