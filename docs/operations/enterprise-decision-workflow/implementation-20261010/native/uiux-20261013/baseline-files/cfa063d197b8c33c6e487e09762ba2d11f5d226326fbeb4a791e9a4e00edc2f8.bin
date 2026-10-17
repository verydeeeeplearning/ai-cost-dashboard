import { useId } from 'react'
import type { HardwareTippingPointDto, TippingPointDto } from '@/application/dtos/decision-summary'
import { COPY } from '@/presentation/copy'
import { hardwareTippingText, tippingPointText } from '@/presentation/view-models/tipping-text'
import styles from './summary-card.module.css'

interface TippingPointCardProps {
  readonly tippingPoint?: TippingPointDto
  /** 하드웨어 대안별 전환 조건이다. 하드웨어 대안이 없으면, 비어 있다. */
  readonly hardware?: readonly HardwareTippingPointDto[]
  readonly optionName: (optionId: string) => string
  readonly periodLabel: (periodId: string) => string
}

/**
 * 자체 운영의 월 비용이 API보다 낮아지는 GPU 처리량과 현재 처리량 가정을 설명한다. 하드웨어 대안이 있으면, 대안마다
 * 측정 곡선 기준 충족 여부를 함께 표시한다.
 */
export function TippingPointCard({
  tippingPoint,
  hardware = [],
  optionName,
  periodLabel,
}: TippingPointCardProps) {
  const headingId = useId()
  const hardwareHeadingId = useId()
  const text =
    tippingPoint === undefined ? undefined : tippingPointText(tippingPoint, optionName, periodLabel)
  return (
    <section aria-labelledby={headingId} className={styles.card}>
      <h3 id={headingId} className={styles.label}>
        {COPY.tipping.title}
      </h3>
      {text === undefined ? (
        hardware.length === 0 && <p>{COPY.tipping.noOption}</p>
      ) : (
        <>
          <p className={styles.value}>{text.headline}</p>
          {text.details.map((detail) => (
            <p key={detail}>{detail}</p>
          ))}
        </>
      )}
      {hardware.length > 0 && (
        <div className={styles.subsection}>
          <h4 id={hardwareHeadingId} className={styles.label}>
            {COPY.tipping.hardware.title}
          </h4>
          <ul aria-labelledby={hardwareHeadingId} className={styles.list}>
            {hardware.map((item) => {
              const itemText = hardwareTippingText(item, optionName, periodLabel)
              return (
                <li key={item.optionId}>
                  <p className={styles.itemHeading}>
                    <strong>{itemText.name}</strong>
                    <span className={styles.status} data-status={item.status}>
                      {itemText.status}
                    </span>
                  </p>
                  {itemText.details.map((detail) => (
                    <p key={detail}>{detail}</p>
                  ))}
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </section>
  )
}
