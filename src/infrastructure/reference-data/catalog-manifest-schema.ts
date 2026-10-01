import { z } from 'zod'

const hash = z.string().regex(/^[a-f0-9]{64}$/)
const ids = z
  .array(z.uuid())
  .refine((values) => new Set(values).size === values.length, '고정 참조 ID가 중복되었다.')
const base = {
  releaseHash: hash,
  catalogHash: hash,
  referenceRevisionIds: ids,
  basePublicReleaseId: z.string().nullable(),
  contractPolicy: z.enum(['contract_required', 'contract_then_public']).nullable(),
  source: z.enum(['bootstrap', 'publication']),
}

/** 원문을 변환하지 않고 버전별 필드를 검증한다. 구형 manifest의 원문·해시는 그대로 유지한다. */
export const catalogManifestSchema = z.discriminatedUnion('schemaVersion', [
  z.looseObject({ ...base, schemaVersion: z.literal(1) }),
  z.strictObject({
    ...base,
    schemaVersion: z.literal(2),
    modelRevisionIds: ids.min(1),
    modelAliasIds: ids,
  }),
])
