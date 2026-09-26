'use client'

import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { ReportScreen, type ReportServices } from '@/presentation/components/report-screen'
import { ScenarioGate } from '@/presentation/components/scenario-gate'
import { useScenarioStore } from '@/presentation/state/scenario-store'
import { container } from '../app-services'

const services: ReportServices = {
  buildReport: (input: ScenarioInput) => container.buildReport.execute(input),
  exportJson: (input: ScenarioInput) => container.exportResultJson.execute(input),
}

/** 비용 검토 보고서 화면이다. 보고서는 시나리오를 바꾸지 않으므로, 시나리오가 바뀌면 보고서를 다시 만든다. */
export function ReportPage() {
  const store = useScenarioStore()
  return (
    <ScenarioGate state={store.state} onStartWithDefault={store.startWithDefault}>
      {({ scenario }) => (
        <ReportScreen
          scenario={scenario}
          services={services}
          onStartWithDefault={store.startWithDefault}
        />
      )}
    </ScenarioGate>
  )
}
