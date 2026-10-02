import { z } from 'zod'

const uuid = z.string().uuid()
const reason = z.string().trim().min(1).max(500)
const experiment = {
  baseRevisionId: uuid,
  name: z.string(),
  experiments: z.unknown().refine((value) => value !== undefined, '실험 설정이 필요하다'),
}
const hash = z.string().regex(/^[a-f0-9]{64}$/)
export const budgetSchemas = {
  approve: z.strictObject({ runId: uuid, reason, expectedCurrentBaselineId: uuid.nullable() }),
  withdraw: z.strictObject({ reason }),
  experiment: z.union([
    z.strictObject({ ...experiment, mode: z.literal('preview').optional() }),
    z.strictObject({
      ...experiment,
      mode: z.literal('adopt'),
      expectedInputHash: hash,
      expectedPreviewHash: hash,
    }),
  ]),
  comparison: z.strictObject({ runId: uuid.optional() }),
}
