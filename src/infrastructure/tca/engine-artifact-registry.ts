import {
  evaluateArchivedTca as evaluate44Tca,
  normalizeArchivedTcaScenario as normalize44Tca,
} from './archives/tca-44ec57.mjs'
import 'server-only'
import {
  evaluateArchivedTca as evaluate449971Tca,
  normalizeArchivedTcaScenario as normalize449971Tca,
} from './archives/tca-449971.mjs'
import {
  evaluateArchivedTca as evaluateB376Tca,
  normalizeArchivedTcaScenario as normalizeB376Tca,
} from './archives/tca-b37661.mjs'
import {
  evaluateArchivedTca as evaluateC613Tca,
  normalizeArchivedTcaScenario as normalizeC613Tca,
} from './archives/tca-c613be.mjs'
import {
  evaluateArchivedTca as evaluateE2bTca,
  normalizeArchivedTcaScenario as normalizeE2bTca,
} from './archives/tca-e2b887.mjs'
import {
  evaluateArchivedTca as evaluate5acaTca,
  normalizeArchivedTcaScenario as normalize5acaTca,
} from './archives/tca-5aca7d.mjs'
import {
  evaluateArchivedTca as evaluateA906Tca,
  normalizeArchivedTcaScenario as normalizeA906Tca,
} from './archives/tca-a9065b.mjs'
import { TCA_ENGINE_ARTIFACT_HASH } from '@/application/tca/engine-artifact'
import { TCA_ENGINE_VERSION, TCA_POLICY_VERSION } from '@/application/tca/documents'
import { evaluateTca, normalizeTcaScenario } from '@/application/tca/evaluate-tca'
import { PlatformError } from '@/application/platform/platform-errors'
import type { Hasher } from '@/application/ports/hasher'
import { evaluateArchivedTca, normalizeArchivedTcaScenario } from './archives/tca-a57e3c.mjs'
import {
  evaluateArchivedTca as evaluate95feTca,
  normalizeArchivedTcaScenario as normalize95feTca,
} from './archives/tca-95fe79.mjs'

import {
  evaluateArchivedTca as evaluate979Tca,
  normalizeArchivedTcaScenario as normalize979Tca,
} from './archives/tca-979377.mjs'
import {
  evaluateArchivedTca as evaluate953Tca,
  normalizeArchivedTcaScenario as normalize953Tca,
} from './archives/tca-953320.mjs'
import {
  evaluateArchivedTca as evaluate11aTca,
  normalizeArchivedTcaScenario as normalize11aTca,
} from './archives/tca-11a0b9.mjs'
import {
  evaluateArchivedTca as evaluate63Tca,
  normalizeArchivedTcaScenario as normalize63Tca,
} from './archives/tca-63f660.mjs'

export const ARCHIVED_63_TCA_ARTIFACT_HASH =
  '63f660212a7cc4428d640dd9a96fc3da4acea8a60efa371f79df1caa59f781e3'
export const ARCHIVED_11A_TCA_ARTIFACT_HASH =
  '11a0b9c3f12b5b933bebd5461c3963c303c916ad171d5647a34379576b40f42b'
export const ARCHIVED_A906_TCA_ARTIFACT_HASH =
  'a9065b954d6d256d6a8f87edf749da0d70d6f1652f275ce8dc10c659c7050e9c'

export const ARCHIVED_953_TCA_ARTIFACT_HASH =
  '953320efdaa5d103627c2935ffcf7110e483638a797f27ee76b7cbb4bede1441'

export const ARCHIVED_979_TCA_ARTIFACT_HASH =
  '97937767c6163a749f9a8df19c634ee4bf4d578e9e3526f9952373a02c8874ed'

export const ARCHIVED_TCA_ARTIFACT_HASH =
  'a57e3c1473717a42e4fb4e4ff3adcac48d598530960df32ed2523a3f136146c1'
export const ARCHIVED_95FE_TCA_ARTIFACT_HASH =
  '95fe799e6dd1df97f220770cea85ada3b581120b59c059346b5ce0127b5a7968'
export const KNOWN_TCA_ARTIFACT_HASHES = [
  '449971f17ad5ec5757bea2ec0a7404999e00e5f1436cc4a696f0e832bdc27447',
  '44ec57a65310b69275d2d4c41b47585677b7ae17ff213bdba27b0a20331fd050',
  'b376610380b918c5be8a91f334d9fad9d9cce5e24dcc409c1534e644b2156ac8',
  'c613be657d102d873a4a080caa21adfda831a82f3627e0df09d0168ea0aef48f',
  'e2b887b09c54fe6b3ace2cfcc1fbff32588d161740f7054df4046612ff924ff5',
  '5aca7d3702b53dcf11930e7772e6a44d83ebccd0d51c4f153fd90ba3dec9d786',
  ARCHIVED_A906_TCA_ARTIFACT_HASH,
  TCA_ENGINE_ARTIFACT_HASH,
  ARCHIVED_TCA_ARTIFACT_HASH,
  ARCHIVED_95FE_TCA_ARTIFACT_HASH,
  ARCHIVED_979_TCA_ARTIFACT_HASH,
  ARCHIVED_953_TCA_ARTIFACT_HASH,
  ARCHIVED_11A_TCA_ARTIFACT_HASH,
  ARCHIVED_63_TCA_ARTIFACT_HASH,
] as const

/** 보관된 정확 버전만 선택한다. 파일 경로나 임의 모듈을 요청값에서 해석하지 않는다. */
function engine(artifactHash: string | undefined) {
  if (artifactHash === '449971f17ad5ec5757bea2ec0a7404999e00e5f1436cc4a696f0e832bdc27447')
    return { evaluate: evaluate449971Tca, normalize: normalize449971Tca }
  if (artifactHash === '44ec57a65310b69275d2d4c41b47585677b7ae17ff213bdba27b0a20331fd050')
    return { evaluate: evaluate44Tca, normalize: normalize44Tca }
  if (artifactHash === 'b376610380b918c5be8a91f334d9fad9d9cce5e24dcc409c1534e644b2156ac8')
    return { evaluate: evaluateB376Tca, normalize: normalizeB376Tca }
  if (artifactHash === 'c613be657d102d873a4a080caa21adfda831a82f3627e0df09d0168ea0aef48f')
    return { evaluate: evaluateC613Tca, normalize: normalizeC613Tca }
  if (artifactHash === 'e2b887b09c54fe6b3ace2cfcc1fbff32588d161740f7054df4046612ff924ff5')
    return { evaluate: evaluateE2bTca, normalize: normalizeE2bTca }
  if (artifactHash === '5aca7d3702b53dcf11930e7772e6a44d83ebccd0d51c4f153fd90ba3dec9d786')
    return { evaluate: evaluate5acaTca, normalize: normalize5acaTca }
  if (artifactHash === ARCHIVED_A906_TCA_ARTIFACT_HASH)
    return { evaluate: evaluateA906Tca, normalize: normalizeA906Tca }
  if (artifactHash === undefined || artifactHash === ARCHIVED_TCA_ARTIFACT_HASH)
    return { evaluate: evaluateArchivedTca, normalize: normalizeArchivedTcaScenario }
  if (artifactHash === ARCHIVED_95FE_TCA_ARTIFACT_HASH)
    return { evaluate: evaluate95feTca, normalize: normalize95feTca }
  if (artifactHash === ARCHIVED_979_TCA_ARTIFACT_HASH)
    return { evaluate: evaluate979Tca, normalize: normalize979Tca }
  if (artifactHash === ARCHIVED_63_TCA_ARTIFACT_HASH)
    return { evaluate: evaluate63Tca, normalize: normalize63Tca }
  if (artifactHash === TCA_ENGINE_ARTIFACT_HASH)
    return { evaluate: evaluateTca, normalize: normalizeTcaScenario }
  if (artifactHash === ARCHIVED_953_TCA_ARTIFACT_HASH)
    return { evaluate: evaluate953Tca, normalize: normalize953Tca }
  if (artifactHash === ARCHIVED_11A_TCA_ARTIFACT_HASH)
    return { evaluate: evaluate11aTca, normalize: normalize11aTca }
  throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
}

export function normalizeScenarioForTcaArtifact(
  artifactHash: string | undefined,
  scenario: Parameters<typeof normalizeTcaScenario>[0],
) {
  return engine(artifactHash).normalize(scenario)
}

export async function reproduceTcaForArtifact(
  identity: {
    readonly version: number
    readonly engineVersion: string
    readonly policyVersion: string
    readonly engineArtifactHash?: string
  },
  input: Parameters<typeof evaluateTca>[0],
  hasher: Hasher,
) {
  if (
    identity.version !== 3 ||
    identity.engineVersion !== TCA_ENGINE_VERSION ||
    identity.policyVersion !== TCA_POLICY_VERSION
  )
    throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
  const selected = engine(identity.engineArtifactHash)
  try {
    return await selected.evaluate(input, hasher)
  } catch (error) {
    if (error instanceof PlatformError) throw error
    // 독립 보관 엔진의 예외 클래스를 현재 HTTP 경계에 그대로 전달하지 않는다.
    throw new PlatformError('INTEGRITY_VIOLATION')
  }
}
