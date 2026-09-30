'use client'

import { useId, useState } from 'react'
import type { FxRevisionDto, OrganizationFxDto } from '@/application/platform/dtos/exchange-rates'
import { COPY } from '@/presentation/copy'
import { platformScreenError } from '@/presentation/platform/platform-error'
import { compactDecimalText } from '@/presentation/view-models/decimal-text'
import { formatLocalDateTime, groupDigits } from '@/presentation/view-models/format'
import { isStaleFx } from '@/presentation/view-models/fx-selection'
import { PlatformTable } from './platform-table'
import styles from './organization-settings.module.css'

export interface ManualFxInput {
  readonly rate: string
  readonly asOf: string
  readonly reason: string
}

interface OrganizationExchangeRatesProps {
  readonly data: OrganizationFxDto
  /** 공개 ECB 개정이다. 조회에 실패했으면 null이다. */
  readonly publicItems: readonly FxRevisionDto[] | null
  /** 오늘 날짜(YYYY-MM-DD)다. */
  readonly today: string
  readonly onCreate: (input: ManualFxInput) => Promise<void>
  /** 현재 정책(expected)을 예상 값으로 전달해, 다른 관리자의 변경과 경쟁하면 서버가 거부하게 한다. */
  readonly onSetDefault: (expected: string | null, revisionId: string | null) => Promise<void>
}

const NONE = ''
const RATE = /^\d+(\.\d+)?$/
const DATE = /^\d{4}-\d{2}-\d{2}$/

/**
 * 조직 설정의 환율 탭이다(2C 6-4, Task 6.11). 조직의 기본 환율(새 견적의 기본값)을 공개 ECB 개정이나 조직 수동 기준으로
 * 정하고, 수동 기준을 사유와 함께 추가한다. 기본 환율을 바꿔도 저장한 견적과 승인한 예산의 적용 환율은 바뀌지 않는다.
 */
export function OrganizationExchangeRates({
  data,
  publicItems,
  today,
  onCreate,
  onSetDefault,
}: OrganizationExchangeRatesProps) {
  const copy = COPY.organizationSettings.exchangeRates
  const id = useId()
  const [chosen, setChosen] = useState(data.policy.revisionId ?? NONE)
  const [rate, setRate] = useState('')
  const [asOf, setAsOf] = useState('')
  const [reason, setReason] = useState('')
  const [errors, setErrors] = useState<readonly string[]>([])
  const [failure, setFailure] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  const rateText = (value: string) => copy.rate(groupDigits(value))
  const providerText = (provider: string) =>
    COPY.reportPage.currency.provider[provider as keyof typeof COPY.reportPage.currency.provider] ??
    provider
  const label = (item: FxRevisionDto) =>
    copy.option(
      providerText(item.provider),
      rateText(item.rate),
      item.asOf,
      isStaleFx(item.asOf, today),
    )
  const choices = [...(publicItems ?? []).filter(({ to }) => to === 'KRW'), ...data.items]
  const current = data.defaultRevision

  const run = async (work: () => Promise<void>) => {
    setPending(true)
    setFailure(null)
    try {
      await work()
    } catch (cause) {
      setFailure(platformScreenError(cause).message)
    } finally {
      setPending(false)
    }
  }

  const submit = () => {
    const value = compactDecimalText(rate)
    const found: string[] = []
    if (!RATE.test(value) || Number(value) <= 0) found.push(copy.invalidRate)
    if (!DATE.test(asOf) || asOf > today) found.push(copy.invalidDate(today))
    if (reason.trim() === '') found.push(copy.reasonRequired)
    setErrors(found)
    if (found.length > 0) return
    void run(async () => {
      await onCreate({ rate: value, asOf, reason: reason.trim() })
      setRate('')
      setAsOf('')
      setReason('')
    })
  }

  return (
    <>
      <h2>{copy.title}</h2>
      <p>{copy.scope}</p>
      <p>
        {current === null
          ? copy.noDefault
          : copy.currentDefault(label(current), current.stale ? copy.staleNote : '')}
      </p>
      {publicItems === null ? <p role="status">{copy.publicFailed}</p> : null}
      <div className={styles.form}>
        <label htmlFor={`${id}-default`}>{copy.defaultLabel}</label>
        <select
          id={`${id}-default`}
          value={chosen}
          onChange={(event) => setChosen(event.target.value)}
        >
          <option value={NONE}>{copy.none}</option>
          {choices.map((item) => (
            <option key={item.revisionId} value={item.revisionId}>
              {label(item)}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={pending || chosen === (data.policy.revisionId ?? NONE)}
          onClick={() =>
            void run(() => onSetDefault(data.policy.revisionId, chosen === NONE ? null : chosen))
          }
        >
          {copy.change}
        </button>
      </div>
      {failure === null ? null : <p role="alert">{failure}</p>}

      <h3>{copy.addTitle}</h3>
      <form
        className={styles.form}
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
      >
        <label htmlFor={`${id}-rate`}>{copy.rateLabel}</label>
        <input
          id={`${id}-rate`}
          inputMode="decimal"
          value={rate}
          onChange={(event) => setRate(event.target.value)}
        />
        <label htmlFor={`${id}-as-of`}>{copy.asOfLabel}</label>
        <input
          id={`${id}-as-of`}
          placeholder="YYYY-MM-DD"
          value={asOf}
          onChange={(event) => setAsOf(event.target.value)}
        />
        <label htmlFor={`${id}-reason`}>{copy.reasonLabel}</label>
        <input
          id={`${id}-reason`}
          maxLength={500}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
        <button type="submit" disabled={pending}>
          {copy.add}
        </button>
      </form>
      {errors.map((message) => (
        <p key={message} role="alert">
          {message}
        </p>
      ))}

      <PlatformTable label={copy.tableLabel}>
        <thead>
          <tr>
            <th scope="col">{copy.asOfLabel}</th>
            <th scope="col">{copy.rateColumn}</th>
            <th scope="col">{copy.createdAt}</th>
            <th scope="col">{copy.freshness}</th>
          </tr>
        </thead>
        <tbody>
          {data.items.length === 0 ? (
            <tr>
              <td colSpan={4}>{copy.empty}</td>
            </tr>
          ) : (
            data.items.map((item) => (
              <tr key={item.revisionId}>
                <th scope="row">{item.asOf}</th>
                <td>{rateText(item.rate)}</td>
                <td>{formatLocalDateTime(item.createdAt)}</td>
                <td>{isStaleFx(item.asOf, today) ? copy.stale : copy.fresh}</td>
              </tr>
            ))
          )}
        </tbody>
      </PlatformTable>
    </>
  )
}
