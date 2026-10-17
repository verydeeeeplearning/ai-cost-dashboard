import type { CostValueDto } from '@/application/dtos/common'
import type { AssumptionDto } from '@/application/dtos/decision-summary'
import { COPY } from '@/presentation/copy'
import { costStatusLabel, formatMoney } from '@/presentation/view-models/format'
import styles from './sensitivity-chart.module.css'

interface SensitivityChartProps {
  readonly assumptions: readonly AssumptionDto[]
  /** 기준 가정의 선택 조합 누적 금액이다. 막대의 기준선이다. */
  readonly base: CostValueDto
  /** 조합 금액의 주어다. 지정하지 않으면 '선택 조합'을 사용한다. 요약 화면은 추천 조합 기준이면 '추천 조합'을 지정한다. */
  readonly subject?: string
}

/**
 * 가정별 영향 차트다. 가정마다 낮음 값과 높음 값을 적용한 누적 금액을 기준 금액의 양쪽 막대로 그리고,
 * 변화 폭이 큰 가정부터 나열한다. 금액이 미산정인 가정은 막대 대신 미산정으로 표시하고 마지막에 둔다.
 */
export function SensitivityChart({ assumptions, base, subject }: SensitivityChartProps) {
  const copy = COPY.sensitivity
  const sorted = sortBySwing(assumptions)
  const scale = scaleOf(sorted, base)
  return (
    <figure className={styles.figure}>
      <figcaption className={styles.caption}>
        <h3 className={styles.title}>{copy.title}</h3>
        <ul aria-label={COPY.chart.legend} className={styles.legend}>
          <li>
            <span className={styles.swatch} data-legend="low" aria-hidden="true" />
            {copy.low}
          </li>
          <li>
            <span className={styles.swatch} data-legend="high" aria-hidden="true" />
            {copy.high}
          </li>
          <li>
            <span className={styles.baseSwatch} aria-hidden="true" />
            {copy.base}
          </li>
        </ul>
      </figcaption>
      <p className={styles.note}>{copy.note(subject)}</p>
      {sorted.length === 0 ? (
        <p className={styles.note}>{COPY.assumptions.empty}</p>
      ) : (
        <ul aria-label={copy.title} className={styles.rows}>
          {sorted.map((assumption) => (
            <Row key={assumption.assumptionId} assumption={assumption} base={base} scale={scale} />
          ))}
        </ul>
      )}
    </figure>
  )
}

type Scale = (amount: number) => number

function Row({
  assumption,
  base,
  scale,
}: {
  readonly assumption: AssumptionDto
  readonly base: CostValueDto
  readonly scale: Scale | undefined
}) {
  const copy = COPY.sensitivity
  const low = amountOf(assumption.low.total)
  const high = amountOf(assumption.high.total)
  const center = amountOf(base)
  const drawable =
    scale !== undefined && low !== undefined && high !== undefined && center !== undefined
  return (
    <li className={styles.row}>
      <div className={styles.head}>
        <h4 className={styles.name}>{assumption.label}</h4>
        {assumption.changesDecision ? (
          <span className={styles.flag}>{copy.changesDecision}</span>
        ) : null}
      </div>
      <div className={styles.track} aria-hidden="true">
        {drawable ? (
          <>
            <span className={styles.bar} data-side="low" style={span(scale, center, low)} />
            <span className={styles.bar} data-side="high" style={span(scale, center, high)} />
            <span className={styles.baseLine} style={{ left: percent(scale(center)) }} />
          </>
        ) : (
          <span className={styles.unknown}>{copy.unknown}</span>
        )}
      </div>
      <p className={styles.values}>
        {copy.lowValue(costText(assumption.low.total))} ·{' '}
        {copy.highValue(costText(assumption.high.total))} · {copy.swing(costText(assumption.swing))}
      </p>
    </li>
  )
}

/** 변화 폭이 큰 순서로 정렬한다. 변화 폭이 미산정인 가정은 원래 순서대로 마지막에 둔다. */
function sortBySwing(assumptions: readonly AssumptionDto[]): AssumptionDto[] {
  return assumptions.toSorted((left, right) => {
    const a = amountOf(left.swing)
    const b = amountOf(right.swing)
    if (a === undefined || b === undefined) {
      return (a === undefined ? 1 : 0) - (b === undefined ? 1 : 0)
    }
    return b - a
  })
}

/** 모든 산정 금액을 덮는 축이다. 금액이 하나도 없으면 축이 없다. */
function scaleOf(assumptions: readonly AssumptionDto[], base: CostValueDto): Scale | undefined {
  const amounts = [
    amountOf(base),
    ...assumptions.flatMap((item) => [amountOf(item.low.total), amountOf(item.high.total)]),
  ].filter((amount): amount is number => amount !== undefined)
  if (amounts.length === 0) {
    return undefined
  }
  const min = Math.min(...amounts)
  const range = Math.max(...amounts) - min
  return (amount) => (range === 0 ? 50 : ((amount - min) / range) * 100)
}

function span(scale: Scale, from: number, to: number) {
  const start = scale(Math.min(from, to))
  return { left: percent(start), width: percent(scale(Math.max(from, to)) - start) }
}

function percent(value: number): string {
  return `${Number(value.toFixed(3))}%`
}

function amountOf(cost: CostValueDto): number | undefined {
  return cost.status === 'calculated' ? Number(cost.value.amount) : undefined
}

function costText(cost: CostValueDto): string {
  return cost.status === 'calculated' ? formatMoney(cost.value) : costStatusLabel(cost.status)
}
