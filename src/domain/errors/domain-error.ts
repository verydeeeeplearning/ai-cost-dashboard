export type DomainErrorCode =
  | 'INVALID_ARGUMENT'
  | 'INVALID_INPUT'
  | 'INVALID_DECIMAL'
  | 'DIVISION_BY_ZERO'
  | 'INVALID_CURRENCY'
  | 'CURRENCY_MISMATCH'
  | 'UNKNOWN_QUALITY_TIER'

/** Domain 규칙 위반을 나타내는 오류의 기반 클래스다. 화면 문구는 code로 연결한다. */
export class DomainError extends Error {
  readonly code: DomainErrorCode

  constructor(code: DomainErrorCode, message: string) {
    super(message)
    this.name = new.target.name
    this.code = code
  }
}

export class InvalidArgumentError extends DomainError {
  constructor(message: string) {
    super('INVALID_ARGUMENT', message)
  }
}

/** 사용자 입력이나 기준정보 값이 규칙을 벗어났음을 나타낸다. 화면은 field로 입력 항목을 찾는다. */
export class InvalidInputError extends DomainError {
  readonly field: string

  constructor(field: string, message: string) {
    super('INVALID_INPUT', message)
    this.field = field
  }
}

export class InvalidDecimalError extends DomainError {
  constructor(input: string) {
    super('INVALID_DECIMAL', `지원하지 않는 10진수 형식이다: '${input}'`)
  }
}

export class DivisionByZeroError extends DomainError {
  constructor() {
    super('DIVISION_BY_ZERO', '0으로 나눌 수 없다.')
  }
}

export class InvalidCurrencyError extends DomainError {
  constructor(currency: string) {
    super('INVALID_CURRENCY', `ISO 4217 형식이 아닌 통화 코드다: '${currency}'`)
  }
}

export class CurrencyMismatchError extends DomainError {
  constructor(left: string, right: string) {
    super('CURRENCY_MISMATCH', `통화가 다른 금액은 환산 없이 계산할 수 없다: ${left}, ${right}`)
  }
}

export class UnknownQualityTierError extends DomainError {
  constructor(value: string) {
    super('UNKNOWN_QUALITY_TIER', `정의되지 않은 품질 등급이다: '${value}'`)
  }
}
