import type { DecisionFact } from './decision-fact'

/** 원천의 부분 관측 표시를 숫자나 배치 종료로 덮어쓰지 않습니다. */
export function syntheticQualityPopulationComplete(
  completeness: DecisionFact['completeness'],
  data: Pick<
    Extract<DecisionFact, { kind: 'outcome' }>['data'],
    'sampleMethod' | 'populationCount' | 'eligibleCount' | 'missingCount' | 'jointPassedCount'
  >,
  expectedPopulationCount: string,
): boolean {
  return (
    completeness === 'complete' &&
    data.sampleMethod === 'full_population' &&
    data.populationCount === expectedPopulationCount &&
    data.eligibleCount === expectedPopulationCount &&
    data.missingCount === '0' &&
    data.jointPassedCount !== null
  )
}
