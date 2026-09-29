import { z } from 'zod'
import { identifier, qualityTier, text } from './schema'

// 자체 운영 후보 모델 JSON의 구조 스키마다. 모델 목록 연결은 json-benchmark-repository.ts가 아니라 모델 목록
// 조회(list-model-catalog.ts)에서 정확한 ID로만 한다.

export const candidateModelsSchema = z.strictObject({
  schemaVersion: z.literal(1),
  sourceNote: text,
  candidates: z
    .array(
      z.strictObject({
        benchmarkModelKey: text,
        benchmarkModelName: text,
        company: text,
        qualityTier,
        qualityBasis: text,
        catalogModelId: identifier.nullable(),
      }),
    )
    .min(1),
})

export type CandidateModelsDocument = z.infer<typeof candidateModelsSchema>
