'use client'

import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { ApplicationError } from '@/application/errors'
import { SHARE_STATE_VERSION } from '@/application/ports/share-state-codec'
import { createContainer } from '@/infrastructure/config/container'
import type { ScenarioLoadState } from '@/presentation/components/scenario-gate'

/** 브라우저에서 사용하는 유스케이스와 어댑터다. 계산은 브라우저에서 실행한다. */
export const container = createContainer()

/** 주소의 시나리오 상태 파라미터 이름이다. */
export const SCENARIO_PARAM = 's'

export type InitialScenario = ScenarioLoadState

/**
 * 첫 시나리오를 정한다. 주소에 시나리오 상태가 있으면 복원하고, 없으면 기본 시나리오를 만든다.
 * 손상된 상태는 기본값으로 대체하지 않고 오류로 알린다.
 */
export async function loadInitialScenario(search: string): Promise<InitialScenario> {
  const encoded = new URLSearchParams(search).get(SCENARIO_PARAM)
  if (encoded !== null) {
    try {
      return { status: 'ready', scenario: container.shareStateCodec.decode(encoded).scenario }
    } catch (error) {
      if (error instanceof ApplicationError) {
        return {
          status: 'error',
          error: { code: error.code, message: error.message, issues: error.issues },
        }
      }
      throw error
    }
  }
  return loadDefaultScenario()
}

export async function loadDefaultScenario(): Promise<InitialScenario> {
  const result = await container.createDefaultScenario.execute()
  return result.ok
    ? { status: 'ready', scenario: result.value }
    : { status: 'error', error: result.error }
}

/**
 * 현재 주소에 시나리오 상태를 기록한다. 새 기록을 만들지 않고 현재 기록을 바꾼다.
 * 공유 문자열로 만들 수 없는 상태이면 이전 상태가 남지 않도록 주소에서 시나리오 상태를 지운다.
 */
export function writeScenarioToUrl(scenario: ScenarioInput): void {
  let encoded: string
  try {
    encoded = container.shareStateCodec.encode({ version: SHARE_STATE_VERSION, scenario })
  } catch (error) {
    if (error instanceof ApplicationError) {
      clearScenarioFromUrl()
      return
    }
    throw error
  }
  const url = new URL(window.location.href)
  url.searchParams.set(SCENARIO_PARAM, encoded)
  window.history.replaceState(window.history.state, '', url)
}

export function clearScenarioFromUrl(): void {
  const url = new URL(window.location.href)
  url.searchParams.delete(SCENARIO_PARAM)
  window.history.replaceState(window.history.state, '', url)
}
