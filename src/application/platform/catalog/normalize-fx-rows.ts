import type { CandidateIssue } from '@/application/platform/ports/ingestion'
import type { FxRevisionPayload } from '@/application/platform/ports/fx-revisions'
import type { SourceFxRow } from '@/application/platform/ports/source-connector'
import { Decimal } from '@/domain/value-objects/decimal'

/** 공개 환율 출처가 제공하는 방향이다(D4). 1 USD당 KRW 금액만 참고 fx 개정으로 추가한다. */
const EXPECTED_FROM = 'USD'
const EXPECTED_TO = 'KRW'
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

export interface FxCandidate {
  readonly logicalKey: string
  readonly payload: FxRevisionPayload
  readonly issues: readonly CandidateIssue[]
  readonly rowLocation: string
}

const blocking = (code: string, field: string): CandidateIssue => ({
  code,
  severity: 'blocking',
  field,
})

/** 달력에 있는 날짜인지 확인한다. 예를 들어 2026-09-31은 거부한다. */
function isCalendarDate(text: string): boolean {
  if (!DATE_PATTERN.test(text)) return false
  const date = new Date(`${text}T00:00:00.000Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text
}

/** 양수 10진 표기이면 끝자리 0을 정리한 표기이고, 아니면 null이다. */
function positiveRateOf(text: string): string | null {
  try {
    const rate = Decimal.parse(text)
    return rate.isPositive() ? rate.toString() : null
  } catch {
    return null
  }
}

/**
 * 환율 출처의 행을 fx 후보로 정규화한다(UC28). 논리 키는 방향(fx:<기준>:<대상>)이고, 기준일과 값은 원문(payload)에
 * 기록하므로, 같은 기준일·값은 같은 내용 해시가 되고, 기준일이 같아도 값이 다르면(정정) 새 개정이 된다. 방향이 다르거나,
 * 값이 양수 10진 표기가 아니거나, 기준일이 수집일(today)보다 뒤이면 발행을 막는다. 같은 기준일에 서로 다른 값이
 * 있으면 어느 값이 맞는지 알 수 없으므로 모든 행을 막고, 같은 값의 반복은 1개만 남긴다.
 */
export function normalizeFxRows(
  rows: readonly SourceFxRow[],
  options: { readonly today: string },
): readonly FxCandidate[] {
  const candidates = rows.map((row): FxCandidate => {
    const rate = positiveRateOf(row.rate)
    const issues: CandidateIssue[] = []
    if (row.base !== EXPECTED_FROM || row.quote !== EXPECTED_TO)
      issues.push(blocking('FX_DIRECTION_UNEXPECTED', 'quote'))
    if (rate === null) issues.push(blocking('FX_RATE_INVALID', 'rate'))
    if (!isCalendarDate(row.date) || row.date > options.today)
      issues.push(blocking('FX_DATE_INVALID', 'date'))
    return {
      logicalKey: `fx:${row.base}:${row.quote}`,
      payload: {
        from: row.base,
        to: row.quote,
        rate: rate ?? row.rate,
        asOf: row.date,
        provider: row.provider,
      },
      issues,
      rowLocation: row.location,
    }
  })

  const keyOf = ({ logicalKey, payload }: FxCandidate) => `${logicalKey}@${payload.asOf}`
  const rates = new Map<string, Set<string>>()
  for (const candidate of candidates) {
    const seen = rates.get(keyOf(candidate)) ?? new Set<string>()
    seen.add(candidate.payload.rate)
    rates.set(keyOf(candidate), seen)
  }
  const kept = new Set<string>()
  const result: FxCandidate[] = []
  for (const candidate of candidates) {
    const key = keyOf(candidate)
    if ((rates.get(key)?.size ?? 0) > 1) {
      result.push({
        ...candidate,
        issues: [...candidate.issues, blocking('SOURCE_DUPLICATE_ROW', 'rate')],
      })
      continue
    }
    if (kept.has(key)) continue
    kept.add(key)
    result.push(candidate)
  }
  return result
}
