'use client'

import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { MixBuilder, type MixServices } from '@/presentation/components/mix-builder'
import { ScenarioGate } from '@/presentation/components/scenario-gate'
import { container, writeScenarioToUrl } from '../app-services'
import { useInitialScenario } from '../use-initial-scenario'

const services: MixServices = {
  calculateScenario: (input: ScenarioInput) => container.calculateScenario.execute(input),
  buildDeploymentMix: (input: ScenarioInput) => container.buildDeploymentMix.execute(input),
}

export function MixPage() {
  const [initial, startWithDefault] = useInitialScenario()
  return (
    <ScenarioGate state={initial} onStartWithDefault={startWithDefault}>
      {({ scenario }) => (
        <MixBuilder
          initialScenario={scenario}
          services={services}
          onScenarioChange={writeScenarioToUrl}
        />
      )}
    </ScenarioGate>
  )
}
