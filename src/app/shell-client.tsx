'use client'

import { usePathname } from 'next/navigation'
import { useCallback, useMemo } from 'react'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { ContextBar, type ContextBarServices } from '@/presentation/components/context-bar'
import { NavRail } from '@/presentation/components/nav-rail'
import { useScenarioStore, viewOf } from '@/presentation/state/scenario-store'
import { buildShareUrl, container, scenarioQuery } from './app-services'

const barServices: ContextBarServices = {
  calculateScenario: (input: ScenarioInput) => container.calculateScenario.execute(input),
  exportCsv: (input: ScenarioInput) => container.exportResultCsv.execute(input),
  switchWorkloadSet: (input: ScenarioInput, workloadSetId: string) =>
    container.switchWorkloadSet.execute(input, workloadSetId),
}

/** 이동 막대의 링크에 현재 시나리오와 보기 상태를 붙인다. */
export function NavRailClient() {
  const pathname = usePathname()
  const { state } = useScenarioStore()
  const query = useMemo(
    () => (state.status === 'ready' ? scenarioQuery(state.scenario, viewOf(state)) : ''),
    [state],
  )
  const hrefFor = useCallback((path: string) => `${path}${query}`, [query])
  return <NavRail currentPath={pathname} hrefFor={hrefFor} />
}

/** 문맥 막대에 현재 시나리오, 시나리오 변경, 유스케이스를 연결한다. */
export function ContextBarClient() {
  const { state, setScenario } = useScenarioStore()
  return (
    <ContextBar
      state={state}
      services={barServices}
      onScenarioChange={setScenario}
      buildShareUrl={buildShareUrl}
    />
  )
}
