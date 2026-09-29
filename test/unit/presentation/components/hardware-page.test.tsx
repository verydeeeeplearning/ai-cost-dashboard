import { render } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { HardwarePage } from '@/app/hardware/hardware-page'
import type { HardwareComparisonScreen } from '@/presentation/components/hardware-comparison-screen'
import {
  encodeHardwareState,
  type HardwareScreenState,
} from '@/presentation/view-models/hardware-screen-state'
import { syntheticScenario, taskScenario } from '../../../support/application'

// 페이지는 시나리오 저장소와 비교 화면을 연결하므로, 두 모듈을 대역으로 바꾼다. 비교 화면 대역은 실제 화면처럼 처음
// 그릴 때 받은 화면 상태로 설정을 정하고, 정한 화면 상태를 기록한다.
const fake = vi.hoisted(() => ({
  mounts: [] as HardwareScreenState[],
  store: undefined as unknown,
}))

vi.mock('@/app/app-services', () => ({
  container: {},
  HARDWARE_PARAM: 'hw',
  scenarioHref: (path: string) => path,
}))

vi.mock('@/presentation/state/scenario-store', () => ({
  useScenarioStore: () => fake.store,
}))

vi.mock('@/presentation/components/hardware-comparison-screen', async () => {
  const { useEffect, useState } = await import('react')
  return {
    HardwareComparisonScreen: ({
      initialState,
      onStateChange,
    }: Parameters<typeof HardwareComparisonScreen>[0]) => {
      const [state] = useState<HardwareScreenState>(() => ({
        metric: initialState?.metric ?? 'throughput',
        hidden: initialState?.hidden ?? [],
        settings: initialState?.settings ?? {},
      }))
      useEffect(() => {
        fake.mounts.push(state)
      }, [state])
      useEffect(() => {
        onStateChange?.(state)
      }, [state, onStateChange])
      return null
    },
  }
})

/** 시나리오를 연 저장소다. resetKey는 라이브러리에서 다른 시나리오나 개정본을 열 때마다 1씩 늘어난다. */
function openStore(scenario: ScenarioInput, resetKey: number) {
  fake.store = {
    state: { status: 'ready', scenario },
    resetKey,
    startWithDefault: () => {},
    setScenario: () => {},
  }
}

const DEFAULT_STATE: HardwareScreenState = { metric: 'throughput', hidden: [], settings: {} }

/** 대상 업무 analysis와 1M 토큰당 비용 지표를 기록한 공유 주소의 비교 조건이다. */
const SHARED_STATE: HardwareScreenState = {
  metric: 'costPerMillion',
  hidden: [],
  settings: { workloadId: 'analysis' },
}

beforeEach(() => {
  fake.mounts.length = 0
  window.history.replaceState(
    null,
    '',
    `/hardware?${new URLSearchParams({ hw: encodeHardwareState(SHARED_STATE) })}`,
  )
})

describe('HardwarePage 주소의 비교 조건', () => {
  it.each<[string, ScenarioInput]>([
    ['업무 묶음이 다른 시나리오', taskScenario()],
    ['업무 묶음이 같은 시나리오', syntheticScenario({ pricingCondition: 'on_demand' })],
  ])(
    '주소의 비교 조건은 처음 그린 비교 화면에만 적용하고, 라이브러리에서 %s를 열어 다시 만든 비교 화면은 기본 조건으로 시작한다',
    (_label, next) => {
      // Arrange
      openStore(syntheticScenario(), 0)
      const { rerender } = render(<HardwarePage />)

      // Act
      openStore(next, 1)
      rerender(<HardwarePage />)

      // Assert
      expect(fake.mounts).toEqual([SHARED_STATE, DEFAULT_STATE])
      expect(new URLSearchParams(window.location.search).has('hw')).toBe(false)
    },
  )
})
