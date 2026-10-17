import type { SupplyChainComparisonDto } from './dtos/supply-chain-comparison'

/** 고정 결과의 직접 확인과 필수 제약을 모두 통과한 행만 기존 선택 사건에 연결합니다. */
export function supplyChainExecutionEligibleIds(
  result: SupplyChainComparisonDto,
): readonly string[] {
  return result.rows
    .filter(
      (row) =>
        row.executionEligible === true &&
        row.eligibility === 'eligible' &&
        row.capacity.length <= 1 &&
        (['quality', 'slo', 'capability', 'policy'] as const).every((condition) =>
          row.checks.some((check) => check.condition === condition && check.state === 'pass'),
        ) &&
        row.requiredConstraints.every((check) => !check.required || check.status === 'satisfied'),
    )
    .map((row) => row.alternativeRevisionId)
}
