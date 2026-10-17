'use client'

import { useCallback, useEffect, useState } from 'react'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { DecisionDraft } from '@/application/scenario/decision-draft'
import type { HardwareComparisonSettings } from '@/application/dtos/hardware-comparison-view'
import { encodeHardwareState } from '@/presentation/view-models/hardware-screen-state'
import type { SaveResultDto } from '@/application/platform/dtos/projects'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { browserSessionToken } from '../saved-scenario-services'
import {
  ModelPerformanceScreen,
  type ModelPerformanceServices,
} from '@/presentation/components/model-performance-screen'
import { ScenarioGate } from '@/presentation/components/scenario-gate'
import { useScenarioStore, type ReadyScenario } from '@/presentation/state/scenario-store'
import {
  decodeModelsState,
  encodeModelsState,
  type ModelsScreenState,
} from '@/presentation/view-models/models-screen-state'
import { container, MODELS_PARAM, screenQuery } from '../app-services'

const services: ModelPerformanceServices = {
  metrSnapshotId: async (suite) =>
    (
      await (
        await import('@/infrastructure/reference-data/pinned-metr-time-horizon-reader')
      ).getPinnedMetrTimeHorizonDocument(suite)
    ).snapshotId,
  compareVersionedModelPerformance: (input, settings) =>
    container.compareModelPerformance.executeVersioned(input, settings),
  adoptPerformance: (input, selection, date) =>
    container.applyApiCandidate.adoptPerformance(input, selection, date),
  applyApiCandidate: (input, request) => container.applyApiCandidate.execute(input, request),
  catalog: { listModelCatalog: (query) => container.listModelCatalog.execute(query) },
  currentReleaseId: async () => (await container.resolveCurrentDataBundle.execute()).priceReleaseId,
  currentSnapshotId: (source) => container.currentModelPerformance(source),
  compareModelPerformance: (input, settings) =>
    container.compareModelPerformance.execute(input, settings),
}
const draftServices: ModelPerformanceServices<DecisionDraft> = {
  metrSnapshotId: services.metrSnapshotId,
  compareVersionedModelPerformance: (draft, settings) =>
    container.compareModelPerformance.executeDraftVersioned(draft, settings),
  adoptPerformance: (input, selection, date) =>
    container.applyApiCandidate.adoptPerformance(input, selection, date),
  applyApiCandidate: (input, request) => container.applyApiCandidate.execute(input, request),
  catalog: services.catalog,
  currentReleaseId: services.currentReleaseId,
  currentSnapshotId: services.currentSnapshotId,
  compareModelPerformance: (draft, settings) =>
    container.compareModelPerformance.executeDraft(draft, settings),
}

/** 모델을 적용한 시나리오로 조합 화면을 여는 주소다. 이동 막대와 같은 규칙이다. */
function mixHrefFor(ready: ReadyScenario, scenario: ScenarioInput): string {
  return `/mix${screenQuery({ ...ready, scenario })}`
}
function hardwareHref(settings: HardwareComparisonSettings, query = ''): string {
  const params = new URLSearchParams(query)
  params.set('hw', encodeHardwareState({ metric: 'throughput', hidden: [], settings }))
  return `/hardware?${params}`
}

const NO_STATE: Partial<ModelsScreenState> = Object.freeze({})

/** 주소에 기록한 화면 상태다. 서버에서 그릴 때는 주소가 없으므로, 빈 상태다. */
function readState(): Partial<ModelsScreenState> {
  if (typeof window === 'undefined') {
    return {}
  }
  return decodeModelsState(new URLSearchParams(window.location.search).get(MODELS_PARAM) ?? '')
}

/** 화면 상태를 현재 주소에 기록한다. 새 기록을 만들지 않고 현재 기록을 바꾸며, 시나리오 상태는 유지한다. */
function writeState(state: ModelsScreenState): void {
  const url = new URL(window.location.href)
  const text = encodeModelsState(state)
  if (text === '') {
    url.searchParams.delete(MODELS_PARAM)
  } else {
    url.searchParams.set(MODELS_PARAM, text)
  }
  window.history.replaceState(window.history.state, '', url)
}

/**
 * 모델 성능 비교 화면이다. 하드웨어 비교 화면과 같이, 주소에서 읽은 화면 상태는 처음 만든 화면에만 적용하고, 화면이
 * 상태를 기록하면 폐기한다. 따라서 다른 시나리오를 열어 화면을 다시 만들면, 기본 조건으로 시작한다.
 */
export function ModelsPage() {
  const store = useScenarioStore()
  const [initialState, setInitialState] = useState(readState)
  const [arrival, setArrival] = useState(0)
  useEffect(() => {
    const restore = () => {
      setInitialState(readState())
      setArrival((value) => value + 1)
    }
    window.addEventListener('popstate', restore)
    return () => window.removeEventListener('popstate', restore)
  }, [])
  const recordState = useCallback((state: ModelsScreenState) => {
    writeState(state)
    setInitialState(NO_STATE)
  }, [])
  const { startWithDefault } = store
  const startOver = useCallback(() => {
    setInitialState(NO_STATE)
    startWithDefault()
  }, [startWithDefault])
  if (store.state.status === 'draft')
    return (
      <ModelPerformanceScreen
        key={`${store.state.draft.workloadSetId}:${store.resetKey}:${arrival}`}
        initialScenario={store.state.draft}
        services={draftServices}
        initialState={initialState}
        onStateChange={recordState}
        onStartWithDefault={startOver}
        onScenarioChange={store.setDecisionDraft}
        onComparisonChange={store.startComparison}
        hardwareHrefFor={hardwareHref}
      />
    )
  return (
    <ScenarioGate state={store.state} onStartWithDefault={startOver}>
      {(ready) => (
        <ModelPerformanceScreen
          key={`${ready.scenario.workloadSetId}:${store.resetKey}:${arrival}`}
          initialScenario={ready.scenario}
          services={services}
          initialState={initialState}
          onStateChange={recordState}
          onStartWithDefault={startOver}
          onScenarioChange={store.setScenario}
          onComparisonChange={async (scenario) => {
            if (ready.savedRevision === undefined) {
              store.startComparison(scenario)
              return
            }
            const api = new PlatformApiClient({ getToken: browserSessionToken })
            const saved = await api.request<SaveResultDto>(
              `/api/scenarios/${ready.savedRevision.scenarioId}/fork`,
              {
                method: 'POST',
                body: {
                  sourceRevisionId: ready.savedRevision.id,
                  purpose: 'price_refresh',
                  name: `${ready.savedRevision.scenario.name} 모델 비교`.slice(0, 100),
                  referenceReleaseId: scenario.releaseId,
                  comparisonInput: scenario,
                },
              },
            )
            store.startComparison(saved.revision.input, saved.revision, ready.scenario)
          }}
          mixHrefFor={(scenario) => mixHrefFor(ready, scenario)}
          hardwareHrefFor={(settings) => hardwareHref(settings, screenQuery(ready))}
        />
      )}
    </ScenarioGate>
  )
}
