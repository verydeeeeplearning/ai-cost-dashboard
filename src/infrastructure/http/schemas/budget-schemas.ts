import { z } from 'zod'

const uuid = z.string().uuid()
const reason = z.string().trim().min(1).max(500)
export const budgetSchemas = {
  approve: z.strictObject({ runId: uuid, reason, expectedCurrentBaselineId: uuid.nullable() }),
  withdraw: z.strictObject({ reason }),
  experiment: z.strictObject({
    baseRevisionId: uuid,
    name: z.string(),
    experiments: z.unknown().refine((value) => value !== undefined, '실험 설정이 필요하다'),
  }),
  comparison: z.strictObject({ runId: uuid.optional() }),
}
