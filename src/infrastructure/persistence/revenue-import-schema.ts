import 'server-only'
import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { z } from 'zod'
import { observationFieldsSchema } from './enterprise-observation-schema'
import { enterpriseScopeSchema, enterpriseUuidSchema as uuid } from './enterprise-context-schema'
import type { RevenueImport } from '@/application/enterprise/ports/revenue-import-repository'
const datasetFields = observationFieldsSchema.options[5].omit({
  recordKind: true,
  sourceImportId: true,
})
export const revenueImportSchema = datasetFields.extend({
  ...enterpriseScopeSchema.shape,
  id: uuid,
  sourceRevisionId: z.string().min(1).max(200),
  parserVersion: z.enum(['enterprise-revenue-json/1', 'enterprise-revenue-csv/1']),
  createdBy: uuid,
  createdAt: z.string(),
  state: z.enum(['preview', 'validated', 'confirmed', 'rejected']),
  generation: z.number().int().nonnegative(),
  validationHash: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .nullable(),
  errors: z
    .array(
      z.strictObject({
        sourceRecordKey: z.string().min(1).max(200),
        code: z.string().regex(/^[A-Z][A-Z0-9_]*$/),
      }),
    )
    .max(10000),
})
export function revenueValidationHash(value: RevenueImport): string {
  const {
    id: _id,
    createdAt: _time,
    createdBy: _actor,
    state: _state,
    generation: _gen,
    validationHash: _hash,
    ...source
  } = value
  void _id
  void _time
  void _actor
  void _state
  void _gen
  void _hash
  return createHash('sha256').update(canonicalJson(source)).digest('hex')
}
