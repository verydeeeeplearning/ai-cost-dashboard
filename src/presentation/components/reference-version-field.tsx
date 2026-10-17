'use client'

import { useEffect, useId, useRef, useState } from 'react'
import type {
  ReferenceVersionChangeDto,
  ReferenceVersionsDto,
} from '@/application/dtos/reference-versions'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { CurrentDataBundleDto } from '@/application/dtos/current-data'
import type { CostValueDto } from '@/application/dtos/common'
import type { PriceImpactDto } from '@/application/dtos/price-impact'
import type { Result } from '@/application/errors'
import { COPY } from '@/presentation/copy'
import { formatMoneyFull } from '@/presentation/view-models/format'
import { useCurrentDataWatch } from '@/presentation/state/current-data-watch'
import {
  settle,
  withUnexpectedGuidance,
  type ScreenResult,
} from '@/presentation/view-models/screen-result'
import styles from './context-bar.module.css'

/** 기준정보 버전 선택이 사용하는 유스케이스다. */
export interface ReferenceVersionServices {
  readonly listVersions: () => Promise<Result<ReferenceVersionsDto>>
  readonly changeVersion: (
    input: ScenarioInput,
    releaseId: string,
  ) => Promise<Result<ReferenceVersionChangeDto>>
  /** 새 견적의 현재 자료 묶음이다. 있으면 새 발행을 감시해 전환 표지를 표시한다(2D 6-2). */
  readonly currentData?: () => Promise<CurrentDataBundleDto>
  /** 새 버전으로 바꿨을 때의 결론 영향이다. 있으면 새 버전 표지 옆에 표시한다(2D 6-3). */
  readonly previewImpact?: (
    input: ScenarioInput,
    releaseId: string,
  ) => Promise<Result<PriceImpactDto>>
}

/** 계약 가격 사용 가능 여부다. signed_out이면 계약 가격을 읽을 수 없다. */
export type ContractAccess = 'signed_in' | 'signed_out'

export type ReferenceVersionStatus =
  | 'current'
  | 'newer'
  | 'withdrawn'
  | 'unavailable'
  | 'contract'
  | 'contract_signed_out'
  | 'unlisted'

interface NoticeBoard {
  readonly post: (text: string) => number
  readonly dismiss: (id: number) => void
}

interface ReferenceVersionFieldProps {
  readonly scenario: ScenarioInput
  /** 직전 계산 결과의 버전 이름이다. 목록에 없는 버전(계약 버전)의 이름으로 표시한다. */
  readonly releaseTitle: string | undefined
  readonly services: ReferenceVersionServices
  readonly notices: NoticeBoard
  readonly unsavedChanges: boolean
  readonly contractAccess: ContractAccess
  readonly onScenarioChange?: (scenario: ScenarioInput) => void
}

interface PendingChange {
  readonly change: ReferenceVersionChangeDto
  readonly title: string
}

function statusOf(
  scenario: ScenarioInput,
  listing: ScreenResult<ReferenceVersionsDto>,
  contractAccess: ContractAccess,
): ReferenceVersionStatus {
  const contract = scenario.references?.contractReleaseId ?? null
  if (contract !== null && contract === scenario.releaseId)
    return contractAccess === 'signed_out' ? 'contract_signed_out' : 'contract'
  if (!listing.ok) return 'unavailable'
  const version = listing.value.versions.find(({ releaseId }) => releaseId === scenario.releaseId)
  if (version === undefined) return 'unlisted'
  if (version.withdrawn) return 'withdrawn'
  return version.releaseId === listing.value.defaultReleaseId ? 'current' : 'newer'
}

/**
 * 문맥 막대의 기준정보 버전 선택이다. 목록을 새로 조회해도 시나리오의 버전 ID는 자동으로 바꾸지 않고, 새 버전·철회·조회
 * 실패·계약 로그아웃 상태를 알린다. 버전을 바꾸면 유스케이스가 새 버전으로 입력을 검사한다. 저장하지 않은 입력이 있거나,
 * 새 버전에 없는 항목이 있거나, 계약 선택을 해제하면, 확인을 받은 뒤에만 시나리오를 바꾼다.
 */
export function ReferenceVersionField({
  scenario,
  releaseTitle,
  services,
  notices,
  unsavedChanges,
  contractAccess,
  onScenarioChange,
}: ReferenceVersionFieldProps) {
  const copy = COPY.contextBar
  const id = useId()
  const [listing, setListing] = useState<ScreenResult<ReferenceVersionsDto>>()
  const [pending, setPending] = useState<PendingChange>()
  const failure = useRef<number>(undefined)
  const watch = useCurrentDataWatch(services.currentData)
  const published = watch.changed ? watch.latest?.priceReleaseId : undefined
  const [impact, setImpact] = useState<{
    releaseId: string
    result: ScreenResult<PriceImpactDto>
  }>()
  const scenarioRef = useRef(scenario)
  // 결론 영향은 새 버전을 감지할 때 한 번 계산하므로, 현재 입력은 ref로 읽고 입력이 바뀔 때마다 다시 계산하지 않는다.
  useEffect(() => {
    scenarioRef.current = scenario
  }, [scenario])
  const previewImpact = services.previewImpact

  // 새 버전을 감지하면 전환하기 전에 결론 영향을 계산한다. 입력은 바꾸지 않는다.
  useEffect(() => {
    if (published === undefined || previewImpact === undefined) return
    if (published === scenarioRef.current.releaseId) return
    let cancelled = false
    void settle(previewImpact(scenarioRef.current, published)).then((result) => {
      if (!cancelled) setImpact({ releaseId: published, result })
    })
    return () => {
      cancelled = true
    }
  }, [published, previewImpact])

  // 새 발행을 감지하면 버전 목록을 다시 조회해 새 버전의 이름과 상태를 표시한다. 입력의 버전은 바꾸지 않는다.
  useEffect(() => {
    let cancelled = false
    void settle(services.listVersions()).then((result) => {
      if (!cancelled) setListing(result)
    })
    return () => {
      cancelled = true
    }
  }, [services, published])

  if (listing === undefined) return <Pending label={copy.release} />

  const status = statusOf(scenario, listing, contractAccess)
  const versions = listing.ok ? listing.value.versions : []
  const titleOf = (releaseId: string | null) =>
    versions.find((version) => version.releaseId === releaseId)?.title ?? releaseId ?? ''
  const selectable = versions.filter(
    (version) => !version.withdrawn || version.releaseId === scenario.releaseId,
  )
  const listed = selectable.some((version) => version.releaseId === scenario.releaseId)
  const options = [
    ...(listed
      ? []
      : [{ releaseId: scenario.releaseId, title: releaseTitle ?? scenario.releaseId }]),
    ...selectable,
  ]
  const current = versions.find((version) => version.releaseId === scenario.releaseId)
  const hint = {
    current: copy.versionHint.current,
    newer: copy.versionHint.newer(titleOf(listing.ok ? listing.value.defaultReleaseId : null)),
    withdrawn: copy.versionHint.withdrawn(titleOf(current?.replacementReleaseId ?? null)),
    unavailable: copy.versionHint.unavailable,
    contract: copy.versionHint.contract,
    contract_signed_out: copy.versionHint.contractSignedOut,
    unlisted: copy.versionHint.unlisted,
  }[status]

  const apply = (change: ReferenceVersionChangeDto, title: string) => {
    setPending(undefined)
    onScenarioChange?.(change.scenario)
    notices.post(copy.versionChanged(title))
  }

  const change = async (releaseId: string) => {
    if (failure.current !== undefined) {
      notices.dismiss(failure.current)
      failure.current = undefined
    }
    setPending(undefined)
    const result = await settle(services.changeVersion(scenario, releaseId))
    if (!result.ok) {
      failure.current = notices.post(
        withUnexpectedGuidance(copy.versionChangeFailed(result.error.code), result.error.code),
      )
      return
    }
    const title = titleOf(releaseId)
    const needsConfirmation =
      unsavedChanges || result.value.kind === 'reset_required' || result.value.contractCleared
    if (needsConfirmation) setPending({ change: result.value, title })
    else apply(result.value, title)
  }

  return (
    <div className={styles.fact}>
      <dt className={styles.term}>
        <label htmlFor={`${id}-version`}>{copy.release}</label>
      </dt>
      <dd className={`${styles.value} ${styles.version}`}>
        <select
          id={`${id}-version`}
          className={styles.select}
          value={scenario.releaseId}
          title={hint}
          aria-describedby={`${id}-version-hint`}
          disabled={onScenarioChange === undefined || !listing.ok}
          onChange={(event) => void change(event.target.value)}
        >
          {options.map((option) => (
            <option key={option.releaseId} value={option.releaseId}>
              {option.title}
            </option>
          ))}
        </select>
        {/* 현재 버전은 정상 상태이므로 화면에 표시하지 않는다. 따라서 1920px 화면에서 문맥 막대가 한 줄을 유지한다. */}
        <span
          className={status === 'current' ? styles.srOnly : styles.versionStatus}
          data-version-status={status}
          aria-hidden="true"
        >
          {copy.versionStatus[status]}
        </span>
        <span id={`${id}-version-hint`} className={styles.srOnly}>
          {hint}
        </span>
        {watch.latest?.offline ? (
          <span className={styles.versionStatus} role="status">
            오프라인 · 마지막 동기화 {watch.latest.syncedAt?.slice(0, 10) ?? '확인 필요'}
          </span>
        ) : null}
        {watch.latest?.source === 'fallback' && !watch.latest.offline ? (
          <span className={styles.versionStatus} role="status">
            현재 자료를 확인하지 못했습니다. 기존 계산은 유지합니다.
          </span>
        ) : null}
        {watch.changed && published === scenario.releaseId ? (
          <span className={styles.versionStatus} role="status">
            새 공개 자료가 있습니다. 새 평가에서 적용할 수 있습니다.
          </span>
        ) : null}
        {published === undefined || published === scenario.releaseId ? null : (
          <button
            type="button"
            className={styles.button}
            disabled={onScenarioChange === undefined}
            onClick={() => {
              watch.acknowledge()
              void change(published)
            }}
          >
            {copy.newVersionMarker(titleOf(published))}
          </button>
        )}
        {published === undefined ||
        published === scenario.releaseId ||
        impact?.releaseId !== published ||
        !impact.result.ok ? null : (
          <span className={styles.versionStatus} data-price-impact>
            {impactText(impact.result.value)}
          </span>
        )}
        {pending === undefined ? null : (
          <div
            role="group"
            aria-label={copy.versionConfirm.label}
            className={styles.versionConfirm}
          >
            <p className={styles.versionConfirmText}>
              {[
                copy.versionConfirm.target(pending.title),
                ...(unsavedChanges ? [copy.versionConfirm.unsaved] : []),
                ...(pending.change.kind === 'reset_required'
                  ? [copy.versionConfirm.reset(pending.change.issues.length)]
                  : []),
                ...(pending.change.contractCleared ? [copy.versionConfirm.contractCleared] : []),
              ].join(' ')}
            </p>
            <div className={styles.versionConfirmActions}>
              <button
                type="button"
                className={styles.button}
                onClick={() => apply(pending.change, pending.title)}
              >
                {copy.versionConfirm.confirm}
              </button>
              <button type="button" className={styles.button} onClick={() => setPending(undefined)}>
                {copy.versionConfirm.cancel}
              </button>
            </div>
          </div>
        )}
      </dd>
    </div>
  )
}

function costText(cost: CostValueDto): string {
  return cost.status === 'calculated'
    ? formatMoneyFull(cost.value)
    : COPY.contextBar.priceImpact.notCalculated
}

/** 결론 영향 문구다. 비교할 수 없으면 중단한 대안 수와 입력 재설정을 알린다. */
function impactText(impact: PriceImpactDto): string {
  const text = COPY.contextBar.priceImpact
  if (!impact.comparable || impact.after === null || impact.conclusionChanged === null)
    return text.reset(impact.discontinuedOptionIds.length)
  return [
    text.changed(impact.changedOptionIds.length),
    text.cumulative(costText(impact.before), costText(impact.after)),
    impact.conclusionChanged ? text.conclusionChanged : text.conclusionKept,
  ].join(' · ')
}

function Pending({ label }: { readonly label: string }) {
  return (
    <div className={styles.fact}>
      <dt className={styles.term}>{label}</dt>
      <dd className={styles.value}>{COPY.contextBar.pending}</dd>
    </div>
  )
}
