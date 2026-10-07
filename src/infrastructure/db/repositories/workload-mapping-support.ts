import 'server-only'
import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { normalizeRevisionInput } from '@/application/scenario/normalize-scenario-input'
import { PlatformError } from '@/application/platform/platform-errors'
import { scenarioInputSchema } from '@/infrastructure/persistence/scenario-schema'
/** format 3의 보존된 원문 해시와 현재 정규화 해시 모두 전체 JSON을 대사한다. */
export function fixedWorkloadScenarioInput(raw: unknown, hash: unknown) {
  const parsed = scenarioInputSchema.safeParse(raw)
  if (!parsed.success || typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash))
    throw new PlatformError('INTEGRITY_VIOLATION')
  const digest = (v: unknown) => createHash('sha256').update(canonicalJson(v)).digest('hex')
  if (digest(raw) !== hash && digest(normalizeRevisionInput(parsed.data)) !== hash)
    throw new PlatformError('INTEGRITY_VIOLATION')
  return parsed.data
}
export const workloadIso = (v: unknown) => new Date(v as string | Date).toISOString()
export const workloadSameId = (a: unknown, b: unknown) =>
  String(a).toLowerCase() === String(b).toLowerCase()
export const workloadNullableId = (a: unknown, b: unknown) =>
  a === null || b === null ? a === b : workloadSameId(a, b)
