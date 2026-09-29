'use client'

import { useCallback, useState } from 'react'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import {
  HardwareComparisonScreen,
  type HardwareComparisonServices,
} from '@/presentation/components/hardware-comparison-screen'
import { ScenarioGate } from '@/presentation/components/scenario-gate'
import { useScenarioStore } from '@/presentation/state/scenario-store'
import {
  decodeHardwareState,
  encodeHardwareState,
  type HardwareScreenState,
} from '@/presentation/view-models/hardware-screen-state'
import { container, HARDWARE_PARAM, scenarioHref } from '../app-services'

const services: HardwareComparisonServices = {
  compareHardware: (input, settings) => container.compareHardware.execute(input, settings),
  applyHardwareOption: (input, request) => container.applyHardwareOption.execute(input, request),
}

/** 하드웨어를 적용한 시나리오로 조합 화면을 여는 주소다. */
const mixHrefFor = (scenario: ScenarioInput) => scenarioHref('/mix', scenario)

/** 주소에 기록한 화면 상태다. 서버에서 그릴 때는 주소가 없으므로 빈 상태다. */
function readState(): Partial<HardwareScreenState> {
  if (typeof window === 'undefined') {
    return {}
  }
  return decodeHardwareState(new URLSearchParams(window.location.search).get(HARDWARE_PARAM) ?? '')
}

/** 화면 상태를 현재 주소에 기록한다. 새 기록을 만들지 않고 현재 기록을 바꾸며, 시나리오 상태는 유지한다. */
function writeState(state: HardwareScreenState): void {
  const url = new URL(window.location.href)
  const text = encodeHardwareState(state)
  if (text === '') {
    url.searchParams.delete(HARDWARE_PARAM)
  } else {
    url.searchParams.set(HARDWARE_PARAM, text)
  }
  window.history.replaceState(window.history.state, '', url)
}

export function HardwarePage() {
  const store = useScenarioStore()
  const [initialState] = useState(readState)
  const recordState = useCallback((state: HardwareScreenState) => writeState(state), [])
  return (
    <ScenarioGate state={store.state} onStartWithDefault={store.startWithDefault}>
      {({ scenario }) => (
        <HardwareComparisonScreen
          key={`${scenario.workloadSetId}:${store.resetKey}`}
          initialScenario={scenario}
          services={services}
          initialState={initialState}
          onStateChange={recordState}
          onStartWithDefault={store.startWithDefault}
          onScenarioChange={store.setScenario}
          mixHrefFor={mixHrefFor}
        />
      )}
    </ScenarioGate>
  )
}
