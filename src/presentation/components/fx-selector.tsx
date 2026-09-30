'use client'

import { useEffect, useId, useState } from 'react'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { ExchangeRateDto } from '@/application/dtos/scenario-overview'
import type { FxRevisionDto } from '@/application/platform/dtos/exchange-rates'
import { COPY } from '@/presentation/copy'
import { groupDigits } from '@/presentation/view-models/format'
import {
  fxSelectionOf,
  isStaleFx,
  withFxRevision,
  withReleaseRate,
} from '@/presentation/view-models/fx-selection'
import styles from './context-bar.module.css'

/**
 * 환율 선택지다. items는 공개 ECB 개정과 조직 수동 기준을 최신 기준일부터 나열하고, organizationDefault는 현재 조직의
 * 기본 환율이다. 로그인하지 않았거나 조직 기본 환율이 없으면 organizationDefault는 null이다.
 */
export interface FxOptions {
  readonly items: readonly FxRevisionDto[]
  readonly organizationDefault: FxRevisionDto | null
}

/** 환율 선택이 사용하는 조회다. */
export interface FxSelectionServices {
  readonly list: () => Promise<FxOptions>
}

interface FxSelectorProps {
  readonly scenario: ScenarioInput
  /** 기준정보 통화다. 환율은 이 통화 1단위당 표시 통화 금액이다. */
  readonly source: string
  /** 표시 통화의 기준정보 환율이다. */
  readonly releaseRate: ExchangeRateDto
  readonly services: FxSelectionServices
  /** 오늘 날짜(YYYY-MM-DD)다. 기준일이 7일보다 오래되었는지 확인한다. */
  readonly today: string
  readonly onScenarioChange?: (scenario: ScenarioInput) => void
}

type Listing =
  | { readonly status: 'loading' }
  | ({ readonly status: 'ready' } & FxOptions)
  | { readonly status: 'failed' }

const RELEASE = 'release'
const USER = 'user'
const valueOf = (revisionId: string) => `fx:${revisionId}`

/**
 * 표시 통화 환산의 환율 기준 선택이다(2C 6-4). 기준정보 환율, 공개 ECB 개정, 조직 수동 기준, 사용자 입력 중 하나를
 * 고른다. 개정을 고르면 현재 편집 입력에만 값·기준일·개정 ID를 고정하고, 목록을 새로 조회해도 입력을 최신 값으로 바꾸지
 * 않는다. 조회가 실패하면 알리고 이 견적에 고정한 선택은 그대로 표시한다. 기준일이 7일보다 오래된 선택은 경고하고, 최신
 * ECB 환율과 이 견적의 적용 환율이 다르면 두 값을 구분해 표시한다.
 */
export function FxSelector({
  scenario,
  source,
  releaseRate,
  services,
  today,
  onScenarioChange,
}: FxSelectorProps) {
  const copy = COPY.contextBar.fx
  const id = useId()
  const [listing, setListing] = useState<Listing>({ status: 'loading' })
  const currency = releaseRate.currency

  useEffect(() => {
    let cancelled = false
    services.list().then(
      (options) => {
        if (!cancelled) setListing({ status: 'ready', ...options })
      },
      () => {
        if (!cancelled) setListing({ status: 'failed' })
      },
    )
    return () => {
      cancelled = true
    }
  }, [services])

  const rateText = (rate: string) => copy.rate(source, groupDigits(rate), currency)
  const providerText = (provider: string) =>
    COPY.reportPage.currency.provider[provider as keyof typeof COPY.reportPage.currency.provider] ??
    provider
  const selection = fxSelectionOf(scenario)
  const matches = (item: FxRevisionDto) => item.to === currency && item.from === source
  // 조직 기본 환율은 첫 선택지로 표시하고, 같은 개정을 목록에서 다시 표시하지 않는다.
  const organizationDefault =
    listing.status === 'ready' &&
    listing.organizationDefault !== null &&
    matches(listing.organizationDefault)
      ? listing.organizationDefault
      : null
  const items =
    listing.status === 'ready'
      ? [
          ...(organizationDefault === null ? [] : [organizationDefault]),
          ...listing.items.filter(
            (item) => matches(item) && item.revisionId !== organizationDefault?.revisionId,
          ),
        ]
      : []
  const saved =
    selection !== null && !items.some(({ revisionId }) => revisionId === selection.revisionId)
      ? [selection]
      : []
  const options = [
    ...saved.map((item) => ({ ...item, key: item.revisionId })),
    ...items.map((item) => ({ ...item, key: item.revisionId })),
  ]
  const current =
    selection !== null
      ? valueOf(selection.revisionId)
      : scenario.exchangeRate !== undefined
        ? USER
        : RELEASE
  const newestEcb = items.find(({ provider }) => provider === 'ECB')
  const stale = selection !== null && isStaleFx(selection.asOf, today)
  const differs =
    selection !== null && newestEcb !== undefined && newestEcb.revisionId !== selection.revisionId

  const choose = (value: string) => {
    if (value === current) return
    if (value === RELEASE) {
      onScenarioChange?.(withReleaseRate(scenario))
      return
    }
    const chosen = items.find(({ revisionId }) => valueOf(revisionId) === value)
    if (chosen !== undefined) onScenarioChange?.(withFxRevision(scenario, chosen, today))
  }

  return (
    <span className={styles.rate}>
      <label htmlFor={`${id}-fx`} className={styles.rateLabel}>
        {copy.label}
      </label>
      <select
        id={`${id}-fx`}
        className={`${styles.select} ${styles.fxSelect}`}
        value={current}
        disabled={onScenarioChange === undefined}
        onChange={(event) => choose(event.target.value)}
      >
        <option value={RELEASE}>
          {copy.release(rateText(releaseRate.rate), releaseRate.asOf)}
        </option>
        {scenario.exchangeRate === undefined ? null : (
          <option value={USER}>{copy.user(rateText(scenario.exchangeRate))}</option>
        )}
        {options.map((item) => {
          const text = copy.revision(
            providerText(item.provider),
            rateText(item.rate),
            item.asOf,
            isStaleFx(item.asOf, today),
          )
          return (
            <option key={item.key} value={valueOf(item.revisionId)}>
              {item.revisionId === organizationDefault?.revisionId
                ? copy.organizationDefault(text)
                : text}
            </option>
          )
        })}
      </select>
      {listing.status === 'failed' ? (
        <span role="alert" className={styles.fxNote}>
          {copy.failed}
        </span>
      ) : null}
      {scenario.exchangeRate !== undefined ? (
        <span role="status" className={styles.fxNote}>
          {copy.userNoDate}
        </span>
      ) : null}
      {stale && selection !== null ? (
        <span role="status" className={styles.fxNote}>
          {copy.stale(selection.asOf)}
        </span>
      ) : null}
      {differs && selection !== null && newestEcb !== undefined ? (
        <span role="status" className={styles.fxNote}>
          {copy.applied(
            `${rateText(selection.rate)}(${selection.asOf})`,
            `${rateText(newestEcb.rate)}(${newestEcb.asOf})`,
          )}
        </span>
      ) : null}
    </span>
  )
}
