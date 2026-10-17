import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { modelPerformanceContentOf } from '@/application/reference-data/model-performance-content'
import {
  parseModelPerformanceSnapshot,
  JsonModelPerformanceRepository,
} from '@/infrastructure/reference-data/json-model-performance-repository'
import { modelPerformanceV3ViewOf } from '@/application/mappers/model-performance-v3'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  HttpModelPerformanceRepository,
  modelPerformanceSnapshotPath,
} from '@/infrastructure/reference-data/http-model-performance-repository'
import { modelPerformanceSubjectV3Key } from '@/application/reference-data/model-performance-v3'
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

/** 형식 검사용 조직 합성 값입니다. 실제 공개 점수·METR 관측이 아닙니다. */
function version3Snapshot() {
  const legacy = snapshot()
  const measurement = (
    metric: string,
    value: string,
    low: string | null = null,
    high: string | null = null,
  ) => ({
    metric,
    value,
    low,
    high,
    confidence:
      low === null
        ? null
        : { level: null, method: 'fixture_interval', sourceRef: 'fixture:interval/1' },
    conditions: {
      successThreshold: null,
      suiteVersion: null,
      scaffolds: [],
      inferenceConditions: {},
    },
    derivation: 'unknown',
    evaluatedAt: null,
  })
  const content = {
    schemaVersion: 3,
    source: {
      ...legacy.source,
      key: 'typed-fixture',
      sourceId: '00000000-0000-4000-8000-000000000101',
      scope: { kind: 'organization', organizationId: '00000000-0000-4000-8000-000000000102' },
      name: '형식3 합성 시험',
      parserVersion: 'typed-fixture/3',
      rawHash: legacy.source.request.sha256,
      kind: 'synthetic_fixture',
      referenceRights: 'unconfirmed',
    },
    metrics: [
      {
        id: 'fixture_index',
        name: '출처 지수',
        kind: 'index',
        unit: 'index',
        family: 'model_quality',
        basis: 'source_score',
      },
      {
        id: 'fixture_accuracy',
        name: '출처 정답률',
        kind: 'accuracy',
        unit: 'ratio',
        family: 'model_quality',
        basis: 'source_score',
      },
      {
        id: 'fixture_score',
        name: '출처 점수',
        kind: 'score',
        unit: 'points',
        family: 'model_quality',
        basis: 'source_score',
      },
      {
        id: 'fixture_duration',
        name: '사람 과제 길이',
        kind: 'duration',
        unit: 'min',
        family: 'external_time_horizon',
        basis: 'human_task_length',
      },
    ],
    models: [
      {
        ...legacy.models[0],
        scores: undefined,
        measurements: [
          measurement('fixture_index', '148.05', '146.21', '149.3'),
          measurement('fixture_accuracy', '0.8'),
          measurement('fixture_score', '42'),
          {
            ...measurement('fixture_duration', '60', '0', '90'),
            conditions: {
              successThreshold: '0.8',
              suiteVersion: 'fixture/1',
              scaffolds: ['fixture-scaffold'],
              inferenceConditions: { setting: 'fixture' },
            },
          },
        ],
      },
    ],
    excluded: [],
    sourceExclusions: [],
  }
  const body = JSON.parse(JSON.stringify(content))
  const contentHash = createHash('sha256')
    .update(canonicalJson(modelPerformanceContentOf(body)))
    .digest('hex')
  return { ...body, snapshotId: 'mperf-typed-fixture-' + contentHash, contentHash }
}

describe('명시적인 모델 성능 형식3과 구형 원문 보호', () => {
  it('추론 지연 시간은 사람 과제 길이와 구분하며 원 단위·0 CI·미선언 성공 기준을 보존합니다', async () => {
    const document = version3Snapshot()
    document.metrics[3] = {
      ...document.metrics[3],
      name: '합성 추론 지연 시간',
      unit: 'seconds',
      family: 'inference_performance',
      basis: 'inference_latency',
    }
    document.models[0].measurements[3].conditions.successThreshold = null
    const contentHash = createHash('sha256')
      .update(canonicalJson(modelPerformanceContentOf(document)))
      .digest('hex')
    const fixed = { ...document, contentHash, snapshotId: 'mperf-typed-fixture-' + contentHash }
    const parsed = await parseModelPerformanceSnapshot(fixed.snapshotId, fixed)
    if (parsed.schemaVersion !== 3) throw new Error('추론 지연 시간은 형식3으로 읽어야 합니다.')
    const dto = modelPerformanceV3ViewOf(parsed)
    expect(dto.metrics[3]).toMatchObject({
      kind: 'duration',
      unit: 'seconds',
      family: 'inference_performance',
      basis: 'inference_latency',
    })
    expect(dto.models[0]?.measurements[3]).toMatchObject({
      value: '60',
      low: '0',
      confidence: { level: null },
      conditions: { successThreshold: null },
    })
  })

  it.each([
    {
      name: '출처 점수에 추론 지연 기준을 붙인 경우',
      index: 2,
      metric: {
        kind: 'score',
        unit: 'points',
        family: 'model_quality',
        basis: 'inference_latency',
      },
    },
    {
      name: '시간 지표에 출처 점수 기준을 붙인 경우',
      index: 3,
      metric: { kind: 'duration', unit: 'seconds', family: 'model_quality', basis: 'source_score' },
    },
    {
      name: '출처 점수를 추론 성능 분류로 표시한 경우',
      index: 2,
      metric: {
        kind: 'score',
        unit: 'points',
        family: 'inference_performance',
        basis: 'source_score',
      },
    },
  ])(
    '내용 해시가 유효해도 형식3 reader가 의미 불일치를 거부합니다: $name',
    async ({ index, metric }) => {
      const document = version3Snapshot()
      document.metrics[index] = { ...document.metrics[index], ...metric }
      const contentHash = createHash('sha256')
        .update(canonicalJson(modelPerformanceContentOf(document)))
        .digest('hex')
      const fixed = { ...document, contentHash, snapshotId: 'mperf-typed-fixture-' + contentHash }
      expect(
        createHash('sha256')
          .update(canonicalJson(modelPerformanceContentOf(fixed)))
          .digest('hex'),
      ).toBe(fixed.contentHash)
      expect(modelPerformanceSnapshotSchema.safeParse(fixed).success).toBe(false)
      await expect(parseModelPerformanceSnapshot(fixed.snapshotId, fixed)).rejects.toMatchObject({
        code: 'REFERENCE_DATA_INVALID',
      })
    },
  )

  it('미매핑 원천 모델과 미확인 메타는 형식3에만 보존하고 자체 운영 후보로 바꾸지 않습니다', async () => {
    const original = version3Snapshot()
    const subject = { kind: 'source_model' as const, sourceModelKey: 'official-unmapped-model' }
    original.models[0].subject = subject
    original.models[0].organization = null
    original.models[0].accessibility = null
    const contentHash = createHash('sha256')
      .update(canonicalJson(modelPerformanceContentOf(original)))
      .digest('hex')
    const document = { ...original, contentHash, snapshotId: 'mperf-typed-fixture-' + contentHash }
    const parsed = await parseModelPerformanceSnapshot(document.snapshotId, document)
    if (parsed.schemaVersion !== 3) throw new Error('원천 모델은 형식3에서 읽어야 합니다.')
    const model = modelPerformanceV3ViewOf(parsed).models[0]!
    expect(model).toMatchObject({ subject, organization: null, accessibility: null })
    expect(model.key).toBe(modelPerformanceSubjectV3Key(parsed.source.sourceId, subject))
    expect(model.key).not.toBe(modelPerformanceSubjectV3Key('different-source', subject))
    const legacy = snapshot()
    expect(
      modelPerformanceSnapshotSchema.safeParse({
        ...legacy,
        models: [{ ...legacy.models[0], subject }],
      }).success,
    ).toBe(false)
    const repository = new JsonModelPerformanceRepository(
      { [document.snapshotId]: async () => document },
      document.snapshotId,
    )
    await expect(repository.getSnapshot(document.snapshotId)).rejects.toMatchObject({
      code: 'REFERENCE_DATA_INVALID',
    })
  })

  it('형식3에서 source별 선언 지수·정답률·점수·시간 단위를 보존하며 구형 metric enum으로 강제 변환하지 않습니다', () => {
    const document = version3Snapshot()
    const parsed = modelPerformanceSnapshotSchema.safeParse(document)
    expect(parsed.success).toBe(true)
    if (!parsed.success) throw new Error('형식3을 명시적으로 읽어야 합니다.')
    expect(parsed.data).toEqual(document)
  })

  it('형식3 reader는 시간·0 CI·미선언 confidence level·80% 성공 기준을 typed 값으로 별도 보존합니다', async () => {
    const document = version3Snapshot()
    const parsed = await parseModelPerformanceSnapshot(document.snapshotId, document)
    expect(parsed).toMatchObject({ schemaVersion: 3, contentHash: document.contentHash })
    if (parsed.schemaVersion !== 3) throw new Error('형식3 분기가 필요합니다.')
    const models = parsed.models
    const duration = models[0]?.measurements?.find((value) => value.metric === 'fixture_duration')
    expect(duration?.value?.toString()).toBe('60')
    expect(duration?.value).toBeInstanceOf(Decimal)
    expect(duration?.low?.toString()).toBe('0')
    expect(duration?.high?.toString()).toBe('90')
    expect(duration?.confidence?.level).toBeNull()
    expect(duration?.conditions.successThreshold?.toString()).toBe('0.8')
    expect(duration?.conditions.scaffolds).toEqual(['fixture-scaffold'])
    expect(models[0]).not.toHaveProperty('scores')
  })

  it('명시 reader와 전달 DTO는 형식3을 보존하며 구형 getter와 품질 계산으로 대체하지 않습니다', async () => {
    const document = version3Snapshot()
    const repository = new JsonModelPerformanceRepository(
      { [document.snapshotId]: async () => document },
      document.snapshotId,
    )
    const snapshot = await repository.getVersionedSnapshot(document.snapshotId)
    if (snapshot.schemaVersion !== 3) throw new Error('명시적인 형식3이 필요합니다.')
    const dto = modelPerformanceV3ViewOf(snapshot)
    expect(dto.schemaVersion).toBe(3)
    expect(dto.source.snapshotHash).toBe(document.contentHash)
    expect(dto.models[0]?.measurements[3]).toMatchObject({
      value: '60',
      low: '0',
      high: '90',
      confidence: { level: null },
      conditions: { successThreshold: '0.8' },
    })
    expect(canonicalJson(document)).toBe(canonicalJson(version3Snapshot()))
    await expect(repository.getSnapshot(document.snapshotId)).rejects.toMatchObject({
      code: 'REFERENCE_DATA_INVALID',
    })
  })

  it('구형 v1 원문에 형식3 필드와 기본값을 주입하지 않습니다', async () => {
    const original = snapshot(),
      bytes = canonicalJson(original)
    const parsed = await parseModelPerformanceSnapshot(original.snapshotId, original)
    if (parsed.schemaVersion === 3) throw new Error('구형 입력은 형식3이 아닙니다.')
    expect(canonicalJson(original)).toBe(bytes)
    expect(parsed).not.toHaveProperty('schemaVersion')
    expect(parsed.models[0]).not.toHaveProperty('measurements')
    expect(parsed.models[0]?.scores[0]?.value.toString()).toBe('148.05')
  })

  it('동일 HTTP 경로의 명시 reader는 형식3 원문·범위를 확인하고 현재 상태를 다시 읽습니다', async () => {
    const document = version3Snapshot(),
      reads: string[] = []
    const path = modelPerformanceSnapshotPath(document.snapshotId)
    const repository = new HttpModelPerformanceRepository(
      async (url) => {
        reads.push(url)
        return {
          status: 200,
          body:
            url === path + '/status'
              ? {
                  snapshotId: document.snapshotId,
                  scope: document.source.scope,
                  current: false,
                  withdrawal: null,
                }
              : document,
        }
      },
      {
        getCurrent: async () => ({
          priceReleaseId: 'fixture',
          benchmarkSnapshotId: 'fixture',
          gpuPriceCatalogId: 'fixture',
          modelPerformanceSnapshotId: document.snapshotId,
        }),
      },
    )
    const parsed = await repository.getVersionedSnapshot(document.snapshotId)
    expect(parsed).toMatchObject({
      schemaVersion: 3,
      contentHash: document.contentHash,
      source: { current: false, scope: document.source.scope },
    })
    await expect(repository.getSnapshot(document.snapshotId)).rejects.toMatchObject({
      code: 'REFERENCE_DATA_INVALID',
    })
    expect(reads.filter((url) => url === path + '/status')).toHaveLength(2)
  })

  it('시간 음수·CI 역전·level 경계·성공 기준 범위 위반을 허용하지 않습니다', () => {
    const original = version3Snapshot()
    expect(modelPerformanceSnapshotSchema.safeParse(original).success).toBe(true)
    for (const patch of [
      { value: '-1' },
      { low: '90', high: '0' },
      { confidence: { level: '1', method: 'fixture_interval', sourceRef: null } },
      {
        conditions: {
          successThreshold: '1.1',
          suiteVersion: 'fixture/1',
          scaffolds: [],
          inferenceConditions: {},
        },
      },
    ]) {
      const document = structuredClone(original)
      Object.assign(document.models[0].measurements[3], patch)
      expect(modelPerformanceSnapshotSchema.safeParse(document).success).toBe(false)
    }
  })

  it('미지원 형식은 안전한 오류와 명시적인 지원 버전 1/2/3 정보로 거부합니다', async () => {
    const document = { ...version3Snapshot(), schemaVersion: 4 }
    await expect(
      parseModelPerformanceSnapshot(document.snapshotId, document),
    ).rejects.toMatchObject({
      code: 'REFERENCE_DATA_INVALID',
      issues: expect.arrayContaining([
        expect.objectContaining({
          path: 'schemaVersion',
          code: 'UNSUPPORTED_SCHEMA_VERSION',
          message: expect.stringMatching(/1.*2.*3/),
        }),
      ]),
    })
  })
})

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
