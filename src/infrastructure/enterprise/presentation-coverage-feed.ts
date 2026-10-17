import 'server-only'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { SyntheticDecisionApplicationCoverageFeed } from '@/application/enterprise/ports/decision-application-coverages'
import type { DecisionApplicationCoverageFeedEntry } from '@/application/enterprise/dtos/decision-application-coverage'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  assertSameEnterpriseScope,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import { decisionApplicationCoverageSchema } from '@/infrastructure/persistence/decision-application-coverage-schema'

const entrySchema = decisionApplicationCoverageSchema.omit({
  id: true,
  schemaVersion: true,
  policyVersion: true,
  payloadHash: true,
  createdAt: true,
  createdBy: true,
})

/** 원문·fact에서 준비한 명시 입력만 전달합니다. 저장 결과의 계산이나 적용률 추정은 하지 않습니다. */
export function createPresentationCoverageFeed(
  input: EnterpriseScope & { readonly sessionId: string },
) {
  assertEnterpriseScope(input)
  assertEnterpriseUuid(input.sessionId, 'sessionId')
  if (input.dataMode !== 'demo') throw new PlatformError('FORBIDDEN')
  const entries = new Map<string, DecisionApplicationCoverageFeedEntry>()
  const publish = (feedId: string, raw: DecisionApplicationCoverageFeedEntry) => {
    if (!/^presentation-coverage:[a-f0-9]{64}$/.test(feedId))
      throw new PlatformError('MALFORMED_REQUEST')
    const entry = entrySchema.parse(raw)
    assertSameEnterpriseScope(input, entry)
    if (!entry.syntheticDependency) throw new PlatformError('DATA_MODE_MISMATCH')
    const previous = entries.get(feedId)
    if (previous && canonicalJson(previous) !== canonicalJson(entry))
      throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
    if (!previous && entries.size >= 60) throw new PlatformError('QUOTA_EXCEEDED')
    entries.set(feedId, structuredClone(entry))
  }
  const get: SyntheticDecisionApplicationCoverageFeed['get'] = async (scope, feedId) => {
    assertSameEnterpriseScope(input, scope)
    const entry = entries.get(feedId)
    if (!entry) throw new PlatformError('NOT_FOUND')
    return structuredClone(entry)
  }
  return { publish, get }
}
