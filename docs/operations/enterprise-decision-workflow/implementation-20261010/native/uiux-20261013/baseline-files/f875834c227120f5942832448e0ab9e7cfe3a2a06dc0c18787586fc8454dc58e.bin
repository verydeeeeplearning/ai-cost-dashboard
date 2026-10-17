import type { ExperimentsViewDto } from '@/application/dtos/experiments-view'
import { COPY } from '@/presentation/copy'
import type { CostValueDto } from '@/application/dtos/common'
import {
  isSynergy,
  type ExperimentEvidenceTarget,
} from '@/presentation/view-models/experiment-evidence'
import { effectAmountText, rateText, savingsOf } from '@/presentation/view-models/experiment-text'
import { CostValueCell } from './cost-value-cell'
import { EvidenceButton } from './evidence-button'
import styles from './experiment-totals.module.css'
import { DeltaValue, KpiTile, toneOf } from './kpi-strip'

interface ExperimentTotalsProps {
  readonly view: ExperimentsViewDto
  /** 누적 표기가 없는 기간 범위다. 예를 들어 '1년차~3년차'다. */
  readonly rangeLabel: string
  /** 지정하면 지표마다 금액의 근거 보기 버튼을 둔다. 계산하지 않은 지표에는 두지 않는다. */
  readonly onShowEvidence?: ((target: ExperimentEvidenceTarget) => void) | undefined
}

/**
 * 비용 절감 실험 화면 맨 위의 지표 4개다. 기준 시나리오의 누적 비용, 모든 실험을 함께 적용한 누적 비용, 결합 차이,
 * 실험 간 중복 효과를 요약 화면의 핵심 지표와 같은 모양으로 보여준다. 계산한 실험이 없으면 결합 결과 대신 안내를 표시하고,
 * 결합 절감액과 실험 간 중복 효과는 계산 전으로 표시한다. 실험 간 중복 효과는 실험이 두 개 이상일 때만 계산한다.
 */
export function ExperimentTotals({ view, rangeLabel, onShowEvidence }: ExperimentTotalsProps) {
  const copy = COPY.experimentsPage
  const evidenceCopy = COPY.experimentEvidence
  const { combined } = view
  const none = <span className={styles.missing}>{copy.none}</span>
  const pending = <span className={styles.missing}>{copy.pending}</span>
  // 실험 간 중복 효과가 음수이면 결합 절감액이 실험별 차이 합계의 절감액보다 크다. 이때는 상승 효과로 이름을 바꾼다.
  const synergy = isSynergy(combined)
  const overlapCalculated = combined !== undefined && combined.kinds.length >= 2
  const evidence = (target: ExperimentEvidenceTarget, label: string, shown = true) =>
    onShowEvidence === undefined || !shown ? null : (
      <EvidenceButton key={label} label={label} onClick={() => onShowEvidence(target)} />
    )
  return (
    <section aria-label={copy.totals} className={styles.strip} data-layout-row>
      <KpiTile
        label={copy.base}
        value={<CostValueCell cost={view.base.cumulative} compact />}
        note={copy.baseNote(rangeLabel)}
        actions={[evidence('base', evidenceCopy.baseButton)]}
      />
      <KpiTile
        label={copy.combined}
        value={combined === undefined ? none : <CostValueCell cost={combined.cumulative} compact />}
        note={
          combined === undefined ? copy.noneNote : copy.combinedNote(String(combined.kinds.length))
        }
        actions={[evidence('combined', evidenceCopy.combinedButton, combined !== undefined)]}
      />
      <KpiTile
        label={copy.difference}
        value={combined === undefined ? pending : <DeltaValue cost={combined.difference} />}
        tone={combined === undefined ? 'neutral' : toneOf(combined.difference)}
        note={
          combined === undefined
            ? copy.noneNote
            : copy.differenceNote(rateText(combined.changeRate))
        }
        actions={[evidence('difference', evidenceCopy.differenceButton, combined !== undefined)]}
      />
      <KpiTile
        label={synergy ? copy.synergy : copy.overlap}
        value={
          overlapCalculated ? (
            <CostValueCell cost={magnitudeOf(combined.overlap)} compact />
          ) : (
            pending
          )
        }
        note={
          overlapCalculated
            ? copy.overlapNote(
                effectAmountText(combined.sumOfIndividual),
                effectAmountText(combined.difference),
              )
            : copy.overlapNone
        }
        actions={[
          evidence(
            'overlap',
            synergy ? evidenceCopy.synergyButton : evidenceCopy.overlapButton,
            overlapCalculated,
          ),
        ]}
      />
    </section>
  )
}

/** 금액의 크기다. 음수 금액은 부호를 바꾼다. 산정하지 못한 값은 그대로 둔다. */
function magnitudeOf(cost: CostValueDto): CostValueDto {
  return cost.status === 'calculated' && Number(cost.value.amount) < 0
    ? { status: 'calculated', value: savingsOf(cost.value) }
    : cost
}
