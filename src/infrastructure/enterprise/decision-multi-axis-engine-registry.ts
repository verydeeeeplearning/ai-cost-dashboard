import 'server-only'
import { evaluateArchivedDecisionMultiAxisSensitivity as evaluate184699 } from './archives/decision-multi-axis-184699.mjs'
import { PlatformError } from '@/application/platform/platform-errors'
import { DECISION_MULTI_AXIS_ENGINE_ARTIFACT_HASH } from '@/application/enterprise/decision-multi-axis-engine-artifact'
import { evaluateDecisionMultiAxisSensitivity } from '@/application/enterprise/use-cases/evaluate-decision-multi-axis-sensitivity'
import { evaluateArchivedDecisionMultiAxisSensitivity } from './archives/decision-multi-axis-26e4.mjs'
import { evaluateArchivedDecisionMultiAxisSensitivity as evaluateA64160 } from './archives/decision-multi-axis-a64160.mjs'

const archived26e4Hash = '26e483ad545bde266fd1681d8d289602f74b895d2cb2d90e49b815a75ec302d5'
const archivedA64160Hash = 'a64160e8dc4ea2a52a6bb18b2ff577688b4f824963d70b7f746284baa28c37a8'
const archived184699Hash = '184699cbe3c656042c3f07195c34a63c0da9575cfbe784a8b3dd0de3e1302ad5'
export function assertSupportedDecisionMultiAxisArtifact(hash: string) {
  if (
    hash !== archived26e4Hash &&
    hash !== archivedA64160Hash &&
    hash !== archived184699Hash &&
    hash !== DECISION_MULTI_AXIS_ENGINE_ARTIFACT_HASH
  )
    throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
}
/** 현재 권한은 호출자가 확인하며, 과거 원값은 당시 계산 원문으로 읽습니다. */
export function evaluateDecisionMultiAxisAtArtifact(
  hash: string,
  ...args: Parameters<typeof evaluateDecisionMultiAxisSensitivity>
) {
  assertSupportedDecisionMultiAxisArtifact(hash)
  if (hash === archived184699Hash) return evaluate184699(...args)
  if (hash === archivedA64160Hash) return evaluateA64160(...args)
  return hash === archived26e4Hash
    ? evaluateArchivedDecisionMultiAxisSensitivity(...args)
    : evaluateDecisionMultiAxisSensitivity(...args)
}
