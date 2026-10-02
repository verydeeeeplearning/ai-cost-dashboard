'use client'

import { useSearchParams } from 'next/navigation'

import type { CrossoverSettings } from '@/application/dtos/crossover-view'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { CrossoverScreen, type CrossoverServices } from '@/presentation/components/crossover-screen'
import { ScenarioGate } from '@/presentation/components/scenario-gate'
import { useScenarioStore } from '@/presentation/state/scenario-store'
import { container } from '../app-services'

const services: CrossoverServices = {
  calculateScenario: (input: ScenarioInput) => container.calculateScenario.execute(input),
  analyzeCrossover: (input: ScenarioInput, settings: CrossoverSettings) =>
    container.analyzeCrossover.execute(input, settings),
  importMeasurements: (text: string, releaseId: string) =>
    container.importThroughputMeasurements.execute(text, releaseId),
}

function readContext(params: Pick<URLSearchParams, 'get'>): CrossoverSettings {
  const value = (name: string) => {
    const text = params.get(name)
    return text !== null &&
      text.length > 0 &&
      text.length <= 200 &&
      !/[\u0000-\u001f\u007f]/.test(text)
      ? text
      : undefined
  }
  return {
    selfHostOptionId: value('gpu'),
    apiOptionId: value('api'),
    workloadId: value('workload'),
  }
}

export function CrossoverPage() {
  const store = useScenarioStore()
  const params = useSearchParams()
  const context = readContext(params)
  return (
    <ScenarioGate state={store.state} onStartWithDefault={store.startWithDefault}>
      {({ scenario }) => (
        // 화면은 시나리오를 입력 상태로 복사하므로, 문맥 막대에서 견적 방식을 바꾸거나 저장한 시나리오를 불러오면
        // 새 시나리오로 다시 시작한다.
        <CrossoverScreen
          key={`${scenario.workloadSetId}:${store.resetKey}:${context.selfHostOptionId ?? ''}:${context.apiOptionId ?? ''}:${context.workloadId ?? ''}`}
          initialScenario={scenario}
          initialSettings={context}
          services={services}
          onScenarioChange={store.setScenario}
          onStartWithDefault={store.startWithDefault}
        />
      )}
    </ScenarioGate>
  )
}
