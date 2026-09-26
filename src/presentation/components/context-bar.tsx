'use client'

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { ScenarioOverviewDto } from '@/application/dtos/scenario-overview'
import type { Result } from '@/application/errors'
import type { ExportedFile } from '@/application/ports/result-exporter'
import { COPY, PRICING_CONDITION_LABELS } from '@/presentation/copy'
import {
  viewOf,
  type ScenarioLoadState,
  type ScenarioView,
} from '@/presentation/state/scenario-store'
import styles from './context-bar.module.css'
import { downloadFile } from './download-file'

/** 문맥 막대가 사용하는 유스케이스다. 계산 실행 기록과 CSV 파일을 만들고, 견적 방식을 바꾼다. */
export interface ContextBarServices {
  readonly calculateScenario: (input: ScenarioInput) => Promise<Result<ScenarioOverviewDto>>
  readonly exportCsv: (input: ScenarioInput) => Promise<Result<ExportedFile>>
  readonly switchWorkloadSet: (
    input: ScenarioInput,
    workloadSetId: string,
  ) => Promise<Result<ScenarioInput>>
}

interface ContextBarProps {
  readonly state: ScenarioLoadState
  readonly services: ContextBarServices
  /** 견적 방식을 바꾼 시나리오를 저장소에 기록한다. 없으면 견적 방식을 바꿀 수 없다. */
  readonly onScenarioChange?: (scenario: ScenarioInput) => void
  /** 시나리오와 보기 상태를 복원하는 공유 링크를 만든다. 만들 수 없으면 예외를 던진다. */
  readonly buildShareUrl: (scenario: ScenarioInput, view: ScenarioView) => string
  readonly download?: (file: ExportedFile) => void
}

interface Calculated {
  readonly scenario: ScenarioInput
  readonly result: Result<ScenarioOverviewDto>
}

/**
 * 모든 화면의 위에 두는 문맥 막대다. 현재 시나리오의 기준정보 버전, 견적 방식, 가격 기준, 단가 조건, 통화,
 * 계산 실행 ID를 표시하고, 견적 방식 전환, 공유 링크, CSV 내보내기를 제공한다. 계산 실행 ID는 현재 시나리오를
 * 계산한 결과이며, 계산이 끝나기 전에는 이전 ID를 표시하지 않는다.
 */
export function ContextBar({
  state,
  services,
  onScenarioChange,
  buildShareUrl,
  download,
}: ContextBarProps) {
  const scenario = state.status === 'ready' ? state.scenario : undefined
  const [calculated, setCalculated] = useState<Calculated>()
  const [lastOverview, setLastOverview] = useState<ScenarioOverviewDto>()

  useEffect(() => {
    if (scenario === undefined) {
      return
    }
    let cancelled = false
    void services.calculateScenario(scenario).then((result) => {
      if (cancelled) {
        return
      }
      setCalculated({ scenario, result })
      if (result.ok) {
        setLastOverview(result.value)
      }
    })
    return () => {
      cancelled = true
    }
  }, [scenario, services])

  const copy = COPY.contextBar
  if (state.status !== 'ready') {
    return (
      <header aria-label={copy.label} className={styles.bar}>
        <p className={styles.placeholder}>
          {state.status === 'loading' ? copy.loading : copy.unavailable}
        </p>
      </header>
    )
  }

  const current = calculated?.scenario === state.scenario ? calculated.result : undefined
  const runText =
    current === undefined
      ? copy.calculating
      : current.ok
        ? current.value.record.runId
        : copy.failed(current.error.code)
  // 기준정보와 통화는 시나리오의 기준정보 릴리스가 같으면 직전 계산 결과의 값을 계속 표시한다.
  const overview =
    lastOverview?.record.releaseId === state.scenario.releaseId ? lastOverview : undefined
  const record = overview?.record
  const verification =
    record === undefined
      ? undefined
      : record.verification === 'verified'
        ? COPY.record.verified
        : COPY.record.unverified

  return (
    <header aria-label={copy.label} className={styles.bar}>
      <dl className={styles.facts}>
        <Fact label={copy.release} value={record?.releaseTitle ?? copy.pending} />
        <WorkloadSetField
          scenario={state.scenario}
          overview={overview}
          services={services}
          {...(onScenarioChange === undefined ? {} : { onScenarioChange })}
        />
        <Fact
          label={copy.priceAsOf}
          value={record === undefined ? copy.pending : `${record.priceAsOf} · ${verification}`}
        />
        <Fact
          label={copy.pricingCondition}
          value={
            PRICING_CONDITION_LABELS[state.scenario.pricingCondition] ??
            state.scenario.pricingCondition
          }
        />
        <Fact label={copy.currency} value={overview?.currency ?? copy.pending} />
        <Fact label={copy.runId} value={runText} mono={current?.ok === true} />
      </dl>
      <BarActions
        scenario={state.scenario}
        view={viewOf(state)}
        services={services}
        buildShareUrl={buildShareUrl}
        download={download ?? downloadFile}
      />
    </header>
  )
}

function Fact({
  label,
  value,
  mono = false,
}: {
  readonly label: string
  readonly value: string
  readonly mono?: boolean
}) {
  return (
    <div className={styles.fact}>
      <dt className={styles.term}>{label}</dt>
      <dd className={styles.value} data-mono={mono}>
        {value}
      </dd>
    </div>
  )
}

interface WorkloadSetFieldProps {
  readonly scenario: ScenarioInput
  readonly overview: ScenarioOverviewDto | undefined
  readonly services: ContextBarServices
  readonly onScenarioChange?: (scenario: ScenarioInput) => void
}

/**
 * 견적 방식(업무 묶음) 선택이다. 목록은 직전 계산 결과의 업무 묶음을 사용하고, 바꾸면 유스케이스가 만든 새 묶음의
 * 시나리오로 바꾼다. 바꾸지 못하면 사유를 알리고 시나리오는 그대로 둔다.
 */
function WorkloadSetField({
  scenario,
  overview,
  services,
  onScenarioChange,
}: WorkloadSetFieldProps) {
  const copy = COPY.contextBar
  const id = useId()
  const [message, setMessage] = useState('')
  const sets = overview?.workloadSets ?? []
  if (sets.length === 0) {
    return <Fact label={copy.workloadSet} value={copy.pending} />
  }
  const change = async (workloadSetId: string) => {
    setMessage('')
    const result = await services.switchWorkloadSet(scenario, workloadSetId)
    if (result.ok) {
      onScenarioChange?.(result.value)
    } else {
      setMessage(copy.switchFailed(result.error.code))
    }
  }
  return (
    <div className={styles.fact}>
      <dt className={styles.term}>
        <label htmlFor={`${id}-select`}>{copy.workloadSet}</label>
      </dt>
      <dd className={styles.value}>
        <select
          id={`${id}-select`}
          className={styles.select}
          value={scenario.workloadSetId}
          title={copy.workloadSetHint}
          aria-describedby={`${id}-hint`}
          disabled={onScenarioChange === undefined}
          onChange={(event) => void change(event.target.value)}
        >
          {sets.map((set) => (
            <option key={set.id} value={set.id}>
              {set.name}
            </option>
          ))}
        </select>
        <span id={`${id}-hint`} className={styles.srOnly}>
          {copy.workloadSetHint}
        </span>
        <span role="status" className={styles.warning}>
          {message}
        </span>
      </dd>
    </div>
  )
}

interface BarActionsProps {
  readonly scenario: ScenarioInput
  readonly view: ScenarioView
  readonly services: ContextBarServices
  readonly buildShareUrl: (scenario: ScenarioInput, view: ScenarioView) => string
  readonly download: (file: ExportedFile) => void
}

function BarActions({ scenario, view, services, buildShareUrl, download }: BarActionsProps) {
  const copy = COPY.contextBar
  const [shareUrl, setShareUrl] = useState<string>()
  const [message, setMessage] = useState('')
  const shareButton = useRef<HTMLButtonElement>(null)

  const share = async () => {
    let url: string
    try {
      url = buildShareUrl(scenario, view)
    } catch {
      setShareUrl(undefined)
      setMessage(copy.shareFailed)
      return
    }
    setShareUrl(url)
    try {
      await navigator.clipboard.writeText(url)
      setMessage(copy.copied)
    } catch {
      setMessage(copy.copyManually)
    }
  }

  const closeShare = () => {
    setShareUrl(undefined)
    shareButton.current?.focus()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' && shareUrl !== undefined) {
      event.stopPropagation()
      closeShare()
    }
  }

  const exportCsv = async () => {
    const result = await services.exportCsv(scenario)
    if (result.ok) {
      download(result.value)
    } else {
      setMessage(copy.exportFailed(result.error.code))
    }
  }

  return (
    <div className={styles.actions} onKeyDown={onKeyDown}>
      <p role="status" aria-label={copy.shareStatus} className={styles.message}>
        {message}
      </p>
      <button
        ref={shareButton}
        type="button"
        className={styles.button}
        aria-expanded={shareUrl !== undefined}
        onClick={() => void share()}
      >
        {copy.shareButton}
      </button>
      <button type="button" className={styles.button} onClick={() => void exportCsv()}>
        {copy.exportButton}
      </button>
      {shareUrl === undefined ? null : (
        <div className={styles.sharePanel}>
          <label className={styles.shareLabel}>
            <span>{copy.shareLabel}</span>
            <input
              readOnly
              value={shareUrl}
              className={styles.shareInput}
              onFocus={(event) => event.target.select()}
            />
          </label>
          <button
            type="button"
            className={styles.close}
            aria-label={copy.closeShare}
            onClick={closeShare}
          >
            {copy.close}
          </button>
        </div>
      )}
    </div>
  )
}
