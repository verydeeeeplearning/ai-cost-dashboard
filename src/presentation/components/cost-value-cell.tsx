import type { CostValueDto, MoneyDto } from '@/application/dtos/common'
import { COPY } from '@/presentation/copy'
import {
  costStatusLabel,
  formatDelta,
  formatMoney,
  formatMoneyFull,
  reasonText,
} from '@/presentation/view-models/format'
import styles from './cost-value-cell.module.css'
import { StatusIcon, type StatusIconKind } from './status-icon'

/** 산정하지 못한 상태마다 색 외에 다른 기호를 함께 표시한다. 산정한 값은 금액 자체가 표시이므로 기호를 두지 않는다. */
const STATUS_ICONS: Readonly<
  Record<Exclude<CostValueDto['status'], 'calculated'>, StatusIconKind>
> = {
  unknown: 'unknown',
  not_applicable: 'na',
}

interface CostValueCellProps {
  readonly cost: CostValueDto
  /** 화면의 업무 문맥에 맞춘 설명이다. 고정 비용·사유 코드 자체는 변경하지 않는다. */
  readonly reasonLabel?: string
  /** 사유를 숨기고 상태만 표시한다. 사유는 제목(title)으로 제공한다. */
  readonly compact?: boolean
  /** 차이 금액으로 표시한다. 증가는 + 부호를 붙인다. */
  readonly signed?: boolean
}

/** 비용 값을 상태에 맞게 표시한다. 미산정과 적용 불가는 금액 없이 사유와 함께 표시한다. */
export function CostValueCell({
  cost,
  compact = false,
  signed = false,
  reasonLabel,
}: CostValueCellProps) {
  if (cost.status === 'calculated') {
    return (
      <span className={styles.value} data-status={cost.status}>
        <MoneyAmount money={cost.value} signed={signed} />
      </span>
    )
  }
  const icon = (
    <span className={styles.icon} data-icon={STATUS_ICONS[cost.status]} aria-hidden="true">
      <StatusIcon kind={STATUS_ICONS[cost.status]} />
    </span>
  )
  const reason = reasonLabel ?? reasonText(cost)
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

interface MoneyAmountProps {
  readonly money: MoneyDto
  /** 차이 금액으로 표시한다. 증가는 + 부호를 붙인다. */
  readonly signed?: boolean
}

/** 금액이다. 산정 값과 같은 모양으로 줄인 금액을 표시하고, 전체 금액을 제목(title)으로 제공한다. */
export function MoneyAmount({ money, signed = false }: MoneyAmountProps) {
  return (
    <span className={styles.amount} title={formatMoneyFull(money)}>
      {signed ? formatDelta(money) : formatMoney(money)}
    </span>
  )
}
