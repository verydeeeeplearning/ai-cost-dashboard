import { useId } from 'react'
import type { TippingPointDto } from '@/application/dtos/decision-summary'
import { COPY } from '@/presentation/copy'
import { tippingPointText } from '@/presentation/view-models/tipping-text'
import styles from './summary-card.module.css'

interface TippingPointCardProps {
  readonly tippingPoint?: TippingPointDto
  readonly optionName: (optionId: string) => string
  readonly periodLabel: (periodId: string) => string
}

/** 자체 운영의 월 비용이 API보다 낮아지는 GPU 처리량과 현재 처리량 가정을 설명한다. */
export function TippingPointCard({ tippingPoint, optionName, periodLabel }: TippingPointCardProps) {
  const headingId = useId()
  const text =
    tippingPoint === undefined ? undefined : tippingPointText(tippingPoint, optionName, periodLabel)
  return (
    <section aria-labelledby={headingId} className={styles.card}>
      <h3 id={headingId} className={styles.label}>
        {COPY.tipping.title}
      </h3>
      {text === undefined ? (
        <p>{COPY.tipping.noOption}</p>
      ) : (
        <>
          <p className={styles.value}>{text.headline}</p>
          {text.details.map((detail) => (
            <p key={detail}>{detail}</p>
          ))}
        </>
      )}
    </section>
  )
}
