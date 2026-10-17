import type { SupplyChainComparisonDto } from '@/application/enterprise/dtos/supply-chain-comparison'

/** 같은 projection의 서버 판정을 계산하지 않고 표시할 근거를 분류합니다. */
export function buildSupplyChainDecisionSummary(
  dto: Pick<SupplyChainComparisonDto, 'projectionHash' | 'rows' | 'selectionRecommended'>,
) {
  return {
    projectionHash: dto.projectionHash,
    selectionRecommended: dto.selectionRecommended,
    items: dto.rows.map((source) => ({
      source,
      failedChecks: source.checks.filter((check) => check.state === 'fail'),
      unknownChecks: source.checks.filter((check) => check.state === 'unknown'),
      violatedConstraints: source.requiredConstraints.filter(
        (constraint) => constraint.required && constraint.status === 'violated',
      ),
      undeterminedConstraints: source.requiredConstraints.filter(
        (constraint) => constraint.required && constraint.status === 'undetermined',
      ),
      missingEvidence: source.missingEvidence,
    })),
  }
}
