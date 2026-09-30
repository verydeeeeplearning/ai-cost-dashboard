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
}

/** 결과 금액의 통화다. 표시 통화가 계산 통화와 같으면, 적용 환율이 없다. */
export interface ResultCurrencyDto {
  /** 금액을 계산한 기준정보 통화다. */
  readonly calculation: string
  /** 결과 금액을 표시한 통화다. */
  readonly display: string
  readonly exchangeRate?: AppliedExchangeRateDto
}
