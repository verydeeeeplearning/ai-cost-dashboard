'use client'

import type { CrossoverSettings } from '@/application/dtos/crossover-view'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { CrossoverScreen, type CrossoverServices } from '@/presentation/components/crossover-screen'
import { ScenarioGate } from '@/presentation/components/scenario-gate'
import { container, writeScenarioToUrl } from '../app-services'
import { useInitialScenario } from '../use-initial-scenario'

const services: CrossoverServices = {
  calculateScenario: (input: ScenarioInput) => container.calculateScenario.execute(input),
  analyzeCrossover: (input: ScenarioInput, settings: CrossoverSettings) =>
    container.analyzeCrossover.execute(input, settings),
  importMeasurements: (text: string, releaseId: string) =>
    container.importThroughputMeasurements.execute(text, releaseId),
}

export function CrossoverPage() {
  const [initial, startWithDefault] = useInitialScenario()
  return (
    <ScenarioGate state={initial} onStartWithDefault={startWithDefault}>
      {({ scenario }) => (
        <CrossoverScreen
          initialScenario={scenario}
          services={services}
          onScenarioChange={writeScenarioToUrl}
        />
      )}
    </ScenarioGate>
  )
}
