import { describe, expect, it } from 'vitest'
import {
  modelMappingSchema,
  modelPerformanceSnapshotSchema,
} from '@/infrastructure/reference-data/model-performance-snapshot-schema'

function snapshot(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1,
    snapshotId: 'epoch-2026-09-30',
    source: {
      name: 'Epoch AI',
      title: 'Capabilities & benchmarking',
      url: 'https://epoch.ai/benchmarks',
      license: 'CC BY 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
      citation: 'Epoch AI, ‘Capabilities & benchmarking’.',
      retrievedAt: '2026-09-30',
      request: {
        url: 'https://epoch.ai/data/benchmark_data.zip',
        status: 200,
        bytes: 100,
        retrievedAt: '2026-09-30T03:00:00.000Z',
        sha256: 'a'.repeat(64),
        rows: { eci: 6, benchmarks: 59 },
      },
    },
    metrics: [
      { id: 'eci', name: 'ECI', kind: 'index' },
      { id: 'gpqa_diamond', name: 'GPQA diamond', kind: 'accuracy' },
    ],
    models: [
      {
        subject: { kind: 'catalog', catalogModelId: 'kimi-k2-5' },
        sourceModel: 'Kimi K2.5',
        organization: 'Moonshot',
        accessibility: 'Open weights',
        releaseDate: '2026-01-27',
        scores: [
          { metric: 'eci', value: '148.05', low: '146.21', high: '149.3' },
          { metric: 'gpqa_diamond', value: '0.834666666667' },
        ],
      },
    ],
    excluded: [{ subject: { kind: 'catalog', catalogModelId: 'grok-4-3' }, reason: 'not_mapped' }],
    ...overrides,
  }
}

type Snapshot = ReturnType<typeof snapshot>

function withModel(change: (model: Snapshot['models'][number]) => unknown) {
  const base = snapshot()
  return { ...base, models: [change(structuredClone(base.models[0]!))] }
}

describe('modelPerformanceSnapshotSchema', () => {
  it('출처, 지표 정의, 모델별 점수, 제외 목록을 갖춘 스냅숏을 허용한다', () => {
    expect(modelPerformanceSnapshotSchema.safeParse(snapshot()).success).toBe(true)
  })

  it('출처 표시 문구나 사용 허가 조건이 없으면 거부한다', () => {
    for (const field of ['citation', 'license', 'licenseUrl'] as const) {
      const base = snapshot()
      const source: Partial<typeof base.source> = { ...base.source }
      delete source[field]
      expect(modelPerformanceSnapshotSchema.safeParse({ ...base, source }).success).toBe(false)
    }
  })

  it('음수 점수, 1을 넘는 정답률, 신뢰 구간 밖의 지수를 거부한다', () => {
    const cases = [
      withModel((model) => ({
        ...model,
        scores: [{ metric: 'eci', value: '-1' }],
      })),
      withModel((model) => ({
        ...model,
        scores: [{ metric: 'gpqa_diamond', value: '1.2' }],
      })),
      withModel((model) => ({
        ...model,
        scores: [{ metric: 'eci', value: '150', low: '146.21', high: '149.3' }],
      })),
    ]
    for (const value of cases) {
      expect(modelPerformanceSnapshotSchema.safeParse(value).success).toBe(false)
    }
  })

  it('정의하지 않은 지표, 같은 지표의 중복 점수, 같은 대상의 중복 모델을 거부한다', () => {
    const base = snapshot()
    const cases = [
      withModel((model) => ({ ...model, scores: [{ metric: 'mmlu', value: '0.5' }] })),
      withModel((model) => ({
        ...model,
        scores: [
          { metric: 'gpqa_diamond', value: '0.5' },
          { metric: 'gpqa_diamond', value: '0.6' },
        ],
      })),
      { ...base, models: [base.models[0], base.models[0]] },
    ]
    for (const value of cases) {
      expect(modelPerformanceSnapshotSchema.safeParse(value).success).toBe(false)
    }
  })

  it('스냅숏 ID가 조회일과 맞지 않으면 거부한다', () => {
    expect(
      modelPerformanceSnapshotSchema.safeParse(snapshot({ snapshotId: 'epoch-2026-09-29' }))
        .success,
    ).toBe(false)
  })
})

describe('modelMappingSchema', () => {
  it('모델 목록 ID와 자체 운영 후보 키별로 Epoch AI 모델 이름을 하나씩 대응하고, 대응하지 않는 모델은 사유를 기록한다', () => {
    // Arrange
    const mapping = {
      schemaVersion: 1,
      sourceNote: '대응표다.',
      catalog: [
        { catalogModelId: 'kimi-k2-5', epochModel: 'Kimi K2.5' },
        { catalogModelId: 'grok-4-3', epochModel: null, note: 'Grok 4.3 Beta만 있다.' },
      ],
      selfHostCandidates: [{ benchmarkModelKey: 'qwen3.5', epochModel: 'Qwen3.5 397B-A17B' }],
    }

    // Act and Assert
    expect(modelMappingSchema.safeParse(mapping).success).toBe(true)
    expect(
      modelMappingSchema.safeParse({
        ...mapping,
        catalog: [...mapping.catalog, { catalogModelId: 'kimi-k2-5', epochModel: 'Kimi K2' }],
      }).success,
    ).toBe(false)
    expect(
      modelMappingSchema.safeParse({
        ...mapping,
        catalog: [{ catalogModelId: 'grok-4-3', epochModel: null }],
      }).success,
    ).toBe(false)
  })
})
