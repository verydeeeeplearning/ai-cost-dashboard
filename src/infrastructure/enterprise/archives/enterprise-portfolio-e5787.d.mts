import type { Hasher } from '@/application/ports/hasher'
import type {
  EvaluatePortfolioInput,
  CurrentPortfolioEvaluationDocument,
} from '@/application/enterprise/dtos/portfolio-evaluation'
export function evaluateArchivedPortfolioReview(
  input: EvaluatePortfolioInput,
  hasher: Hasher,
): Promise<CurrentPortfolioEvaluationDocument>
