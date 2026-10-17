import type { SupplyChainEvaluationDocument } from '../dtos/supply-chain-evaluation'
import type { EnterpriseCostValueDto } from '../dtos/context'

const cost = (value: EnterpriseCostValueDto): string =>
  value.status === 'calculated'
    ? `${value.value.amount} ${value.value.currency}`
    : value.status === 'not_applicable'
      ? '적용하지 않음'
      : value.knownPartial
        ? `확인 부분합 ${value.knownPartial.amount} ${value.knownPartial.currency} · 전체 미확인`
        : '미확인'

/** 화면·CSV·인쇄는 고정 DTO 문자열을 공유하며 원가나 적격성을 다시 계산하지 않습니다. */
export function supplyChainReviewSummary(
  document: SupplyChainEvaluationDocument,
): readonly (readonly [string, string])[] {
  const result = document.result
  return [
    [
      '비용 기준',
      result.context.costBasis === 'period_cost'
        ? '기간 원가'
        : result.context.costBasis === 'cash'
          ? '현금'
          : result.context.costBasis,
    ],
    ...result.rows.flatMap((row): (readonly [string, string])[] => [
      [`${row.name} · 원가`, cost(row.cost)],
      [
        `${row.name} · 원가 범위`,
        row.costCoverage === 'full_tca'
          ? '전체 TCA'
          : row.costCoverage === 'direct_only'
            ? '직접비 참고'
            : '범위 미확인',
      ],
      [
        `${row.name} · 모집단`,
        row.resultBinding
          ? `${row.resultBinding.populationId} · ${row.resultBinding.target.cohortId}`
          : '미확인',
      ],
      [
        `${row.name} · 결과 단위`,
        row.resultBinding?.unit ?? row.providedCosts?.context.unit ?? '미확인',
      ],
      [`${row.name} · 평가 건수`, row.counts?.evaluated ?? '미확인'],
      [`${row.name} · 직접 joint 유효 결과`, row.counts?.jointPassed ?? '미확인'],
      [`${row.name} · 누락 건수`, row.counts?.missing ?? '미확인'],
      [
        `${row.name} · 유효 결과 단가`,
        row.unitCost
          ? `${row.unitCost.amount} ${row.unitCost.currency}/${row.unitCost.unit}`
          : '미확인',
      ],
      [`${row.name} · 품질 범위`, row.quality?.status === 'calculated' ? '측정 표본' : '미확인'],
      [`${row.name} · 필수 조건`, row.eligibility],
      [`${row.name} · 미확인 근거`, row.missingEvidence.join(', ') || '없음'],
    ]),
    ...(result.contractCash
      ? ([
          ['미래 현금 · 유지', cost(result.contractCash.futureCash.keep)],
          ['미래 현금 · 변경', cost(result.contractCash.futureCash.change)],
          ['미래 현금 · 차액', cost(result.contractCash.futureCash.incrementalOutflow)],
          [
            '기간 배분 원가 변화',
            result.contractCash.allocatedPeriodCostChange
              ? cost(result.contractCash.allocatedPeriodCostChange)
              : '미확인',
          ],
        ] as const)
      : []),
    [
      '선택·성과',
      '고정 비교는 선택·승인·실제 적용·실현 현금 절감이나 인과 ROI를 확인하지 않습니다.',
    ],
  ]
}
