'use client'

import { useCallback, useMemo } from 'react'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import {
  DecisionSummaryScreen,
  type SummaryServices,
  type SummaryViewState,
} from '@/presentation/components/decision-summary-screen'
import { ScenarioGate, type ReadyScenario } from '@/presentation/components/scenario-gate'
import { buildShareUrl, container, scenarioHref, writeScenarioToUrl } from './app-services'
import { useInitialScenario } from './use-initial-scenario'

const services: SummaryServices = {
  calculateScenario: (input: ScenarioInput) => container.calculateScenario.execute(input),
  composeDecisionSummary: (input: ScenarioInput) => container.composeDecisionSummary.execute(input),
  buildDeploymentMix: (input: ScenarioInput) => container.buildDeploymentMix.execute(input),
  exportCsv: (input: ScenarioInput) => container.exportResultCsv.execute(input),
}

export function SummaryPage() {
  const [initial, startWithDefault] = useInitialScenario()
  return (
    <ScenarioGate state={initial} onStartWithDefault={startWithDefault}>
      {(state) => <SummaryContent state={state} />}
    </ScenarioGate>
  )
}

function SummaryContent({ state }: { readonly state: ReadyScenario }) {
  const { scenario } = state
  const onStateChange = useCallback(
    (view: SummaryViewState) => writeScenarioToUrl(scenario, view),
    [scenario],
  )
  const editHref = useMemo(() => scenarioHref('/mix', scenario), [scenario])
  return (
    <DecisionSummaryScreen
      scenario={scenario}
      services={services}
      {...(state.viewMode === undefined ? {} : { initialViewMode: state.viewMode })}
      {...(state.questionType === undefined ? {} : { initialQuestion: state.questionType })}
      onStateChange={onStateChange}
      buildShareUrl={buildShareUrl}
      editHref={editHref}
    />
  )
}
