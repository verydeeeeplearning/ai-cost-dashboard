import type { CalculationRecordDto } from '@/application/dtos/common'
import type { DecisionSummaryDto } from '@/application/dtos/decision-summary'
import type { MixViewDto } from '@/application/dtos/mix-view'
import type { ScenarioOverviewDto } from '@/application/dtos/scenario-overview'

/** 결과 금액에 적용한 환율이다. value는 계산 통화 1단위당 표시 통화 금액이다. */
export interface AppliedExchangeRateDto {
  readonly value: string
  /** 환율 단위다. 예를 들어 'KRW/USD'는 1달러당 원화 금액이다. */
  readonly unit: string
  /** 사용자가 입력한 환율이면 true이고, 기준정보 환율이면 false다. */
  readonly userInput: boolean
  /** 기준정보 환율이다. 사용자가 환율을 입력해도 두 환율을 비교할 수 있도록 기록한다. */
  readonly reference: {
    readonly value: string
    readonly asOf: string
    readonly sourceRef: string
  }
}

/** 결과 금액의 통화다. 표시 통화가 계산 통화와 같으면 적용 환율이 없다. */
export interface ResultCurrencyDto {
  /** 금액을 계산한 기준정보 통화다. */
  readonly calculation: string
  /** 결과 금액을 표시한 통화다. */
  readonly display: string
  readonly exchangeRate?: AppliedExchangeRateDto
}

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
}
