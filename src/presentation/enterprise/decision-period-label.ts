/** 고정 기간의 실제 시각을 표시 시간대에 맞춰 보여주며 종료 경계는 제외합니다. */
export function decisionPeriodLabel(period: {
  readonly start: string
  readonly end: string
  readonly timeZone: string
}): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: period.timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  })
  const instant = (value: string) => {
    const date = new Date(value)
    const parts = formatter.formatToParts(date)
    const part = (type: Intl.DateTimeFormatPartTypes) =>
      parts.find((item) => item.type === type)!.value
    const seconds = part('second'),
      milliseconds = date.getUTCMilliseconds()
    const precision =
      seconds !== '00' || milliseconds !== 0
        ? `:${seconds}${milliseconds ? `.${String(milliseconds).padStart(3, '0')}` : ''}`
        : ''
    return `${part('year')}-${part('month')}-${part('day')} ${part('hour')}:${part('minute')}${precision}`
  }
  return `${instant(period.start)} ~ ${instant(period.end)} · ${period.timeZone} · 종료 제외`
}
