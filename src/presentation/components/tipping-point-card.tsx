import { useId } from 'react'
import type { TippingPointDto } from '@/application/dtos/decision-summary'
import { COPY } from '@/presentation/copy'
import {
  costStatusLabel,
  formatMoney,
  formatTokens,
  reasonText,
} from '@/presentation/view-models/format'
import styles from './summary-card.module.css'

interface TippingPointCardProps {
  readonly tippingPoint?: TippingPointDto
  readonly optionName: (optionId: string) => string
  readonly periodLabel: (periodId: string) => string
}

/** 자체 운영의 월 비용이 API보다 낮아지는 GPU 처리량과 현재 처리량 가정을 설명한다. */
export function TippingPointCard({ tippingPoint, optionName, periodLabel }: TippingPointCardProps) {
  const headingId = useId()
  return (
    <section aria-labelledby={headingId} className={styles.card}>
      <h3 id={headingId} className={styles.label}>
        {COPY.tipping.title}
      </h3>
      {tippingPoint === undefined ? (
        <p>{COPY.tipping.noOption}</p>
      ) : (
        <TippingPointBody
          tippingPoint={tippingPoint}
          optionName={optionName}
          periodLabel={periodLabel}
        />
      )}
    </section>
  )
}

function TippingPointBody({
  tippingPoint,
  optionName,
  periodLabel,
}: Required<TippingPointCardProps>) {
  const { result, throughput } = tippingPoint
  const current = COPY.tipping.current(
    formatTokens(throughput.tokensPerGpuPerMonth),
    COPY.tipping.sources[throughput.source] ?? throughput.source,
  )
  if (result.status === 'found') {
    const threshold = formatTokens(result.tokensPerGpuPerMonth)
    return (
      <>
        <p className={styles.value}>{COPY.tipping.value(threshold)}</p>
        <p>
          {COPY.tipping.found(
            threshold,
            periodLabel(tippingPoint.periodId),
            formatTokens(tippingPoint.monthlyTokens),
            optionName(tippingPoint.selfHostOptionId),
            optionName(tippingPoint.apiOptionId),
          )}
        </p>
        <p>{current}</p>
        {throughput.curve === undefined ? null : <p>{COPY.crossoverText.curveScaled}</p>}
      </>
    )
  }
  return (
    <>
      <p className={styles.value}>{COPY.tipping.noneTitle}</p>
      <p>{notFoundText(result, tippingPoint.operatingCostPerMonth)}</p>
      <p>{current}</p>
    </>
  )
}

function notFoundText(
  result: Exclude<TippingPointDto['result'], { readonly status: 'found' }>,
  operatingCostPerMonth: TippingPointDto['operatingCostPerMonth'],
): string {
  if (result.status === 'unknown') {
    return COPY.tipping.unknown(reasonText(result))
  }
  switch (result.reasonCode) {
    case 'FIXED_COST_EXCEEDS':
      return COPY.tipping.FIXED_COST_EXCEEDS(
        operatingCostPerMonth.status === 'calculated'
          ? formatMoney(operatingCostPerMonth.value)
          : costStatusLabel(operatingCostPerMonth.status),
      )
    case 'MIN_CAPACITY_COST_EXCEEDS':
      return COPY.tipping.MIN_CAPACITY_COST_EXCEEDS
    default:
      return COPY.tipping.NOT_FOUND_IN_RANGE
  }
}
