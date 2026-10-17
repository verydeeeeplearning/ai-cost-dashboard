const kstOffset = 9 * 60 * 60 * 1000
const invalidTime = () => new Error('서울 시간의 날짜와 시각을 확인하세요.')
/** 이번 홈은 KST(UTC+9) 입력만 지원합니다. 원천의 숫자나 우선순위를 계산하지 않습니다. */
export function homeDateTimeInput(instant: string): string {
  const utc = Date.parse(instant)
  if (!Number.isFinite(utc)) throw invalidTime()
  const value = new Date(utc + kstOffset).toISOString().slice(0, 23)
  return value.endsWith('.000') ? value.slice(0, 19) : value
}
export function homeDateTimeInstant(local: string): string | null {
  if (!local) return null
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{3})?)?$/.test(local)) throw invalidTime()
  const seconds = local.length === 16 ? `${local}:00` : local
  const normalized = seconds.length === 19 ? `${seconds}.000` : seconds
  const instant = Date.parse(`${normalized}+09:00`)
  if (
    !Number.isFinite(instant) ||
    new Date(instant + kstOffset).toISOString().slice(0, 23) !== normalized
  )
    throw invalidTime()
  return new Date(instant).toISOString()
}
