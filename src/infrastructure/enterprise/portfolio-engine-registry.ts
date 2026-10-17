import 'server-only'
import { evaluateArchivedPortfolioReview as evaluateEb4e4c } from './archives/enterprise-portfolio-eb4e4c.mjs'
import type { Hasher } from '@/application/ports/hasher'
import type {
  EvaluatePortfolioInput,
  PortfolioEvaluationDocument,
} from '@/application/enterprise/dtos/portfolio-evaluation'
import { PlatformError } from '@/application/platform/platform-errors'
import { PORTFOLIO_ENGINE_ARTIFACT_HASH } from '@/application/enterprise/portfolio-engine-artifact'
import { evaluatePortfolioReview } from '@/application/enterprise/use-cases/evaluate-portfolio'
import { evaluateArchivedPortfolioReview as evaluateV1 } from './archives/enterprise-portfolio-v1.mjs'
import { evaluateArchivedPortfolioReview as evaluateE5787 } from './archives/enterprise-portfolio-e5787.mjs'
import { evaluateArchivedPortfolioReview as evaluateBc4e16 } from './archives/enterprise-portfolio-bc4e16.mjs'

const archivedE5787Hash = 'e5787ac1f7995ee00a66dc0f06d98aaa21d11931fbb7b88bbea3636179dc4293'
const archivedBc4e16Hash = 'bc4e160fdf0b298367897cedd00c1d2a91beec2c84671051dcdf55dacfe16fbe'
const archivedEb4e4cHash = 'eb4e4c67d68242c63dc74fbdf462048a466326b6c0e594d82d77c6f81a962fe2'

/** 현재 접근은 호출자가 확인하고, 계산은 저장된 정확한 아티팩트로 재현합니다. */
export function evaluatePortfolioAtArtifact(
  document: PortfolioEvaluationDocument,
  input: EvaluatePortfolioInput,
  hasher: Hasher,
) {
  if (document.format !== 'ai-cost-dashboard/portfolio-evaluation')
    throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
  if (document.version === 1 && document.engineVersion === 'enterprise-portfolio-1.0.0')
    return evaluateV1(input, hasher)
  if (document.version !== 2 || document.engineVersion !== 'enterprise-portfolio-2.0.0')
    throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
  if (document.engineArtifactHash === archivedEb4e4cHash) return evaluateEb4e4c(input, hasher)
  if (document.engineArtifactHash === archivedBc4e16Hash) return evaluateBc4e16(input, hasher)
  if (document.engineArtifactHash === archivedE5787Hash) return evaluateE5787(input, hasher)
  if (document.engineArtifactHash === PORTFOLIO_ENGINE_ARTIFACT_HASH)
    return evaluatePortfolioReview(input, hasher)
  throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
}
