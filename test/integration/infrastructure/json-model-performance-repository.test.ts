import { describe, expect, it, vi } from 'vitest'
import { ApplicationError } from '@/application/errors'
import { performanceOf } from '@/application/reference-data/model-performance-snapshot'
import { Decimal } from '@/domain/value-objects/decimal'
import { mappingCoverageIssues } from '@/infrastructure/ingestion/epoch/build-snapshot'
import candidateModels from '@/infrastructure/reference-data/benchmarks/candidate-models.json'
import {
  createBundledModelPerformanceRepository,
  LATEST_MODEL_PERFORMANCE_SNAPSHOT_ID,
} from '@/infrastructure/reference-data/bundled-benchmarks'
import catalog from '@/infrastructure/reference-data/catalogs/2026-06-workbook-models.json'
import { candidateModelsSchema } from '@/infrastructure/reference-data/candidate-models-schema'
import { JsonModelPerformanceRepository } from '@/infrastructure/reference-data/json-model-performance-repository'
import mappingJson from '@/infrastructure/reference-data/model-benchmarks/model-mapping.json'
import snapshotJson from '@/infrastructure/reference-data/model-benchmarks/2026-09-30-epoch.json'
import { modelMappingSchema } from '@/infrastructure/reference-data/model-performance-snapshot-schema'

const ID = 'epoch-2026-09-30'

function repository(load: () => Promise<unknown> = async () => snapshotJson) {
  return new JsonModelPerformanceRepository({ [ID]: load }, ID)
}

describe('JsonModelPerformanceRepository', () => {
  it('ID가 없으면 최신 스냅숏을 반환하고, 점수를 Decimal로 바꾸며, 결과를 변경할 수 없다', async () => {
    // Act
    const snapshot = await repository().getSnapshot()

    // Assert
    expect(snapshot.snapshotId).toBe(ID)
    expect(snapshot.source).toMatchObject({ name: 'Epoch AI', license: 'CC BY 4.0' })
    const kimi = performanceOf(snapshot, { kind: 'catalog', catalogModelId: 'kimi-k2-5' })
    const eci = kimi?.scores.find(({ metric }) => metric === 'eci')
    expect(eci?.value).toBeInstanceOf(Decimal)
    expect(kimi?.referenceValues).toBeUndefined()
    expect(eci?.low?.compare(eci.value)).toBeLessThanOrEqual(0)
    expect(Object.isFrozen(snapshot.models)).toBe(true)
  })

  it('대응표에서 대응하지 않은 모델은 성능 자료를 반환하지 않고, 제외 사유를 제공한다', async () => {
    // Act
    const snapshot = await repository().getSnapshot(ID)

    // Assert
    expect(performanceOf(snapshot, { kind: 'catalog', catalogModelId: 'grok-4-3' })).toBeUndefined()
    expect(
      snapshot.excluded.find(
        ({ subject }) => subject.kind === 'catalog' && subject.catalogModelId === 'grok-4-3',
      )?.reason,
    ).toBe('not_mapped')
    expect(
      performanceOf(snapshot, { kind: 'self_host_candidate', benchmarkModelKey: 'qwen3.5' })
        ?.sourceModel,
    ).toBe('Qwen3.5 397B-A17B')
  })

  it('불러오기 목록에 없는 스냅숏 ID를 MODEL_PERFORMANCE_SNAPSHOT_NOT_FOUND 오류로 거부한다', async () => {
    await expect(repository().getSnapshot('epoch-2020-01-01')).rejects.toMatchObject({
      code: 'MODEL_PERFORMANCE_SNAPSHOT_NOT_FOUND',
    })
  })

  it('형식이 잘못되었거나 스냅숏 ID가 다르면 REFERENCE_DATA_INVALID 오류로 거부한다', async () => {
    const cases = [
      async () => ({ ...snapshotJson, models: 'broken' }),
      async () => ({
        ...snapshotJson,
        snapshotId: 'epoch-2026-09-29',
        source: { ...snapshotJson.source, retrievedAt: '2026-09-29' },
      }),
    ]
    for (const load of cases) {
      await expect(repository(load).getSnapshot()).rejects.toMatchObject({
        code: 'REFERENCE_DATA_INVALID',
      })
    }
  })

  it('파일을 불러오지 못하면 REFERENCE_DATA_UNAVAILABLE 오류로 거부하고, 다음 요청에서 다시 불러온다', async () => {
    // Arrange
    const load = vi
      .fn<() => Promise<unknown>>()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValue(snapshotJson)
    const source = repository(load)

    // Act
    const first = await source.getSnapshot().catch((error: unknown) => error)
    const second = await source.getSnapshot()
    await source.getSnapshot()

    // Assert
    expect(first).toBeInstanceOf(ApplicationError)
    expect((first as ApplicationError).code).toBe('REFERENCE_DATA_UNAVAILABLE')
    expect(second.snapshotId).toBe(ID)
    expect(load).toHaveBeenCalledTimes(2)
  })
})

describe('번들 모델 성능 자료', () => {
  it('대응표가 모델 목록 34개와 모델 목록에 없는 자체 운영 후보를 모두 포함한다', () => {
    const { candidates } = candidateModelsSchema.parse(candidateModels)
    expect(
      mappingCoverageIssues(
        modelMappingSchema.parse(mappingJson),
        catalog.models.map(({ id }) => id),
        candidates,
      ),
    ).toEqual([])
  })

  it('번들 저장소는 최신 스냅숏을 불러오고, 모델 목록의 모델마다 성능 자료나 제외 사유가 있다', async () => {
    // Act
    const snapshot = await createBundledModelPerformanceRepository().getSnapshot()

    // Assert
    expect(snapshot.snapshotId).toBe(LATEST_MODEL_PERFORMANCE_SNAPSHOT_ID)
    for (const { id } of catalog.models) {
      const subject = { kind: 'catalog', catalogModelId: id } as const
      const excluded = snapshot.excluded.some(
        (item) => item.subject.kind === 'catalog' && item.subject.catalogModelId === id,
      )
      expect(performanceOf(snapshot, subject) !== undefined || excluded).toBe(true)
    }
  })
})
