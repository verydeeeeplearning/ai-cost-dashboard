import { describe, expect, it, vi } from 'vitest'
import { ApplicationError } from '@/application/errors'
import candidateModels from '@/infrastructure/reference-data/benchmarks/candidate-models.json'
import { JsonCandidateModelRepository } from '@/infrastructure/reference-data/json-candidate-model-repository'

const rejectionOf = (promise: Promise<unknown>) => promise.catch((error: unknown) => error)

describe('JsonCandidateModelRepository', () => {
  it('번들 후보 모델 4개를 읽고, 목록 ID가 없는 후보는 목록 ID를 두지 않는다', async () => {
    // Act
    const candidates = await new JsonCandidateModelRepository(
      async () => candidateModels,
    ).listCandidates()

    // Assert
    expect(candidates.map(({ benchmarkModelKey }) => benchmarkModelKey)).toEqual([
      'qwen3.5',
      'kimik2.5',
      'dsv4',
      'minimaxm3',
    ])
    expect(candidates[0]).not.toHaveProperty('catalogModelId')
    expect(candidates[1]?.catalogModelId).toBe('kimi-k2-5')
  })

  it.each<[string, unknown]>([
    [
      '같은 벤치마크 모델 키가 두 번 있다',
      {
        ...candidateModels,
        candidates: [...candidateModels.candidates, candidateModels.candidates[0]],
      },
    ],
    [
      '품질 등급이 목록에 없다',
      {
        ...candidateModels,
        candidates: [{ ...candidateModels.candidates[0], qualityTier: 'premium' }],
      },
    ],
  ])('%s면 REFERENCE_DATA_INVALID 오류로 거부한다', async (_, document) => {
    // Act
    const error = await rejectionOf(
      new JsonCandidateModelRepository(async () => document).listCandidates(),
    )

    // Assert
    expect(error).toBeInstanceOf(ApplicationError)
    expect((error as ApplicationError).code).toBe('REFERENCE_DATA_INVALID')
  })

  it('파일을 불러오지 못하면, REFERENCE_DATA_UNAVAILABLE 오류로 거부하고, 다음 요청에서 다시 불러온다', async () => {
    // Arrange
    const load = vi
      .fn<() => Promise<unknown>>()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(candidateModels)
    const repository = new JsonCandidateModelRepository(load)

    // Act
    const error = await rejectionOf(repository.listCandidates())
    const candidates = await repository.listCandidates()

    // Assert
    expect((error as ApplicationError).code).toBe('REFERENCE_DATA_UNAVAILABLE')
    expect(candidates).toHaveLength(4)
  })
})
