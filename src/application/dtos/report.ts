import type { CalculationRecordDto } from '@/application/dtos/common'
import type { DecisionSummaryDto } from '@/application/dtos/decision-summary'
import type { MixViewDto } from '@/application/dtos/mix-view'
import type { ResultCurrencyDto } from '@/application/dtos/result-currency'
import type {
  ResultDecisionEvidenceDto,
  ResultHardwareOptionDto,
} from '@/application/dtos/result-document'
import type { ScenarioOverviewDto } from '@/application/dtos/scenario-overview'

// 결과 통화와 적용 환율은 JSON 결과 문서도 사용하므로, 별도 모듈에 두고, 기존 가져오기 경로를 유지한다.
export type { AppliedExchangeRateDto, ResultCurrencyDto } from '@/application/dtos/result-currency'

/**
 * 인쇄용 보고서와 JSON 내보내기의 읽기 모델이다. 한 번 준비한 시나리오로 시나리오 개요, 의사결정 요약, 업무별 조합을
 * 만들므로, 세 결과의 계산 실행 ID와 금액은 각 화면과 같다.
 */
export interface ReportDto {
  readonly record: CalculationRecordDto
  readonly currency: ResultCurrencyDto
  readonly overview: ScenarioOverviewDto
  readonly summary: DecisionSummaryDto
  readonly mix: MixViewDto
  /**
   * 하드웨어 대안의 측정 자료와 출처다. JSON 결과 문서와 같은 형식이므로, 인쇄용 보고서와 저장 보고서가 같은 규칙으로
   * 표시한다. 하드웨어 대안이 없으면, 없다.
   */
  readonly hardware?: readonly ResultHardwareOptionDto[]
  readonly decisionEvidence?: ResultDecisionEvidenceDto
}
