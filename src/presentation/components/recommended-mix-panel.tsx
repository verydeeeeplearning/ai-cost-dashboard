import { useId } from 'react'
import type { MoneyDto } from '@/application/dtos/common'
import type {
  RecommendedMixDto,
  SavingsOpportunityDto,
  SelectionChangeDto,
} from '@/application/dtos/decision-summary'
import { COPY } from '@/presentation/copy'
import { costStatusLabel, formatMagnitude, formatMoney } from '@/presentation/view-models/format'
import { Panel } from './dashboard-grid'
import styles from './recommended-mix-panel.module.css'
import summaryCard from './summary-card.module.css'

interface Names {
  readonly workloadName: (workloadId: string) => string
  readonly optionName: (optionId: string) => string
}

interface RecommendedMixPanelProps extends Names {
  readonly recommendedMix: RecommendedMixDto | undefined
  /** 비용 기간 표기다. 예를 들어 '1년차~3년차'다. */
  readonly rangeLabel: string
  /** 지정하지 않으면, 적용 버튼을 두지 않는다. */
  readonly onApply?: ((changes: readonly SelectionChangeDto[]) => void) | undefined
}

/**
 * 조건을 충족하는 최저 비용 조합과 선택 조합의 차이다. 선택 조합과 다른 업무를 목록으로 보여주고, 적용 버튼으로
 * 시나리오의 선택을 추천 조합으로 바꾼다. 선택 조합이 이미 최저 비용이면, 적용 버튼 대신 최저 비용임을 표시한다.
 */
export function RecommendedMixPanel({
  recommendedMix,
  rangeLabel,
  onApply,
  workloadName,
  optionName,
}: RecommendedMixPanelProps) {
  const headingId = useId()
  const copy = COPY.recommendedMix
  return (
    <Panel labelledBy={headingId}>
      <h3 id={headingId} className={summaryCard.label}>
        {copy.title}
      </h3>
      {recommendedMix === undefined ? (
        <p>{copy.none}</p>
      ) : (
        <>
          <p>{copy.description(rangeLabel)}</p>
          <div className={styles.totals}>
            <span className={summaryCard.value}>{formatMoney(recommendedMix.total)}</span>
            <span className={styles.difference} data-tone={toneOf(recommendedMix)}>
              {differenceText(recommendedMix)}
            </span>
          </div>
          {recommendedMix.changes.length === 0 ? (
            <p>{copy.alreadyLowest}</p>
          ) : (
            <>
              <ul className={styles.changes} aria-label={copy.changesLabel}>
                {recommendedMix.changes.map((change) => (
                  <li key={change.workloadId}>
                    {changeText(change, { workloadName, optionName })}
                  </li>
                ))}
              </ul>
              {onApply === undefined ? null : (
                <button
                  type="button"
                  className={styles.apply}
                  onClick={() => onApply(recommendedMix.changes)}
                >
                  {copy.apply}
                </button>
              )}
            </>
          )}
          {recommendedMix.method === 'coordinate' ? (
            <p className={styles.note}>{copy.coordinateNote}</p>
          ) : null}
        </>
      )}
    </Panel>
  )
}

interface SavingsOpportunityListProps extends Names {
  readonly recommendedMix: RecommendedMixDto | undefined
  readonly opportunities: readonly SavingsOpportunityDto[]
  readonly onApply?: ((changes: readonly SelectionChangeDto[]) => void) | undefined
}

/**
 * 금액 순 절감 기회 목록이다. 첫 행은 추천 조합 전체를 적용할 때의 감소액이고, 다음 행부터는 업무 1개의 대안만
 * 바꿨을 때의 감소액이다. 행마다 적용 버튼을 둔다.
 */
export function SavingsOpportunityList({
  recommendedMix,
  opportunities,
  onApply,
  workloadName,
  optionName,
}: SavingsOpportunityListProps) {
  const headingId = useId()
  const copy = COPY.recommendedMix
  const whole = duplicatesOpportunity(recommendedMix, opportunities)
    ? undefined
    : wholeReduction(recommendedMix)
  const rows = [
    ...(whole === undefined || recommendedMix === undefined
      ? []
      : [{ key: 'whole', text: copy.wholeRow, reduction: whole, changes: recommendedMix.changes }]),
    ...opportunities.map((item) => ({
      key: `${item.workloadId}:${item.toOptionId}`,
      text: changeText(item, { workloadName, optionName }),
      reduction: item.reduction,
      changes: [item],
    })),
  ]
  return (
    <Panel labelledBy={headingId}>
      <h3 id={headingId} className={summaryCard.label}>
        {copy.opportunitiesTitle}
      </h3>
      {rows.length === 0 ? (
        <p>{copy.noOpportunities}</p>
      ) : (
        <ol className={styles.opportunities} aria-label={copy.opportunitiesTitle}>
          {rows.map((row) => (
            <li key={row.key} className={styles.opportunity}>
              <span className={styles.opportunityText}>{row.text}</span>
              <span className={styles.reduction}>{copy.saved(formatMagnitude(row.reduction))}</span>
              {onApply === undefined ? null : (
                <button
                  type="button"
                  className={styles.rowApply}
                  aria-label={applyLabel(row.changes, { workloadName, optionName })}
                  onClick={() => onApply(row.changes)}
                >
                  {copy.applyRow}
                </button>
              )}
            </li>
          ))}
        </ol>
      )}
    </Panel>
  )
}

function changeText(change: SelectionChangeDto, names: Names): string {
  return COPY.recommendedMix.change(
    names.workloadName(change.workloadId),
    names.optionName(change.fromOptionId),
    names.optionName(change.toOptionId),
  )
}

function applyLabel(changes: readonly SelectionChangeDto[], names: Names): string {
  const [only] = changes
  return changes.length === 1 && only !== undefined
    ? COPY.recommendedMix.applyOne(
        names.workloadName(only.workloadId),
        names.optionName(only.toOptionId),
      )
    : COPY.recommendedMix.applyWhole
}

/**
 * 추천 조합이 업무 1개만 바꾸고, 같은 변경이 절감 기회 목록에 있으면, true다. 반환값이 true이면, 전체 적용 행과 같은
 * 변경의 절감 기회 행은 같은 선택을 적용하므로, 전체 적용 행을 표시하지 않는다.
 */
function duplicatesOpportunity(
  recommendedMix: RecommendedMixDto | undefined,
  opportunities: readonly SavingsOpportunityDto[],
): boolean {
  const [only, ...rest] = recommendedMix?.changes ?? []
  return (
    only !== undefined &&
    rest.length === 0 &&
    opportunities.some(
      (item) => item.workloadId === only.workloadId && item.toOptionId === only.toOptionId,
    )
  )
}

/** 추천 조합 전체의 감소액이다. 추천 조합이 선택 조합보다 저렴할 때만 있다. */
function wholeReduction(recommendedMix: RecommendedMixDto | undefined): MoneyDto | undefined {
  const difference = recommendedMix?.differenceFromSelected
  if (difference?.status !== 'calculated' || !difference.value.amount.startsWith('-')) {
    return undefined
  }
  return difference.value
}

/**
 * 결론 판에 두는 추천 조합 안내다. 추천 조합이 선택 조합과 다르고 더 낮을 때만 금액 차이와 함께, 결론과 필요 예산이
 * 선택 조합 기준임을 밝힌다. 따라서 승인자는 결론 금액과 추천 조합 금액의 관계를 한 문장으로 확인할 수 있다.
 */
export function recommendationNote(
  recommendedMix: RecommendedMixDto | undefined,
): string | undefined {
  if (recommendedMix === undefined || recommendedMix.changes.length === 0) return undefined
  const difference = recommendedMix.differenceFromSelected
  if (difference.status !== 'calculated' || Number(difference.value.amount) >= 0) return undefined
  return COPY.recommendedMix.reconcile(
    formatMoney(recommendedMix.total),
    formatMagnitude(difference.value),
  )
}

function differenceText(recommendedMix: RecommendedMixDto): string {
  const copy = COPY.recommendedMix
  const difference = recommendedMix.differenceFromSelected
  if (difference.status !== 'calculated') {
    return copy.differenceUnknown(costStatusLabel(difference.status))
  }
  const amount = Number(difference.value.amount)
  if (amount === 0) {
    return copy.same
  }
  return amount < 0
    ? copy.lower(formatMagnitude(difference.value))
    : copy.higher(formatMagnitude(difference.value))
}

function toneOf(recommendedMix: RecommendedMixDto): 'lower' | 'neutral' {
  return wholeReduction(recommendedMix) === undefined ? 'neutral' : 'lower'
}
