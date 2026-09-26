'use client'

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

export function ExperimentsPage() {
  const store = useScenarioStore()
  return (
    <ScenarioGate state={store.state} onStartWithDefault={store.startWithDefault}>
      {({ scenario }) => (
        // 화면은 시나리오를 입력 상태로 복사하므로, 문맥 막대에서 견적 방식을 바꾸거나 저장한 시나리오를 불러오면
        // 새 시나리오로 다시 시작한다.
        <ExperimentsScreen
          key={`${scenario.workloadSetId}:${store.revision}`}
          initialScenario={scenario}
          services={services}
          onScenarioChange={store.setScenario}
          onStartWithDefault={store.startWithDefault}
        />
      )}
    </ScenarioGate>
  )
}
