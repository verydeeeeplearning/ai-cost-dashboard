'use client'

import { useEffect, useMemo, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { ReviewHome } from '@/presentation/components/review-home'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import {
  DecisionSummaryScreen,
  type SummaryServices,
  type SummaryViewState,
} from '@/presentation/components/decision-summary-screen'
import { ScenarioGate } from '@/presentation/components/scenario-gate'
import { useScenarioStore, viewOf, type ReadyScenario } from '@/presentation/state/scenario-store'
import { container, scenarioHref } from './app-services'

const services: SummaryServices = {
  calculateScenario: (input: ScenarioInput) => container.calculateScenario.execute(input),
  composeDecisionSummary: (input: ScenarioInput) => container.composeDecisionSummary.execute(input),
  buildDeploymentMix: (input: ScenarioInput) => container.buildDeploymentMix.execute(input),
}

export function SummaryPage() {
  const store = useScenarioStore()
  const router = useRouter()
  const startSequence = useRef(0)
  useEffect(
    () => () => {
      startSequence.current += 1
    },
    [store.resetKey],
  )
  if (store.state.status === 'draft')
    return (
      <ReviewHome
        hasDraft={store.state.draft.workloadSetId !== null}
        onStartNew={async () => {
          const sequence = ++startSequence.current
          const current = await container.resolveCurrentDataBundle.execute()
          if (sequence !== startSequence.current) return
          store.startNewReview(current.priceReleaseId)
          router.push('/workloads')
        }}
      />
    )
  return (
    <ScenarioGate state={store.state} onStartWithDefault={store.startWithDefault}>
      {(state) => (
        // 저장한 시나리오를 불러오면 예산 입력처럼 화면이 가진 입력 상태를 새로 시작한다.
        <SummaryContent
          key={store.resetKey}
          state={state}
          onStateChange={store.setView}
          onScenarioChange={store.setScenario}
          onStartWithDefault={store.startWithDefault}
        />
      )}
    </ScenarioGate>
  )
}

function SummaryContent({
  state,
  onStateChange,
  onScenarioChange,
  onStartWithDefault,
}: {
  readonly state: ReadyScenario
  readonly onStateChange: (view: SummaryViewState) => void
  readonly onScenarioChange: (scenario: ScenarioInput) => void
  readonly onStartWithDefault: () => void
}) {
  const editHref = useMemo(() => scenarioHref('/mix', state.scenario, viewOf(state)), [state])
  return (
    <DecisionSummaryScreen
      scenario={state.scenario}
      services={services}
      {...(state.viewMode === undefined ? {} : { initialViewMode: state.viewMode })}
      onStateChange={onStateChange}
      onScenarioChange={onScenarioChange}
      onStartWithDefault={onStartWithDefault}
      editHref={editHref}
    />
  )
}
