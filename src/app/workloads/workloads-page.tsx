'use client'
import { useEffect, useState } from 'react'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { ApplicationErrorDto } from '@/application/errors'
import type { ScenarioOverviewDto } from '@/application/dtos/scenario-overview'
import { useScenarioStore } from '@/presentation/state/scenario-store'
import { WorkloadsScreen, type WorkloadServices } from '@/presentation/components/workloads-screen'
import { ConditionTable } from '@/presentation/components/condition-table'
import { ScenarioGate } from '@/presentation/components/scenario-gate'
import { container } from '../app-services'
const services: WorkloadServices = {
  read: (draft) => container.readDecisionWorkloads.execute(draft),
  setBaseline: (draft) => container.setDecisionBaseline.execute(draft),
}

export function WorkloadsPage() {
  const store = useScenarioStore()
  if (store.state.status === 'draft')
    return (
      <WorkloadsScreen
        key={store.resetKey}
        draft={store.state.draft}
        services={services}
        onChange={store.setDecisionDraft}
        onReady={store.replaceScenario}
      />
    )
  return (
    <ScenarioGate state={store.state} onStartWithDefault={store.startWithDefault}>
      {({ scenario }) => <ExistingConditions scenario={scenario} onChange={store.setScenario} />}
    </ScenarioGate>
  )
}
function ExistingConditions({
  scenario,
  onChange,
}: {
  scenario: ScenarioInput
  onChange: (input: ScenarioInput) => void
}) {
  const [overview, setOverview] = useState<ScenarioOverviewDto | null>(null),
    [error, setError] = useState<ApplicationErrorDto | null>(null)
  useEffect(() => {
    let active = true
    void container.calculateScenario.execute(scenario).then((result) => {
      if (!active) return
      if (result.ok) {
        setOverview(result.value)
        setError(null)
      } else setError(result.error)
    })
    return () => {
      active = false
    }
  }, [scenario])
  return (
    <>
      <h1>업무·조건</h1>
      {error !== null ? <p role="alert">{error.message}</p> : null}
      {overview === null ? (
        <p role="status">저장한 업무 조건을 불러오는 중이다.</p>
      ) : (
        <ConditionTable
          scenario={scenario}
          overview={overview}
          issues={error?.issues ?? []}
          onChange={onChange}
        />
      )}
    </>
  )
}
