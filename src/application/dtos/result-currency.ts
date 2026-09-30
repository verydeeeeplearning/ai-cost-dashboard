/** 결과 금액에 적용한 환율이다. value는 계산 통화 1단위당 표시 통화 금액이다. */
export interface AppliedExchangeRateDto {
  readonly value: string
  /** 환율 단위다. 예를 들어 'KRW/USD'는 1달러당 원화 금액이다. */
  readonly unit: string
  /** 사용자가 입력한 환율이면, true이고, 기준정보 환율이면, false다. */
  readonly userInput: boolean
  /** 기준정보 환율이다. 사용자가 환율을 입력해도, 입력 환율과 기준정보 환율을 비교할 수 있도록 기록한다. */
  readonly reference: {
    readonly value: string
    readonly asOf: string
    readonly sourceRef: string
  }
  /**
   * 형식 5에서 선택한 환율 개정이다(2C 6-2). 선택하지 않았으면 속성이 없다. 값(value)은 이 개정의 값이고, 기준일은
   * 제공자의 기준일이다.
   */
  readonly selected?: {
    readonly revisionId: string
    readonly asOf: string
    readonly provider: string
    readonly sourceRef: string
  }
}

/** 결과 금액의 통화다. 표시 통화가 계산 통화와 같으면, 적용 환율이 없다. */
export interface ResultCurrencyDto {
  /** 금액을 계산한 기준정보 통화다. */
  readonly calculation: string
  /** 결과 금액을 표시한 통화다. */
  readonly display: string
  readonly exchangeRate?: AppliedExchangeRateDto
}
