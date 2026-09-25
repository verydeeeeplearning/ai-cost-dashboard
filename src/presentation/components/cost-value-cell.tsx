import type { CostValueDto } from '@/application/dtos/common'
import { COPY } from '@/presentation/copy'
import {
  costStatusLabel,
  formatMoney,
  formatMoneyFull,
  reasonText,
} from '@/presentation/view-models/format'
import styles from './cost-value-cell.module.css'

/** 상태마다 색 외에 다른 기호를 함께 표시한다. */
const STATUS_ICONS: Readonly<Record<CostValueDto['status'], string>> = {
  calculated: '$',
  unknown: '?',
  not_applicable: '–',
}

interface CostValueCellProps {
  readonly cost: CostValueDto
  /** 사유를 숨기고 상태만 표시한다. 사유는 제목(title)으로 제공한다. */
  readonly compact?: boolean
}

/** 비용 값을 상태에 맞게 표시한다. 미산정과 적용 불가는 금액 없이 사유와 함께 표시한다. */
export function CostValueCell({ cost, compact = false }: CostValueCellProps) {
  const icon = (
    <span className={styles.icon} data-icon aria-hidden="true">
      {STATUS_ICONS[cost.status]}
    </span>
  )
  if (cost.status === 'calculated') {
    return (
      <span className={styles.value} data-status={cost.status}>
        <span className={styles.amount} title={formatMoneyFull(cost.value)}>
          {formatMoney(cost.value)}
        </span>
      </span>
    )
  }
  const reason = reasonText(cost)
  const partial = cost.status === 'unknown' ? cost.knownPartial : undefined
  return (
    <span className={styles.value} data-status={cost.status}>
      <span className={styles.state}>
        {icon}
        <span title={compact ? reason : undefined}>{costStatusLabel(cost.status)}</span>
      </span>
      {compact ? null : <span className={styles.reason}>{reason}</span>}
      {partial === undefined || compact ? null : (
        <span className={styles.reason}>{COPY.knownPartial(formatMoney(partial))}</span>
      )}
    </span>
  )
}
