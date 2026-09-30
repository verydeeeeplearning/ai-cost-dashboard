import type { CostComponent } from '@/domain/value-objects/cost-boundary'

export type { CostComponent }

/** 금액이다. amount는 10진 문자열이다. */
export interface MoneyDto {
  readonly amount: string
  readonly currency: string
  /** 환산 전 금액이다. 표시 통화로 환산한 금액에만 있으며, 입력 칸은 이 금액(입력 통화)을 사용한다. */
  readonly original?: MoneyDto
}

/** 비용 값의 상태다. 미산정과 적용 불가는 금액 없이 사유만 가진다. */
export type CostValueDto =
  | { readonly status: 'calculated'; readonly value: MoneyDto }
  | {
      readonly status: 'unknown'
      readonly reasonCode: string
      readonly missingFields: readonly string[]
      /** 확인된 구성 요소의 합계다. 합계 전체로 표시하지 않는다. */
      readonly knownPartial?: MoneyDto
    }
  | { readonly status: 'not_applicable'; readonly reasonCode: string }

export type RatioDto =
  | { readonly status: 'calculated'; readonly value: string }
  | { readonly status: 'unknown'; readonly reasonCode: string }
  | { readonly status: 'not_applicable'; readonly reasonCode: string }

export interface EvidenceInputDto {
  readonly name: string
  readonly value: string | null
  readonly unit?: string
  /** 원본 위치다. 워크북 셀 주소이거나 사용자 입력 표시(user-input)다. */
  readonly sourceRef?: string
}

/** 금액의 산출 근거다. 화면은 formulaId로 산식 설명을 연결한다. */
export interface EvidenceDto {
  readonly formulaId: string
  readonly inputs: readonly EvidenceInputDto[]
  readonly assumptions: readonly { readonly code: string; readonly value: string }[]
}

/** 계산 실행 기록이다. 같은 입력, 기준정보 릴리스, 엔진 버전은 같은 inputHash와 runId를 만든다. */
export interface CalculationRecordDto {
  readonly runId: string
  readonly releaseId: string
  readonly releaseTitle: string
  readonly priceAsOf: string
  readonly verification: 'unverified' | 'verified'
  readonly engineVersion: string
  readonly inputHash: string
  /**
   * 표시 통화 환산의 근거다. 적용 환율, 원본 위치, 환율 기준일을 기록한다. 결과 금액의 근거는 계산 통화로
   * 기록하므로, 환산 근거는 계산 기록에 한 번만 둔다. 환산하지 않으면 없다.
   */
  readonly conversion?: EvidenceDto
}

export interface PeriodDto {
  readonly periodId: string
  readonly label: string
  readonly months: string
}

export interface KnownIssueDto {
  readonly id: string
  readonly title: string
  readonly detail: string
  readonly refs: readonly string[]
}

/** 사용자가 바꾼 값의 근거에 원본 위치 대신 기록하는 표시다. */
export const USER_INPUT_SOURCE = 'user-input'

/**
 * 기준안의 이름 종류와 대안이다. closed_api_all은 Closed API 전면 사용, single_option은 한 대안의 전면 사용,
 * custom은 업무마다 지정한 기준안이다. 화면은 이름 종류와 대안으로 기준안 이름을 만든다.
 */
export interface BaselineDto {
  readonly kind: 'closed_api_all' | 'single_option' | 'custom'
  readonly optionIds: readonly string[]
}
