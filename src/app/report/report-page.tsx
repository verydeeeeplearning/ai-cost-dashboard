'use client'

import Link from 'next/link'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { ReportScreen, type ReportServices } from '@/presentation/components/report-screen'
import { ScenarioGate } from '@/presentation/components/scenario-gate'
import { useScenarioStore, viewOf } from '@/presentation/state/scenario-store'
import { container, scenarioHref } from '../app-services'

const services: ReportServices = {
  buildReport: (input: ScenarioInput) => container.buildReport.execute(input),
  exportJson: (input: ScenarioInput) => container.exportResultJson.execute(input),
}

/**
 * 비용 검토 보고서 화면이다. 보고서는 시나리오를 바꾸지 않으므로, 시나리오가 바뀌면 보고서를 다시 만든다. brief는 같은
 * 보고서 읽기 모델로 만든 임원 요약 1쪽이다.
 */
export function ReportPage({ variant = 'full' }: { readonly variant?: 'full' | 'brief' }) {
  const store = useScenarioStore()
  return (
    <ScenarioGate state={store.state} onStartWithDefault={store.startWithDefault}>
      {(state) => (
        <>
          <p>
            현재 입력으로 계산한 보고서다. 서버에 저장한 실행 검토와 승인은 별도로 연다.
            {state.savedRevision?.runs[0]?.status === 'completed' ? (
              <Link href={`/calculations/${state.savedRevision.runs[0].id}/report`}>
                저장한 실행 검토
              </Link>
            ) : null}
          </p>
          <ReportScreen
            scenario={state.scenario}
            services={services}
            onStartWithDefault={store.startWithDefault}
            variant={variant}
            alternateHref={scenarioHref(
              variant === 'brief' ? '/report' : '/report/brief',
              state.scenario,
              viewOf(state),
            )}
          />
        </>
      )}
    </ScenarioGate>
  )
}
