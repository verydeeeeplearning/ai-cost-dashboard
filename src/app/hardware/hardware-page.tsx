'use client'

import { useCallback, useEffect, useState } from 'react'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import {
  HardwareComparisonScreen,
  type HardwareComparisonServices,
} from '@/presentation/components/hardware-comparison-screen'
import { ScenarioGate } from '@/presentation/components/scenario-gate'
import { useScenarioStore, type ReadyScenario } from '@/presentation/state/scenario-store'
import {
  decodeHardwareState,
  encodeHardwareState,
  type HardwareScreenState,
} from '@/presentation/view-models/hardware-screen-state'
import { container, HARDWARE_PARAM, screenQuery } from '../app-services'

const services: HardwareComparisonServices = {
  compareHardware: (input, settings) => container.compareHardware.execute(input, settings),
  applyHardwareOption: (input, request) => container.applyHardwareOption.execute(input, request),
}

/**
 * 하드웨어를 적용한 시나리오로 조합 화면을 여는 주소다. 이동 막대와 같은 규칙이므로, 저장한 개정본을 열었으면, 개정본
 * ID와 보기 방식을 유지한다.
 */
function mixHrefFor(ready: ReadyScenario, scenario: ScenarioInput): string {
  return `/mix${screenQuery({ ...ready, scenario })}`
}

/** 비교 화면이 기본 조건으로 시작하는 화면 상태다. */
const NO_STATE: Partial<HardwareScreenState> = Object.freeze({})

/** 주소에 기록한 화면 상태다. 서버에서 그릴 때는 주소가 없으므로, 빈 상태다. */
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
  const [initialState, setInitialState] = useState(readState)
  const [arrival, setArrival] = useState(0)
  useEffect(() => {
    const restore = () => {
      setInitialState(readState())
      setArrival((value) => value + 1)
    }
    window.addEventListener('popstate', restore)
    return () => window.removeEventListener('popstate', restore)
  }, [])
  // 주소에서 읽은 화면 상태는 처음 만든 비교 화면에만 적용한다. 라이브러리에서 다른 시나리오나 개정본을 열면, 비교
  // 화면을 다시 만드는데, 처음 읽은 화면 상태를 다시 적용하면, 업무 묶음이 다른 시나리오는 계산하지 못하고, 업무
  // 묶음이 같아도, 비교 조건이 처음 연 시점으로 되돌아간다. 따라서 비교 화면이 화면 상태를 기록하면, 주소에서 읽은
  // 화면 상태를 폐기하고, 다시 만든 비교 화면은 기본 조건으로 시작한다.
  const recordState = useCallback((state: HardwareScreenState) => {
    writeState(state)
    setInitialState(NO_STATE)
  }, [])
  const { startWithDefault } = store
  // 시나리오를 불러오지 못해 비교 화면을 만들기 전에 기본 시나리오로 시작해도, 주소에서 읽은 화면 상태를 폐기한다.
  // 다시 만든 화면이 기본 상태를 기록하면, 주소의 화면 상태도 삭제된다.
  const startOver = useCallback(() => {
    setInitialState(NO_STATE)
    startWithDefault()
  }, [startWithDefault])
  return (
    <ScenarioGate state={store.state} onStartWithDefault={startOver}>
      {(ready) => (
        <HardwareComparisonScreen
          key={`${ready.scenario.workloadSetId}:${store.resetKey}:${arrival}`}
          initialScenario={ready.scenario}
          services={services}
          initialState={initialState}
          onStateChange={recordState}
          onStartWithDefault={startOver}
          onScenarioChange={store.setScenario}
          mixHrefFor={(scenario) => mixHrefFor(ready, scenario)}
        />
      )}
    </ScenarioGate>
  )
}
