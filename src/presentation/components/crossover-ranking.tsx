import type { CrossoverViewDto } from '@/application/dtos/crossover-view'
import { COPY } from '@/presentation/copy'
import { seriesColor } from '@/presentation/view-models/crossover-chart'
import { CostValueCell } from './cost-value-cell'
import styles from './crossover-ranking.module.css'

interface CrossoverRankingProps {
  readonly view: CrossoverViewDto
  readonly heading: string
  readonly optionName: (optionId: string) => string
  readonly onShowEvidence: (optionId: string) => void
}

/** 선택 사용량의 월 비용을 낮은 순으로 보여준다. 미산정 대안은 순위에서 빼고 사유와 함께 보여준다. */
export function CrossoverRanking({
  view,
  heading,
  optionName,
  onShowEvidence,
}: CrossoverRankingProps) {
  const copy = COPY.crossoverPage
  const costOf = (optionId: string) => view.costsAtUsage.find((item) => item.optionId === optionId)
  const entries = [
    ...view.ranking.ranked.map(({ optionId, rank }) => ({ optionId, rank })),
    ...view.ranking.excluded.map(({ optionId }) => ({ optionId, rank: undefined })),
  ]
  return (
    <div className={styles.ranking}>
      <p className={styles.heading}>{heading}</p>
      <ul aria-label={heading} className={styles.list}>
        {entries.map(({ optionId, rank }) => {
          const atUsage = costOf(optionId)
          const name = optionName(optionId)
          return (
            <li key={optionId} className={styles.item} data-lowest={rank === 1}>
              <span
                className={styles.swatch}
                style={{ background: seriesColor(view.series, optionId) }}
                aria-hidden="true"
              />
              <span className={styles.name}>
                {name}
                {rank === 1 ? <span className={styles.tag}>{copy.lowest}</span> : null}
                {rank === undefined ? (
                  <span className={styles.excluded}>{copy.excluded}</span>
                ) : null}
                {atUsage?.provisionedGpus === undefined ? null : (
                  <small>{copy.gpuCount(atUsage.provisionedGpus)}</small>
                )}
              </span>
              <span className={styles.cost}>
                {atUsage === undefined ? null : <CostValueCell cost={atUsage.cost} />}
              </span>
              <button
                type="button"
                className={styles.evidence}
                aria-label={copy.evidenceButton(name)}
                onClick={() => onShowEvidence(optionId)}
              >
                {COPY.matrix.evidenceButton}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
