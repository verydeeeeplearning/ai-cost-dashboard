const DATE = /^\d{4}-\d{2}-\d{2}$/
const DAY_MS = 86_400_000

/**
 * 키 원문이나 이메일로 보이는 값이다. OpenAI(sk-, sk-proj-)와 Anthropic(sk-ant-) 키, 이메일 주소를 찾는다. 실적 행과 매핑
 * 차원이 같은 규칙으로 비밀 값을 거부한다.
 */
const SECRET_VALUE = /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{16,}|[^\s@]+@[^\s@]+\.[A-Za-z]{2,}/

export const looksLikeSecret = (text: string) => SECRET_VALUE.test(text)

/** 1970-01-01부터의 UTC 날짜 번호다. 실제로 있는 YYYY-MM-DD 날짜가 아니면 null이다. */
export function dayIndexOf(text: string): number | null {
  if (!DATE.test(text)) return null
  const time = Date.parse(`${text}T00:00:00.000Z`)
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== text) return null
  return time / DAY_MS
}

/** UTC 날짜 번호의 YYYY-MM-DD다. */
export const dateOfDayIndex = (index: number) => new Date(index * DAY_MS).toISOString().slice(0, 10)
