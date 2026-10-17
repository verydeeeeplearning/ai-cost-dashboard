import {
  replayArchivedLegacyPlan as replay475LegacyPlan,
  buildArchivedLegacyPlanProjection as build475LegacyProjection,
} from './archives/legacy-projection-475de5.mjs'
import 'server-only'
import {
  replayArchivedLegacyPlan as replay47fLegacyPlan,
  buildArchivedLegacyPlanProjection as build47fLegacyProjection,
} from './archives/legacy-projection-47ffee.mjs'
import {
  replayArchivedLegacyPlan as replay789LegacyPlan,
  buildArchivedLegacyPlanProjection as build789LegacyProjection,
} from './archives/legacy-projection-789f16.mjs'
import {
  replayArchivedLegacyPlan as replayAedLegacyPlan,
  buildArchivedLegacyPlanProjection as buildAedLegacyProjection,
} from './archives/legacy-projection-aed0b3.mjs'
import {
  replayArchivedLegacyPlan as replay735LegacyPlan,
  buildArchivedLegacyPlanProjection as build735LegacyProjection,
} from './archives/legacy-projection-735568.mjs'
import {
  replayArchivedLegacyPlan as replayB93LegacyPlan,
  buildArchivedLegacyPlanProjection as buildB93LegacyProjection,
} from './archives/legacy-projection-b93c41.mjs'
import { PlatformError } from '@/application/platform/platform-errors'
import { LEGACY_PLAN_PROJECTION_ARTIFACT_HASH } from '@/application/tca/legacy-plan-projection-artifact'
import { replayFixedLegacyPlan } from '@/application/tca/legacy-plan-replay'
import { buildLegacyPlanProjection } from '@/application/tca/build-legacy-plan-projection'
import {
  replayArchivedLegacyPlan,
  buildArchivedLegacyPlanProjection,
} from './archives/legacy-projection-92e21d.mjs'
import {
  replayArchivedLegacyPlan as replayAaaLegacyPlan,
  buildArchivedLegacyPlanProjection as buildAaaLegacyProjection,
} from './archives/legacy-projection-aaa49a.mjs'
import {
  replayArchivedLegacyPlan as replay7bfLegacyPlan,
  buildArchivedLegacyPlanProjection as build7bfLegacyProjection,
} from './archives/legacy-projection-7bf631.mjs'
import {
  replayArchivedLegacyPlan as replay782LegacyPlan,
  buildArchivedLegacyPlanProjection as build782LegacyProjection,
} from './archives/legacy-projection-78258.mjs'
export const ARCHIVED_LEGACY_PROJECTION_782_HASH =
  '78258dacb94c8d4c00c7856263ec1da458df63c8dd3002c096c485f54b962a30'
export const ARCHIVED_LEGACY_PROJECTION_7BF_HASH =
  '7bf63192abff77e9a6ebbe6c4c7a8c714c2c6e6e1a2ab9768dbd7f95b1279a8e'
export const ARCHIVED_LEGACY_PROJECTION_B93_HASH =
  'b93c41f9a1e1924a2eb912c48c45b310edeafc79ccc05e8afcfcda469756a066'
export const ARCHIVED_LEGACY_PROJECTION_AAA_HASH =
  'aaa49ae40373e5fb3599083a2cf3a3ce1d86ff1457198ecc298cc76c3a63f788'
export const ARCHIVED_LEGACY_PROJECTION_92_HASH =
  '92e21d7b0987ae19ac216565af5f1fde6e41b646c482c413b28400c56d2d5f0e'
export const KNOWN_LEGACY_PROJECTION_ARTIFACT_HASHES = [
  '475de53450ccc9af5067d51479215814c9a2874134885df0b0833608cf501627',
  '47ffee8bcef61c2618ad6e018e3c51753ad108e575cd99b7302394830a1365cb',
  '789f16eae67dfa507cdb3848c103968cb094b35242ffa27dd2a67f27efae795b',
  'aed0b33b1ab58487b7b26ee2fa7664a558d1aca48d0459c87e0e585b5e39abd5',
  '7355685c0b622137b09714332641408827ac178b986bb15ac25688bc04942f77',
  ARCHIVED_LEGACY_PROJECTION_B93_HASH,
  ARCHIVED_LEGACY_PROJECTION_92_HASH,
  ARCHIVED_LEGACY_PROJECTION_782_HASH,
  LEGACY_PLAN_PROJECTION_ARTIFACT_HASH,
  ARCHIVED_LEGACY_PROJECTION_AAA_HASH,
  ARCHIVED_LEGACY_PROJECTION_7BF_HASH,
] as const
function engine(artifactHash: string) {
  if (artifactHash === '475de53450ccc9af5067d51479215814c9a2874134885df0b0833608cf501627')
    return { replay: replay475LegacyPlan, build: build475LegacyProjection }
  if (artifactHash === '47ffee8bcef61c2618ad6e018e3c51753ad108e575cd99b7302394830a1365cb')
    return { replay: replay47fLegacyPlan, build: build47fLegacyProjection }
  if (artifactHash === '789f16eae67dfa507cdb3848c103968cb094b35242ffa27dd2a67f27efae795b')
    return { replay: replay789LegacyPlan, build: build789LegacyProjection }
  if (artifactHash === 'aed0b33b1ab58487b7b26ee2fa7664a558d1aca48d0459c87e0e585b5e39abd5')
    return { replay: replayAedLegacyPlan, build: buildAedLegacyProjection }
  if (artifactHash === '7355685c0b622137b09714332641408827ac178b986bb15ac25688bc04942f77')
    return { replay: replay735LegacyPlan, build: build735LegacyProjection }
  if (artifactHash === ARCHIVED_LEGACY_PROJECTION_B93_HASH)
    return { replay: replayB93LegacyPlan, build: buildB93LegacyProjection }
  if (artifactHash === ARCHIVED_LEGACY_PROJECTION_92_HASH)
    return { replay: replayArchivedLegacyPlan, build: buildArchivedLegacyPlanProjection }
  if (artifactHash === ARCHIVED_LEGACY_PROJECTION_782_HASH)
    return { replay: replay782LegacyPlan, build: build782LegacyProjection }
  if (artifactHash === LEGACY_PLAN_PROJECTION_ARTIFACT_HASH)
    return { replay: replayFixedLegacyPlan, build: buildLegacyPlanProjection }
  if (artifactHash === ARCHIVED_LEGACY_PROJECTION_AAA_HASH)
    return { replay: replayAaaLegacyPlan, build: buildAaaLegacyProjection }
  if (artifactHash === ARCHIVED_LEGACY_PROJECTION_7BF_HASH)
    return { replay: replay7bfLegacyPlan, build: build7bfLegacyProjection }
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
