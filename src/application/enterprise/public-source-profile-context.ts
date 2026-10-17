import { canonicalJson } from '@/application/mappers/canonical-json'
import type { PublicSourceProfileContext } from './ports/public-source-profiles'
export function publicSourceProfileBoundary(input: Omit<PublicSourceProfileContext, 'serviceId'>) {
  return canonicalJson({
    caseId: input.caseId,
    evaluationRunId: input.evaluationRunId,
    evaluationFingerprint: input.evaluationFingerprint,
    alternativeRevisionId: input.alternativeRevisionId,
  })
}
