import { ApplicationError } from '@/application/errors'
import { deepFreeze } from '@/application/mappers/deep-freeze'
import type { SelfHostCandidateRepository } from '@/application/ports/self-host-candidate-repository'
import type { SelfHostCandidate } from '@/application/reference-data/self-host-candidate'
import { candidateModelsSchema } from './candidate-models-schema'

/**
 * 저장소에 포함한 자체 운영 후보 모델 JSON을 제공한다. 처음 읽을 때 구조와 벤치마크 모델 키의 중복을 검사하고,
 * 위반하면, REFERENCE_DATA_INVALID 오류로 거부한다. 파일을 불러오지 못한 요청은 결과를 보관하지 않는다.
 */
export class JsonCandidateModelRepository implements SelfHostCandidateRepository {
  private reading: Promise<readonly SelfHostCandidate[]> | undefined

  constructor(private readonly load: () => Promise<unknown>) {}

  listCandidates(): Promise<readonly SelfHostCandidate[]> {
    if (this.reading === undefined) {
      const reading = readCandidates(this.load)
      this.reading = reading
      reading.catch((error: unknown) => {
        if (error instanceof ApplicationError && error.code === 'REFERENCE_DATA_UNAVAILABLE') {
          this.reading = undefined
        }
      })
    }
    return this.reading
  }
}

async function readCandidates(load: () => Promise<unknown>): Promise<readonly SelfHostCandidate[]> {
  let content: unknown
  try {
    content = await load()
  } catch {
    throw new ApplicationError(
      'REFERENCE_DATA_UNAVAILABLE',
      '자체 운영 후보 모델 파일을 불러오지 못했다.',
    )
  }
  const parsed = candidateModelsSchema.safeParse(content)
  if (!parsed.success) {
    throw new ApplicationError(
      'REFERENCE_DATA_INVALID',
      '자체 운영 후보 모델 형식이 잘못되었다.',
      parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        code: issue.code,
        message: issue.message,
      })),
    )
  }
  const keys = new Set<string>()
  for (const { benchmarkModelKey } of parsed.data.candidates) {
    if (keys.has(benchmarkModelKey)) {
      throw new ApplicationError(
        'REFERENCE_DATA_INVALID',
        `같은 벤치마크 모델 키가 두 번 있다: ${benchmarkModelKey}`,
      )
    }
    keys.add(benchmarkModelKey)
  }
  return deepFreeze(
    parsed.data.candidates.map(({ catalogModelId, ...candidate }) => ({
      ...candidate,
      ...(catalogModelId === null ? {} : { catalogModelId }),
    })),
  )
}
