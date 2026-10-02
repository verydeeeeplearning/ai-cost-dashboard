'use client'

import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { DecisionDraft } from '@/application/scenario/decision-draft'
import type { SelfHostCandidateDto } from '@/application/dtos/model-catalog'
import type { HardwareComparisonSettings } from '@/application/dtos/hardware-comparison-view'
import Link from 'next/link'
import {
  HardwareComparisonScreen,
  type HardwareComparisonServices,
} from '@/presentation/components/hardware-comparison-screen'
import { ScenarioGate } from '@/presentation/components/scenario-gate'
import { useScenarioStore, type ReadyScenario } from '@/presentation/state/scenario-store'
import {
  decodeHardwareState,
  encodeHardwareState,
  type HardwareScreenState,
} from '@/presentation/view-models/hardware-screen-state'
import { container, HARDWARE_PARAM, screenQuery } from '../app-services'

const services: HardwareComparisonServices = {
  compareHardware: (input, settings) => container.compareHardware.execute(input, settings),
  applyHardwareOption: (input, request) => container.applyHardwareOption.execute(input, request),
}
const draftServices: HardwareComparisonServices<DecisionDraft> = {
  compareHardware: (input, settings) => container.compareHardware.executeDraft(input, settings),
  applyHardwareOption: (input, request) =>
    container.applyHardwareOption.executeDraft(input, request),
}

function DraftHardwarePage({
  draft,
  initialState,
  onStateChange,
  onChange,
}: {
  readonly draft: DecisionDraft
  readonly initialState: Partial<HardwareScreenState>
  readonly onStateChange: (state: HardwareScreenState) => void
  readonly onChange: (draft: DecisionDraft) => void
}) {
  const [screenState, setScreenState] = useState<HardwareScreenState>({
    metric: initialState.metric ?? 'throughput',
    hidden: initialState.hidden ?? [],
    settings: initialState.settings ?? {},
  })
  const settings = screenState.settings
  const recordState = useCallback(
    (state: HardwareScreenState) => {
      setScreenState(state)
      onStateChange(state)
    },
    [onStateChange],
  )
  const [choices, setChoices] = useState<{
    workloads: readonly { id: string; name: string }[]
    models: readonly SelfHostCandidateDto[]
  }>()
  const [error, setError] = useState<string>()
  useEffect(() => {
    let cancelled = false
    void Promise.all([
      container.readDecisionWorkloads.execute(draft),
      container.listModelCatalog.execute({ releaseId: draft.releaseId }),
    ])
      .then(([workloads, catalog]) => {
        if (cancelled) return
        if (!workloads.ok || !catalog.ok) {
          setError(
            !workloads.ok ? workloads.error.message : catalog.ok ? '' : catalog.error.message,
          )
          return
        }
        setChoices({
          workloads: workloads.value.workloads.map((row) => ({
            id: row.workloadId,
            name: row.name,
          })),
          models: (catalog.value.selfHostCandidates ?? []).filter(
            (row) => row.hardwareIds.length > 0,
          ),
        })
      })
      .catch(() => {
        if (!cancelled) setError('GPU 비교 자료를 불러오지 못했다.')
      })
    return () => {
      cancelled = true
    }
  }, [draft])
  const select = (next: HardwareComparisonSettings) => {
    recordState({ ...screenState, settings: next })
  }
  return (
    <>
      <p>
        최초 기준을 만들기 전에 GPU를 비교할 업무와 측정 모델을 선택한다. 수요가 부족하면{' '}
        <Link href="/workloads">업무·조건</Link>에서 입력한다.
      </p>
      {error === undefined ? null : <p role="alert">{error}</p>}
      <label>
        GPU 비교 업무
        <select
          value={settings.workloadId ?? ''}
          onChange={(event) =>
            select({
              ...settings,
              workloadId: event.target.value || undefined,
              apiOptionId: undefined,
            })
          }
        >
          <option value="">업무 선택</option>
          {choices?.workloads.map((row) => (
            <option key={row.id} value={row.id}>
              {row.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        GPU 측정 모델
        <select
          value={settings.modelKey ?? ''}
          onChange={(event) => {
            const {
              hardware: _hardware,
              precision: _precision,
              scenarioId: _scenario,
              ...rest
            } = settings
            void _hardware
            void _precision
            void _scenario
            select({ ...rest, modelKey: event.target.value || undefined })
          }}
        >
          <option value="">모델 선택</option>
          {choices?.models.map((row) => (
            <option key={row.benchmarkModelKey} value={row.benchmarkModelKey}>
              {row.name}
            </option>
          ))}
        </select>
      </label>
      {settings.workloadId === undefined || settings.modelKey === undefined ? (
        <p>업무와 모델을 명시적으로 선택하면 측정 곡선을 비교한다.</p>
      ) : (
        <HardwareComparisonScreen
          key={`${settings.workloadId}:${settings.modelKey}`}
          initialScenario={draft}
          services={draftServices}
          initialState={screenState}
          onStateChange={recordState}
          onScenarioChange={onChange}
          mixHrefFor={() => '/workloads'}
        />
      )}
    </>
  )
}

/**
 * 하드웨어를 적용한 시나리오로 조합 화면을 여는 주소다. 이동 막대와 같은 규칙이므로, 저장한 개정본을 열었으면, 개정본
 * ID와 보기 방식을 유지한다.
 */
function mixHrefFor(ready: ReadyScenario, scenario: ScenarioInput): string {
  return `/mix${screenQuery({ ...ready, scenario })}`
}

/** 비교 화면이 기본 조건으로 시작하는 화면 상태다. */
const NO_STATE: Partial<HardwareScreenState> = Object.freeze({})

/** 주소에 기록한 화면 상태다. 서버에서 그릴 때는 주소가 없으므로, 빈 상태다. */
function readState(): Partial<HardwareScreenState> {
  if (typeof window === 'undefined') {
    return {}
  }
  return decodeHardwareState(new URLSearchParams(window.location.search).get(HARDWARE_PARAM) ?? '')
}

/** 화면 상태를 현재 주소에 기록한다. 새 기록을 만들지 않고 현재 기록을 바꾸며, 시나리오 상태는 유지한다. */
function writeState(state: HardwareScreenState): void {
  const url = new URL(window.location.href)
  const text = encodeHardwareState(state)
  if (text === '') {
    url.searchParams.delete(HARDWARE_PARAM)
  } else {
    url.searchParams.set(HARDWARE_PARAM, text)
  }
  window.history.replaceState(window.history.state, '', url)
}

export function HardwarePage() {
  const store = useScenarioStore()
  const searchParams = useSearchParams()
  const [initialState, setInitialState] = useState(() =>
    decodeHardwareState(searchParams.get(HARDWARE_PARAM) ?? ''),
  )
  const [arrival, setArrival] = useState(0)
  useEffect(() => {
    const restore = () => {
      setInitialState(readState())
      setArrival((value) => value + 1)
    }
    window.addEventListener('popstate', restore)
    return () => window.removeEventListener('popstate', restore)
  }, [])
  // 주소에서 읽은 화면 상태는 처음 만든 비교 화면에만 적용한다. 라이브러리에서 다른 시나리오나 개정본을 열면, 비교
  // 화면을 다시 만드는데, 처음 읽은 화면 상태를 다시 적용하면, 업무 묶음이 다른 시나리오는 계산하지 못하고, 업무
  // 묶음이 같아도, 비교 조건이 처음 연 시점으로 되돌아간다. 따라서 비교 화면이 화면 상태를 기록하면, 주소에서 읽은
  // 화면 상태를 폐기하고, 다시 만든 비교 화면은 기본 조건으로 시작한다.
  const recordState = useCallback((state: HardwareScreenState) => {
    writeState(state)
    setInitialState(NO_STATE)
  }, [])
  const { startWithDefault } = store
  // 시나리오를 불러오지 못해 비교 화면을 만들기 전에 기본 시나리오로 시작해도, 주소에서 읽은 화면 상태를 폐기한다.
  // 다시 만든 화면이 기본 상태를 기록하면, 주소의 화면 상태도 삭제된다.
  const startOver = useCallback(() => {
    setInitialState(NO_STATE)
    startWithDefault()
  }, [startWithDefault])
  if (store.state.status === 'draft')
    return (
      <DraftHardwarePage
        key={`${store.state.draft.workloadSetId}:${store.resetKey}:${arrival}`}
        draft={store.state.draft}
        initialState={initialState}
        onStateChange={recordState}
        onChange={store.setDecisionDraft}
      />
    )
  return (
    <ScenarioGate state={store.state} onStartWithDefault={startOver}>
      {(ready) => (
        <HardwareComparisonScreen
          key={`${ready.scenario.workloadSetId}:${store.resetKey}:${arrival}`}
          initialScenario={ready.scenario}
          services={services}
          initialState={initialState}
          onStateChange={recordState}
          onStartWithDefault={startOver}
          onScenarioChange={store.setScenario}
          mixHrefFor={(scenario) => mixHrefFor(ready, scenario)}
          crossoverHrefFor={(scenario, settings) => {
            const query = new URLSearchParams(screenQuery({ ...ready, scenario }))
            if (settings.selfHostOptionId !== undefined) query.set('gpu', settings.selfHostOptionId)
            if (settings.apiOptionId !== undefined) query.set('api', settings.apiOptionId)
            if (settings.workloadId !== undefined) query.set('workload', settings.workloadId)
            return `/crossover?${query}`
          }}
        />
      )}
    </ScenarioGate>
  )
}
