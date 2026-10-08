import 'server-only'
import { PlatformError } from '@/application/platform/platform-errors'
import { LEGACY_PLAN_PROJECTION_ARTIFACT_HASH } from '@/application/tca/legacy-plan-projection-artifact'
import { replayFixedLegacyPlan } from '@/application/tca/legacy-plan-replay'
import { buildLegacyPlanProjection } from '@/application/tca/build-legacy-plan-projection'
import {
  replayArchivedLegacyPlan,
  buildArchivedLegacyPlanProjection,
} from './archives/legacy-projection-92e21d.mjs'
export const ARCHIVED_LEGACY_PROJECTION_92_HASH =
  '92e21d7b0987ae19ac216565af5f1fde6e41b646c482c413b28400c56d2d5f0e'
export const KNOWN_LEGACY_PROJECTION_ARTIFACT_HASHES = [
  ARCHIVED_LEGACY_PROJECTION_92_HASH,
  LEGACY_PLAN_PROJECTION_ARTIFACT_HASH,
] as const
function engine(artifactHash: string) {
  if (artifactHash === ARCHIVED_LEGACY_PROJECTION_92_HASH)
    return { replay: replayArchivedLegacyPlan, build: buildArchivedLegacyPlanProjection }
  if (artifactHash === LEGACY_PLAN_PROJECTION_ARTIFACT_HASH)
    return { replay: replayFixedLegacyPlan, build: buildLegacyPlanProjection }
  throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
}
/** 고정 identity만 선택하며 최신 코드로 묵시적으로 바꾸지 않는다. */
export async function replayLegacyPlanForArtifact(
  artifactHash: string,
  ...args: Parameters<typeof replayFixedLegacyPlan>
) {
  const selected = engine(artifactHash)
  try {
    return await selected.replay(...args)
  } catch (error) {
    translate(error)
  }
}
export async function buildLegacyProjectionForArtifact(
  artifactHash: string,
  ...args: Parameters<typeof buildLegacyPlanProjection>
) {
  const selected = engine(artifactHash)
  try {
    return await selected.build(...args)
  } catch (error) {
    translate(error)
  }
}
function translate(error: unknown): never {
  if (error instanceof PlatformError) throw error
  if (
    error &&
    typeof error === 'object' &&
    'code' in error &&
    [
      'INTEGRITY_VIOLATION',
      'NOT_FOUND',
      'VALIDATION_FAILED',
      'MALFORMED_REQUEST',
      'ENGINE_VERSION_UNAVAILABLE',
    ].includes(String(error.code))
  )
    throw new PlatformError(
      error.code as
        | 'INTEGRITY_VIOLATION'
        | 'NOT_FOUND'
        | 'VALIDATION_FAILED'
        | 'MALFORMED_REQUEST'
        | 'ENGINE_VERSION_UNAVAILABLE',
    )
  throw new PlatformError('INTEGRITY_VIOLATION')
}
