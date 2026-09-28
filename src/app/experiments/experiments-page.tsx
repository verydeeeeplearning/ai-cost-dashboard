'use client'
import dynamic from 'next/dynamic'

import type { ScenarioInput } from '@/application/dtos/scenario-input'
import {
  ExperimentsScreen,
  type ExperimentsServices,
} from '@/presentation/components/experiments-screen'
import { ScenarioGate } from '@/presentation/components/scenario-gate'
import { useScenarioStore } from '@/presentation/state/scenario-store'
import { container } from '../app-services'

const services: ExperimentsServices = {
  calculateScenario: (input: ScenarioInput) => container.calculateScenario.execute(input),
  runExperiments: (input: ScenarioInput) => container.runOptimizationExperiments.execute(input),
}

const ExperimentSaveControls = dynamic(
  () => import('../experiment-save-controls').then((module) => module.ExperimentSaveControls),
  { ssr: false },
)

export function ExperimentsPage({ authEnabled = false }: { readonly authEnabled?: boolean }) {
  const store = useScenarioStore()
  return (
    <ScenarioGate state={store.state} onStartWithDefault={store.startWithDefault}>
      {({ scenario }) => (
        <>
          {/* 견적 방식을 바꾸거나 저장한 시나리오를 불러오면, 입력 상태도 다시 시작한다. */}
          <ExperimentsScreen
            key={`${scenario.workloadSetId}:${store.resetKey}`}
            initialScenario={scenario}
            services={services}
            onScenarioChange={store.setScenario}
            onStartWithDefault={store.startWithDefault}
          />
          {authEnabled ? <ExperimentSaveControls /> : null}
        </>
      )}
    </ScenarioGate>
  )
}
