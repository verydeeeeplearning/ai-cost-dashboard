import { Decimal } from './decimal'

// 단위 변환 상수를 이 파일에서만 정의한다.

/** 토큰 단가의 기준 수량이다. */
export const TOKENS_PER_MILLION = Decimal.fromInteger(1_000_000)

/** 시간 단가를 월 단가로 환산하는 고정 월 시간이다(365일 × 24시간 ÷ 12개월). */
export const HOURS_PER_MONTH = Decimal.fromInteger(730)

export const MONTHS_PER_YEAR = Decimal.fromInteger(12)

/** 초당 처리량을 시간당 처리량으로 환산한다. */
export const SECONDS_PER_HOUR = Decimal.fromInteger(3600)

export const MAX_DAYS_PER_MONTH = Decimal.fromInteger(31)
