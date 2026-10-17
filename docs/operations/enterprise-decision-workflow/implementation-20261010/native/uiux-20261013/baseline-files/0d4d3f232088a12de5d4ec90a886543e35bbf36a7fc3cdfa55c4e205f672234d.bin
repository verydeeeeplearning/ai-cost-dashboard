'use client'

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { MAX_DECIMAL_TEXT_LENGTH, type ScenarioInput } from '@/application/dtos/scenario-input'
import type { ExchangeRateDto, ScenarioOverviewDto } from '@/application/dtos/scenario-overview'
import { ApplicationError, type Result } from '@/application/errors'
import type { ExportedFile } from '@/application/ports/result-exporter'
import { COPY, PRICING_CONDITION_LABELS, UNIT_LABELS } from '@/presentation/copy'
import {
  viewOf,
  type ReadyScenario,
  type ScenarioLoadState,
  type ScenarioView,
} from '@/presentation/state/scenario-store'
import { compactDecimalText } from '@/presentation/view-models/decimal-text'
import { groupDigits } from '@/presentation/view-models/format'
import { withUserRate } from '@/presentation/view-models/fx-selection'
import { withDisplayCurrency } from '@/presentation/view-models/scenario-edits'
import {
  settle,
  withUnexpectedGuidance,
  type ScreenResult,
} from '@/presentation/view-models/screen-result'
import styles from './context-bar.module.css'
import { downloadFile } from './download-file'
import { FxSelector, type FxSelectionServices } from './fx-selector'
import {
  ReferenceVersionField,
  type ContractAccess,
  type ReferenceVersionServices,
} from './reference-version-field'
import { ScenarioLibrary, type ScenarioLibraryConnection } from './scenario-library'
import { useBarOffset } from './use-bar-offset'

/** 환율 입력 형식이다. 0보다 큰 10진 숫자이고, 소수점 이하는 12자리까지다. */
const RATE_PATTERN = /^\d+(\.\d{1,12})?$/

export type { ContractAccess, ReferenceVersionServices } from './reference-version-field'

/**
 * 문맥 막대가 사용하는 유스케이스다. 계산 실행 기록과 CSV 파일을 만들고, 견적 방식을 바꾼다. 버전 유스케이스가 있으면
 * 기준정보 버전을 선택할 수 있다.
 */
export interface ContextBarServices {
  readonly calculateScenario: (input: ScenarioInput) => Promise<Result<ScenarioOverviewDto>>
  readonly exportCsv: (input: ScenarioInput) => Promise<Result<ExportedFile>>
  readonly switchWorkloadSet: (
    input: ScenarioInput,
    workloadSetId: string,
  ) => Promise<Result<ScenarioInput>>
  readonly referenceVersions?: ReferenceVersionServices
  /** 환율 개정 조회다. 있으면 환산하는 표시 통화에 환율 기준 선택을 표시한다(2C 6-4). */
  readonly exchangeRates?: FxSelectionServices
}

export interface ContextBarClientRecord {
  readonly calculationKey: string
  readonly engineVersion: string
}
interface ContextBarProps {
  readonly state: ScenarioLoadState
  readonly services: ContextBarServices
  /** 견적 방식을 바꾼 시나리오를 저장소에 기록한다. 없으면 견적 방식을 바꿀 수 없다. */
  readonly onScenarioChange?: (scenario: ScenarioInput) => void
  /** 시나리오와 보기 상태를 복원하는 공유 링크를 만든다. 만들 수 없으면 예외를 던진다. */
  readonly buildShareUrl: (scenario: ScenarioInput, view: ScenarioView) => string | Promise<string>
  readonly download?: (file: ExportedFile) => void
  /** 저장한 시나리오를 다루는 기능이다. 없으면 시나리오 저장·불러오기 버튼을 표시하지 않는다. */
  readonly library?: ScenarioLibraryConnection
  /** 인증 서비스의 계정 영역이다. Presentation 계층은 Clerk에 의존하지 않는다. */
  readonly accountArea?: ReactNode
  readonly platform?: { readonly render: (record: ContextBarClientRecord | undefined) => ReactNode }
  /** 저장하지 않은 입력이 있는지 여부다. 있으면 기준정보 버전을 바꾸기 전에 확인을 받는다. */
  readonly unsavedChanges?: boolean
  /** 계약 가격 사용 가능 여부다. 지정하지 않으면 로그인한 상태로 본다. */
  readonly contractAccess?: ContractAccess
}

interface Calculated {
  readonly scenario: ScenarioInput
  readonly result: ScreenResult<ScenarioOverviewDto>
}

/**
 * 모든 화면의 위에 두는 문맥 막대다. 현재 시나리오의 기준정보 버전, 견적 방식, 가격 기준, 단가 조건, 표시 통화,
 * 계산 실행 ID를 표시하고, 견적 방식과 표시 통화 전환, 환율 입력, 시나리오 저장·불러오기, 공유 링크, CSV 내보내기를
 * 제공한다. 계산 실행 ID는 현재 시나리오를 계산한 결과이며, 계산이 끝나기 전에는 이전 ID를 표시하지 않는다. 시나리오를
 * 준비하지 못한 오류 상태에서도 저장한 시나리오는 불러올 수 있다.
 */
export function ContextBar({
  state,
  services,
  onScenarioChange,
  buildShareUrl,
  download,
  library,
  accountArea,
  platform,
  unsavedChanges = false,
  contractAccess = 'signed_in',
}: ContextBarProps) {
  const scenario = state.status === 'ready' ? state.scenario : undefined
  const [calculated, setCalculated] = useState<Calculated>()
  const [lastOverview, setLastOverview] = useState<ScenarioOverviewDto>()
  const notices = useNotices()
  const barRef = useRef<HTMLElement>(null)
  useBarOffset(barRef)

  useEffect(() => {
    if (scenario === undefined) {
      return
    }
    let cancelled = false
    // 유스케이스가 예외를 던져도 계산하는 중 상태에 남지 않도록 실패 결과로 바꾼다.
    void settle(services.calculateScenario(scenario)).then((result) => {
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
  const ready = state.status === 'ready' ? state : undefined
  const showActions = ready !== undefined || (state.status === 'error' && library !== undefined)
  return (
    <header ref={barRef} aria-label={copy.label} className={styles.bar}>
      {ready === undefined ? (
        <p className={styles.placeholder} data-testid="context-basis">
          {state.status === 'loading'
            ? copy.loading
            : state.status === 'draft'
              ? `새 로컬 검토 · ${state.draft.workloadSetId === null ? '견적 방식 미선택' : '업무 조건 작성 중'} · ${unsavedChanges ? '저장하지 않은 입력' : '빈 초안'} · 기준 조합 미설정`
              : copy.unavailable}
        </p>
      ) : (
        <ScenarioFacts
          state={ready}
          calculated={calculated}
          lastOverview={lastOverview}
          services={services}
          notices={notices}
          unsavedChanges={unsavedChanges}
          contractAccess={contractAccess}
          {...(onScenarioChange === undefined ? {} : { onScenarioChange })}
        />
      )}
      {/*
       * 저장·공유 행동, 프로젝트 저장, 계정 영역은 막대 끝의 한 묶음으로 둔다. 따라서 화면 폭 때문에 줄이 바뀌어도 계정
       * 영역은 묶음의 오른쪽 끝에 남고, 다른 묶음 사이나 줄 중간에 따로 표시되지 않는다.
       */}
      <div className={styles.trail} data-testid="context-trail">
        {showActions ? (
          // 오류 상태에서 저장한 시나리오를 불러와도 같은 버튼 영역을 유지해, 불러온 결과 알림과 이름을 이어서 표시한다.
          <BarActions
            key="actions"
            ready={ready}
            services={services}
            buildShareUrl={buildShareUrl}
            download={download ?? downloadFile}
            library={library}
            notices={notices}
          />
        ) : null}
        {platform?.render(
          calculated !== undefined && calculated.scenario === scenario && calculated.result.ok
            ? {
                calculationKey: calculated.result.value.record.runId,
                engineVersion: calculated.result.value.record.engineVersion,
              }
            : undefined,
        )}
        {accountArea === undefined ? null : (
          <div className={styles.accountArea} data-testid="account-area">
            {accountArea}
          </div>
        )}
      </div>
    </header>
  )
}

interface ScenarioFactsProps {
  readonly state: ReadyScenario
  readonly calculated: Calculated | undefined
  /** 마지막으로 계산에 성공한 결과다. 기준정보 릴리스가 같으면 계산하는 동안에도 기준정보와 통화를 표시한다. */
  readonly lastOverview: ScenarioOverviewDto | undefined
  readonly services: ContextBarServices
  readonly notices: Notices
  readonly unsavedChanges: boolean
  readonly contractAccess: ContractAccess
  readonly onScenarioChange?: (scenario: ScenarioInput) => void
}

function ScenarioFacts({
  state,
  calculated,
  lastOverview,
  services,
  notices,
  unsavedChanges,
  contractAccess,
  onScenarioChange,
}: ScenarioFactsProps) {
  const copy = COPY.contextBar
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
    <dl className={styles.facts} data-testid="context-basis">
      {services.referenceVersions === undefined ? (
        <Fact label={copy.release} value={record?.releaseTitle ?? copy.pending} />
      ) : (
        <ReferenceVersionField
          scenario={state.scenario}
          releaseTitle={record?.releaseTitle}
          services={services.referenceVersions}
          notices={notices}
          unsavedChanges={unsavedChanges}
          contractAccess={contractAccess}
          {...(onScenarioChange === undefined ? {} : { onScenarioChange })}
        />
      )}
      <WorkloadSetField
        scenario={state.scenario}
        overview={overview}
        services={services}
        notices={notices}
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
      <CurrencyField
        scenario={state.scenario}
        overview={overview}
        {...(services.exchangeRates === undefined ? {} : { exchangeRates: services.exchangeRates })}
        {...(onScenarioChange === undefined ? {} : { onScenarioChange })}
      />
      <Fact
        label={
          state.example ? (
            <span
              role="note"
              aria-label="예시 자료다. 개인이나 조직의 실제 입력을 대신하지 않는다."
              title="예시 자료다. 개인이나 조직의 실제 입력을 대신하지 않는다."
            >
              예시 실행
            </span>
          ) : (
            copy.runId
          )
        }
        value={runText}
        mono={current?.ok === true}
      />
    </dl>
  )
}

function Fact({
  label,
  value,
  mono = false,
}: {
  readonly label: ReactNode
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
  readonly notices: Notices
  readonly onScenarioChange?: (scenario: ScenarioInput) => void
}

/**
 * 견적 방식(업무 묶음) 선택이다. 목록은 직전 계산 결과의 업무 묶음을 사용하고, 바꾸면 유스케이스가 만든 새 묶음의
 * 시나리오로 바꾼다. 바꾸지 못하면 사유를 막대 아래 작업 알림으로 알리고 시나리오는 그대로 둔다. 막대 안에 알리면
 * 고정한 막대의 높이가 바뀌기 때문이다. 또한 다시 전환하면 이전 실패 알림을 지운다.
 */
function WorkloadSetField({
  scenario,
  overview,
  services,
  notices,
  onScenarioChange,
}: WorkloadSetFieldProps) {
  const copy = COPY.contextBar
  const id = useId()
  const failure = useRef<number>(undefined)
  const sets = overview?.workloadSets ?? []
  if (sets.length === 0) {
    return <Fact label={copy.workloadSet} value={copy.pending} />
  }
  const change = async (workloadSetId: string) => {
    if (failure.current !== undefined) {
      notices.dismiss(failure.current)
      failure.current = undefined
    }
    const result = await settle(services.switchWorkloadSet(scenario, workloadSetId))
    if (result.ok) {
      onScenarioChange?.(result.value)
    } else {
      failure.current = notices.post(
        withUnexpectedGuidance(copy.switchFailed(result.error.code), result.error.code),
      )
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
      </dd>
    </div>
  )
}

interface CurrencyFieldProps {
  readonly scenario: ScenarioInput
  readonly overview: ScenarioOverviewDto | undefined
  readonly exchangeRates?: FxSelectionServices
  readonly onScenarioChange?: (scenario: ScenarioInput) => void
}

/**
 * 표시 통화 선택이다. 기준정보 통화와 기준정보에 환율을 기록한 통화를 고를 수 있다. 환산하는 통화를 고르면 환율 입력
 * 칸을 함께 표시한다. 입력 칸의 금액은 표시 통화와 관계없이 기준정보 통화로 입력한다.
 */
function CurrencyField({
  scenario,
  overview,
  exchangeRates,
  onScenarioChange,
}: CurrencyFieldProps) {
  const copy = COPY.contextBar
  const id = useId()
  if (overview === undefined) {
    return <Fact label={copy.displayCurrency} value={copy.pending} />
  }
  const source = overview.currency
  const current = scenario.displayCurrency ?? source
  const rate = overview.exchangeRates.find(({ currency }) => currency === current)
  const currencies = [source, ...overview.exchangeRates.map(({ currency }) => currency)]
  return (
    <div className={styles.fact}>
      <dt className={styles.term}>
        <label htmlFor={`${id}-currency`}>{copy.displayCurrency}</label>
      </dt>
      <dd className={`${styles.value} ${styles.currency}`}>
        <select
          id={`${id}-currency`}
          className={styles.select}
          value={current}
          title={copy.displayCurrencyHint}
          aria-describedby={`${id}-currency-hint`}
          disabled={onScenarioChange === undefined}
          onChange={(event) =>
            onScenarioChange?.(withDisplayCurrency(scenario, event.target.value, source))
          }
        >
          {currencies.map((currency) => (
            <option key={currency} value={currency}>
              {currency}
            </option>
          ))}
        </select>
        <span id={`${id}-currency-hint`} className={styles.srOnly}>
          {copy.displayCurrencyHint}
        </span>
        {rate === undefined ? null : (
          <ExchangeRateField
            scenario={scenario}
            rate={rate}
            source={source}
            {...(onScenarioChange === undefined ? {} : { onScenarioChange })}
          />
        )}
        {rate === undefined || exchangeRates === undefined ? null : (
          <FxSelector
            scenario={scenario}
            source={source}
            releaseRate={rate}
            services={exchangeRates}
            today={new Date().toISOString().slice(0, 10)}
            {...(onScenarioChange === undefined ? {} : { onScenarioChange })}
          />
        )}
      </dd>
    </div>
  )
}

interface ExchangeRateFieldProps {
  readonly scenario: ScenarioInput
  readonly rate: ExchangeRateDto
  readonly source: string
  readonly onScenarioChange?: (scenario: ScenarioInput) => void
}

/**
 * 적용하지 않은 환율 입력이다. base는 입력을 시작할 때 시나리오의 환율이다. 시나리오의 환율이 다른 경로로 바뀌면
 * base가 달라지므로 이 입력을 지운다. 따라서 환율이 이전 값으로 돌아와도 버린 입력을 다시 표시하지 않는다.
 */
interface RateDraft {
  readonly base: string | undefined
  readonly text: string
  readonly rejected: boolean
}

/**
 * 사용자 입력 환율이다. 비워 두면 기준정보 환율을 적용하고, 값을 입력하면 입력한 환율을 적용한다. 입력은 Enter 키를
 * 누르거나 칸을 벗어날 때 적용하며, 자릿수 구분 쉼표와 공백은 지운다. 0보다 큰 숫자가 아니면 적용하지 않고 사유를
 * 알린다. 적용한 뒤에도 입력 칸을 다시 만들지 않으므로 키보드 초점을 유지한다.
 */
function ExchangeRateField({ scenario, rate, source, onScenarioChange }: ExchangeRateFieldProps) {
  const copy = COPY.contextBar
  const id = useId()
  const [stored, setDraft] = useState<RateDraft>()
  if (stored !== undefined && stored.base !== scenario.exchangeRate) {
    // 렌더링 중에 버린 입력을 지우면 React가 결과를 그리기 전에 다시 렌더링한다.
    setDraft(undefined)
  }
  const draft = stored?.base === scenario.exchangeRate ? stored : undefined
  const rejected = draft?.rejected ?? false
  const unit = `${rate.currency}/${source}`
  const reference = `${groupDigits(rate.rate)}${UNIT_LABELS[unit] ?? ` ${unit}`}`
  const userRate = scenario.exchangeRate !== undefined
  const tagState = rejected ? 'rejected' : userRate ? 'user' : 'reference'
  const hint = userRate
    ? copy.userRate(reference, rate.asOf)
    : copy.referenceRate(reference, rate.asOf)

  const commit = () => {
    if (draft === undefined) {
      setDraft(undefined)
      return
    }
    const value = compactDecimalText(draft.text)
    if (value !== '' && !isExchangeRate(value)) {
      setDraft({ ...draft, rejected: true })
      return
    }
    setDraft(undefined)
    if (value !== (scenario.exchangeRate ?? '')) {
      onScenarioChange?.(withUserRate(scenario, value === '' ? undefined : value))
    }
  }

  return (
    <span className={styles.rate}>
      <label htmlFor={`${id}-rate`} className={styles.rateLabel}>
        {copy.exchangeRate}
      </label>
      <input
        id={`${id}-rate`}
        aria-label={copy.exchangeRateName(rate.currency, source)}
        className={styles.rateInput}
        inputMode="decimal"
        value={draft?.text ?? scenario.exchangeRate ?? ''}
        placeholder={groupDigits(rate.rate)}
        title={hint}
        aria-invalid={rejected}
        aria-describedby={rejected ? `${id}-rate-hint ${id}-rate-error` : `${id}-rate-hint`}
        disabled={onScenarioChange === undefined}
        onChange={(event) =>
          setDraft({ base: scenario.exchangeRate, text: event.target.value, rejected: false })
        }
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            commit()
          }
        }}
      />
      {/*
        표시 문구 3개를 한 칸에 겹쳐 두고 현재 문구만 보인다. 표시 폭은 항상 가장 긴 문구의 폭이므로, 상태가 바뀌어도
        문맥 막대의 항목이 다른 줄로 옮겨지지 않는다.
      */}
      <span className={styles.rateTag} aria-hidden="true">
        {(
          [
            ['reference', copy.referenceRateTag(rate.asOf)],
            ['user', copy.userRateTag],
            ['rejected', copy.rejectedRateTag],
          ] as const
        ).map(([state, text]) => (
          <span
            key={state}
            className={styles.rateTagText}
            data-rate-label={state}
            data-current={state === tagState}
          >
            {text}
          </span>
        ))}
      </span>
      <span id={`${id}-rate-hint`} className={styles.srOnly}>
        {hint}
      </span>
      {rejected ? (
        <span id={`${id}-rate-error`} role="alert" className={styles.rateError}>
          {copy.invalidRate}
        </span>
      ) : null}
    </span>
  )
}

function isExchangeRate(text: string): boolean {
  return text.length <= MAX_DECIMAL_TEXT_LENGTH && RATE_PATTERN.test(text) && Number(text) > 0
}

/** 작업 알림을 화면에 표시하는 시간이다. 알림은 막대 아래 화면을 가리므로 이 시간이 지나면 지운다. */
const NOTICE_DURATION_MS = 8000

/** 작업 알림이다. 같은 문구를 다시 표시해도 번호가 달라지므로 표시 시간을 새로 세고 알림 요소를 새로 만든다. */
interface Notice {
  readonly text: string
  readonly id: number
}

/** 문맥 막대의 작업 알림이다. 막대의 버튼 영역과 견적 방식 칸이 한 알림 영역을 함께 사용한다. */
interface Notices {
  readonly current: Notice | undefined
  /** 알림을 표시하고 알림 번호를 돌려준다. */
  readonly post: (text: string) => number
  /** 번호의 알림이 아직 표시 중이면 지운다. 그 뒤에 표시한 다른 작업의 알림은 그대로 둔다. */
  readonly dismiss: (id: number) => void
}

/**
 * 작업 알림 상태다. 알림을 계속 두면 막대 아래 화면을 가리고, 예를 들어 불러온 뒤 시나리오를 고쳐도 불러왔다는 알림이
 * 남는다. 따라서 알림은 8초 뒤 지운다.
 */
function useNotices(): Notices {
  const [current, setCurrent] = useState<Notice>()
  const count = useRef(0)
  const post = useCallback((text: string) => {
    count.current += 1
    const id = count.current
    setCurrent({ text, id })
    return id
  }, [])
  const dismiss = useCallback((id: number) => {
    setCurrent((notice) => (notice?.id === id ? undefined : notice))
  }, [])
  useEffect(() => {
    if (current === undefined) {
      return undefined
    }
    const timer = window.setTimeout(() => setCurrent(undefined), NOTICE_DURATION_MS)
    return () => window.clearTimeout(timer)
  }, [current])
  return { current, post, dismiss }
}

interface BarActionsProps {
  /** 현재 시나리오다. 없으면 공유 링크와 CSV 내보내기를 표시하지 않는다. */
  readonly ready: ReadyScenario | undefined
  readonly services: ContextBarServices
  readonly buildShareUrl: (scenario: ScenarioInput, view: ScenarioView) => string | Promise<string>
  readonly download: (file: ExportedFile) => void
  readonly library: ScenarioLibraryConnection | undefined
  /** 작업 알림이다. 견적 방식 칸의 전환 실패 알림도 같은 영역에 표시한다. */
  readonly notices: Notices
}

/**
 * 문맥 막대의 버튼 영역이다. 작업 결과는 한 알림 영역에 표시하고, 8초 뒤 지운다. 알림과 공유 링크 창은 막대 아래에 겹쳐
 * 표시하므로 막대 높이를 바꾸지 않는다. 시나리오 저장 창의 이름 칸에는 마지막으로 저장하거나 불러온 이름을 채운다.
 */
function BarActions({
  ready,
  services,
  buildShareUrl,
  download,
  library,
  notices,
}: BarActionsProps) {
  const copy = COPY.contextBar
  const [shareUrl, setShareUrl] = useState<string>()
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [libraryName, setLibraryName] = useState('')
  const shareButton = useRef<HTMLButtonElement>(null)
  const closeLibrary = useCallback(() => setLibraryOpen(false), [])
  const notice = notices.current
  const setMessage = (text: string) => {
    notices.post(text)
  }

  const share = async (scenario: ScenarioInput, view: ScenarioView) => {
    let url: string
    try {
      url = await buildShareUrl(scenario, view)
    } catch (error) {
      setShareUrl(undefined)
      // 하드웨어 대안을 여러 개 추가하면, 주소가 길어진다. 저장한 시나리오는 주소 대신 저장소의 ID로 공유한다.
      setMessage(
        error instanceof ApplicationError && error.code === 'SHARE_STATE_TOO_LONG'
          ? copy.shareTooLong
          : error instanceof ApplicationError
            ? error.message
            : copy.shareFailed,
      )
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

  const exportCsv = async (scenario: ScenarioInput) => {
    const result = await settle(services.exportCsv(scenario))
    if (result.ok) {
      download(result.value)
    } else {
      setMessage(withUnexpectedGuidance(copy.exportFailed(result.error.code), result.error.code))
    }
  }

  const openLibrary = () => {
    setShareUrl(undefined)
    setLibraryOpen(true)
  }

  return (
    <div className={styles.actions} onKeyDown={onKeyDown} data-testid="context-actions">
      {library === undefined ? null : (
        <button
          type="button"
          className={styles.button}
          aria-haspopup="dialog"
          aria-expanded={libraryOpen}
          onClick={openLibrary}
        >
          {copy.libraryButton}
        </button>
      )}
      {ready === undefined ? null : (
        <>
          <button
            ref={shareButton}
            type="button"
            className={styles.button}
            aria-expanded={shareUrl !== undefined}
            onClick={() => void share(ready.scenario, viewOf(ready))}
          >
            {copy.shareButton}
          </button>
          <button
            type="button"
            className={styles.button}
            onClick={() => void exportCsv(ready.scenario)}
          >
            {copy.exportButton}
          </button>
        </>
      )}
      {library === undefined || !libraryOpen ? null : (
        <ScenarioLibrary
          scenario={ready?.scenario}
          services={library.services}
          initialName={libraryName}
          onSaved={(summary) => setLibraryName(summary.name)}
          onLoaded={(loaded) => {
            library.onLoad(loaded.scenario)
            setLibraryName(loaded.name)
            setMessage(COPY.scenarioLibrary.loaded(loaded.name))
            setLibraryOpen(false)
          }}
          onClose={closeLibrary}
        />
      )}
      <div className={styles.overlay}>
        <p role="status" aria-label={copy.actionStatus} className={styles.message}>
          {/* 번호를 key로 사용해 같은 문구도 새 요소로 추가하므로, 화면 낭독기가 다시 읽는다. */}
          {notice === undefined ? null : <span key={notice.id}>{notice.text}</span>}
        </p>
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
    </div>
  )
}
