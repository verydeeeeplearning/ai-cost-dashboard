import { describe, expect, it } from 'vitest'
import {
  buildModelPerformanceSnapshot,
  EPOCH_CITATION,
  mappingCoverageIssues,
  toDecimalText,
} from '@/infrastructure/ingestion/epoch/build-snapshot'
import type { EpochBenchmarkData } from '@/infrastructure/ingestion/epoch/connector'
import { modelPerformanceSnapshotSchema } from '@/infrastructure/reference-data/model-performance-snapshot-schema'

const data: EpochBenchmarkData = {
  archive: new Uint8Array(),
  eci: [
    {
      model: 'Kimi K2.5',
      displayName: 'Kimi K2.5',
      eci: '148.05',
      eciLow: '146.21',
      eciHigh: '149.3',
      releaseDate: '2026-01-27',
      organization: 'Moonshot',
      accessibility: 'Open weights',
    },
    {
      model: 'Qwen3.5 397B-A17B',
      displayName: 'Qwen3.5 397B-A17B',
      eci: '146.64',
      eciLow: '144.77',
      eciHigh: '148.24',
      releaseDate: '2026-02-13',
      organization: 'Alibaba',
      accessibility: 'Open weights',
    },
    {
      model: 'Grok 4.3 Beta',
      displayName: 'Grok 4.3 Beta',
      eci: '149.13',
      eciLow: '147.48',
      eciHigh: '150.62',
      releaseDate: '2026-04-17',
      organization: 'xAI',
      accessibility: 'Closed weights',
    },
  ],
  benchmarks: [
    { model: 'Kimi K2.5', benchmark: 'GPQA diamond', performance: '0.8346666666666667' },
    { model: 'Kimi K2.5', benchmark: 'SWE-Bench verified', performance: '0.737603305785124' },
    { model: 'Kimi K2.5', benchmark: 'MMLU', performance: '0.9' },
    { model: 'Qwen3.5 397B-A17B', benchmark: 'OTIS Mock AIME 2024-2025', performance: '1.0' },
  ],
  request: {
    url: 'https://epoch.ai/data/benchmark_data.zip',
    status: 200,
    bytes: 100,
    retrievedAt: '2026-09-30T03:00:00.000Z',
    sha256: 'b'.repeat(64),
    rows: { eci: 3, benchmarks: 4 },
  },
}

const mapping = {
  schemaVersion: 1 as const,
  sourceNote: '대응표다.',
  catalog: [
    { catalogModelId: 'kimi-k2-5', epochModel: 'Kimi K2.5' },
    { catalogModelId: 'grok-4-3', epochModel: null, note: 'Grok 4.3 Beta만 있다.' },
    { catalogModelId: 'glm-5-2', epochModel: 'GLM-5.2' },
  ],
  selfHostCandidates: [{ benchmarkModelKey: 'qwen3.5', epochModel: 'Qwen3.5 397B-A17B' }],
}

describe('buildModelPerformanceSnapshot', () => {
  it('대응표의 모델만 포함하고, ECI 신뢰 구간과 선택한 벤치마크 3개의 점수를 소수점 이하 12자리로 기록한다', () => {
    // Act
    const snapshot = buildModelPerformanceSnapshot(data, mapping)

    // Assert
    expect(modelPerformanceSnapshotSchema.parse(snapshot)).toEqual(snapshot)
    expect(snapshot.snapshotId).toBe('epoch-2026-09-30')
    expect(snapshot.metrics.map(({ id }) => id)).toEqual([
      'eci',
      'gpqa_diamond',
      'swe_bench_verified',
      'otis_mock_aime',
    ])
    expect(snapshot.models).toEqual([
      {
        subject: { kind: 'catalog', catalogModelId: 'kimi-k2-5' },
        sourceModel: 'Kimi K2.5',
        organization: 'Moonshot',
        accessibility: 'Open weights',
        releaseDate: '2026-01-27',
        scores: [
          { metric: 'eci', value: '148.05', low: '146.21', high: '149.3' },
          { metric: 'gpqa_diamond', value: '0.834666666667' },
          { metric: 'swe_bench_verified', value: '0.737603305785' },
        ],
      },
      {
        subject: { kind: 'self_host_candidate', benchmarkModelKey: 'qwen3.5' },
        sourceModel: 'Qwen3.5 397B-A17B',
        organization: 'Alibaba',
        accessibility: 'Open weights',
        releaseDate: '2026-02-13',
        scores: [
          { metric: 'eci', value: '146.64', low: '144.77', high: '148.24' },
          { metric: 'otis_mock_aime', value: '1' },
        ],
      },
    ])
  })

  it('ECI 신뢰 구간이 없는 모델은 ECI 값만 기록한다', () => {
    // Arrange
    const [kimi, ...rest] = data.eci
    const withoutInterval = { ...kimi! }
    delete withoutInterval.eciLow
    delete withoutInterval.eciHigh

    // Act
    const snapshot = buildModelPerformanceSnapshot(
      { ...data, eci: [withoutInterval, ...rest] },
      mapping,
    )

    // Assert
    expect(snapshot.models[0]?.scores[0]).toEqual({ metric: 'eci', value: '148.05' })
  })

  it('대응하지 않는 모델과 Epoch AI 자료에 없는 모델을 사유와 함께 제외 목록에 기록한다', () => {
    expect(buildModelPerformanceSnapshot(data, mapping).excluded).toEqual([
      {
        subject: { kind: 'catalog', catalogModelId: 'grok-4-3' },
        reason: 'not_mapped',
        note: 'Grok 4.3 Beta만 있다.',
      },
      {
        subject: { kind: 'catalog', catalogModelId: 'glm-5-2' },
        reason: 'source_missing',
        note: 'GLM-5.2',
      },
    ])
  })

  it('출처 이름, 사용 허가 조건, 출처 표시 문구, 조회 기록을 기록한다', () => {
    const { source } = buildModelPerformanceSnapshot(data, mapping)

    expect(source).toMatchObject({
      name: 'Epoch AI',
      url: 'https://epoch.ai/benchmarks',
      license: 'CC BY 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
      citation: EPOCH_CITATION,
      retrievedAt: '2026-09-30',
      request: data.request,
    })
  })
})

describe('toDecimalText', () => {
  it('소수 문자열을 소수점 이하 12자리 이하로 반올림하고, 뒤의 0을 지운다', () => {
    expect(toDecimalText('0.8346666666666667')).toBe('0.834666666667')
    expect(toDecimalText('1.0')).toBe('1')
    expect(toDecimalText('0.0')).toBe('0')
    expect(toDecimalText('148.05')).toBe('148.05')
    expect(toDecimalText('5e-05')).toBe('0.00005')
  })

  it('숫자가 아니거나 유한하지 않으면 거부한다', () => {
    expect(() => toDecimalText('high')).toThrow()
    expect(() => toDecimalText('Infinity')).toThrow()
    expect(() => toDecimalText('')).toThrow()
  })
})

describe('mappingCoverageIssues', () => {
  it('모델 목록의 모든 모델과 모델 목록에 없는 자체 운영 후보가 대응표에 있는지 확인하고, 빠지거나 남은 항목을 반환한다', () => {
    // Act
    const issues = mappingCoverageIssues(
      mapping,
      ['kimi-k2-5', 'grok-4-3', 'gpt-5-5'],
      [
        { benchmarkModelKey: 'qwen3.5', catalogModelId: null },
        { benchmarkModelKey: 'kimik2.5', catalogModelId: 'kimi-k2-5' },
        { benchmarkModelKey: 'new-open', catalogModelId: null },
      ],
    )

    // Assert
    expect(issues).toEqual([
      '대응표에 없는 모델 목록 ID: gpt-5-5',
      '모델 목록에 없는 대응표 ID: glm-5-2',
      '대응표에 없는 자체 운영 후보 키: new-open',
    ])
  })
})
