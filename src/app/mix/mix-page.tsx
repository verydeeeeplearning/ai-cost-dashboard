'use client'

import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { MixBuilder, type MixServices } from '@/presentation/components/mix-builder'
import { ScenarioGate } from '@/presentation/components/scenario-gate'
import { useScenarioStore } from '@/presentation/state/scenario-store'
import { container } from '../app-services'

const services: MixServices = {
  calculateScenario: (input: ScenarioInput) => container.calculateScenario.execute(input),
  buildDeploymentMix: (input: ScenarioInput) => container.buildDeploymentMix.execute(input),
}

export function MixPage() {
  const store = useScenarioStore()
  return (
    <ScenarioGate state={store.state} onStartWithDefault={store.startWithDefault}>
      {({ scenario }) => (
        <MixBuilder
          initialScenario={scenario}
          services={services}
          onScenarioChange={store.setScenario}
        />
      )}
    </ScenarioGate>
  )
}
