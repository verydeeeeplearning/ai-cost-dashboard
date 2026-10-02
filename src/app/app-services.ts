'use client'

import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { createDecisionDraft } from '@/application/scenario/decision-draft'
import { ApplicationError } from '@/application/errors'
import { SHARE_STATE_VERSION } from '@/application/ports/share-state-codec'
import { createContainer } from '@/infrastructure/config/container'
import {
  viewOf,
  type ReadyScenario,
  type ScenarioLoadState,
  type ScenarioView,
} from '@/presentation/state/scenario-store'

/** 브라우저에서 사용하는 유스케이스와 어댑터다. 계산은 브라우저에서 실행한다. */
export const container = createContainer({
  // 공개 빌드의 기준정보 방식이다. 설정하지 않으면 앱에 포함한 번들을 사용한다(2C 단계 3).
  catalogMode: process.env.NEXT_PUBLIC_CATALOG_MODE === 'http' ? 'http' : 'bundled',
  performanceContext: () => {
    const organizationId = currentOrganizationId()
    const actorUserId =
      typeof window === 'undefined'
        ? undefined
        : (window as unknown as { Clerk?: { user?: { id: string } } }).Clerk?.user?.id
    return organizationId === null || actorUserId === undefined
      ? undefined
      : { organizationId, actorUserId }
  },
})

/** 다른 조직으로 전환하면 다음 계산에서 새 문맥을 읽는다. 권한 증명으로 사용하지 않는다. */
export function currentOrganizationId(): string | null {
  try {
    return localStorage.getItem('ai-cost-dashboard:current-organization')
  } catch {
    return null
  }
}

/** 주소의 시나리오 상태 파라미터 이름이다. */
export const SCENARIO_PARAM = 's'

/** 주소의 하드웨어 비교 화면 상태 파라미터 이름이다. */
export const HARDWARE_PARAM = 'hw'

/** 주소의 모델 성능 비교 화면 상태 파라미터 이름이다. */
export const MODELS_PARAM = 'mp'

/** 공유 링크에 그대로 복사하는 화면별 상태 파라미터다. 시나리오 상태와 달리 해당 화면만 읽는다. */
const SCREEN_STATE_PARAMS = [HARDWARE_PARAM, MODELS_PARAM] as const

export type InitialScenario = ScenarioLoadState

/**
 * 첫 시나리오를 정한다. 주소에 시나리오 상태가 있으면 복원하고, 없으면 기본 시나리오를 만든다.
 * 손상된 상태는 기본값으로 대체하지 않고 오류로 알린다.
 */
export async function loadInitialScenario(
  search: string,
  options: { readonly empty?: boolean } = {},
): Promise<InitialScenario> {
  const encoded = new URLSearchParams(search).get(SCENARIO_PARAM)
  const example = new URLSearchParams(search).get('example') === '1'
  if (encoded !== null) {
    try {
      const { scenario, viewMode } = await container.shareStateCodec.decodePublic(encoded)
      return {
        status: 'ready',
        scenario,
        ...(viewMode === undefined ? {} : { viewMode }),
        ...(example ? { example: true } : {}),
      }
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
  if (options.empty) {
    const current = await container.resolveCurrentDataBundle.execute()
    return { status: 'draft', draft: createDecisionDraft(current.priceReleaseId) }
  }
  const state = await loadDefaultScenario()
  return state.status === 'ready' && example ? { ...state, example: true } : state
}

export async function loadDefaultScenario(): Promise<InitialScenario> {
  const result = await container.createDefaultScenario.execute()
  return result.ok
    ? { status: 'ready', scenario: result.value }
    : { status: 'error', error: result.error }
}

/** 화면 상태를 공유 문자열로 만든다. 공유 문자열로 만들 수 없는 상태이면 ApplicationError를 던진다. */
export function encodeShareState(scenario: ScenarioInput, view: ScenarioView = {}): string {
  return container.shareStateCodec.encode({
    version: SHARE_STATE_VERSION,
    scenario,
    ...(view.viewMode === undefined ? {} : { viewMode: view.viewMode }),
  })
}

/** 현재 화면 상태를 복원하는 공유 링크를 만든다. 화면별 상태 파라미터(예를 들어 hw)는 현재 주소의 값을 복사한다. */
export async function buildShareUrl(
  scenario: ScenarioInput,
  view: ScenarioView = {},
): Promise<string> {
  const url = new URL(window.location.href)
  const params = new URLSearchParams({
    [SCENARIO_PARAM]: await container.shareStateCodec.encodePublic({
      version: SHARE_STATE_VERSION,
      scenario,
      ...(view.viewMode === undefined ? {} : { viewMode: view.viewMode }),
    }),
  })
  if (view.example) params.set('example', '1')
  for (const name of SCREEN_STATE_PARAMS) {
    const value = url.searchParams.get(name)
    if (value !== null) {
      params.set(name, value)
    }
  }
  url.search = params.toString()
  return url.toString()
}

/**
 * 다른 화면으로 옮길 때 시나리오를 유지하는 주소의 검색 문자열이다. 공유 문자열로 만들 수 없으면
 * 빈 문자열을 반환해 시나리오 없이 옮긴다.
 */
export function scenarioQuery(scenario: ScenarioInput, view: ScenarioView = {}): string {
  try {
    return `?${new URLSearchParams({ [SCENARIO_PARAM]: encodeShareState(scenario, view), ...(view.example ? { example: '1' } : {}) })}`
  } catch (error) {
    if (error instanceof ApplicationError) {
      return ''
    }
    throw error
  }
}

/**
 * 이동 막대와 화면 안의 이동 링크가 사용하는 주소의 검색 문자열이다. 저장한 개정본을 열었으면, 개정본 ID(rev)와 보기
 * 방식을 기록해 개정본과의 연결을 유지하고, 아니면, 시나리오 상태(s)를 기록한다. 시나리오 상태를 공유 문자열로 만들 수
 * 없으면, 빈 문자열이므로, 이동 링크는 문서를 다시 불러오지 않는 클라이언트 이동으로 시나리오를 유지해야 한다.
 */
export function screenQuery(state: ReadyScenario): string {
  return state.savedRevision
    ? `?${new URLSearchParams({ rev: state.savedRevision.id, ...(state.viewMode === undefined ? {} : { viewMode: state.viewMode }), ...(state.example ? { example: '1' } : {}) })}`
    : scenarioQuery(state.scenario, viewOf(state))
}

/** 다른 화면으로 옮길 때 시나리오를 유지하는 주소다. */
export function scenarioHref(path: string, scenario: ScenarioInput, view: ScenarioView = {}) {
  return `${path}${scenarioQuery(scenario, view)}`
}

/**
 * 현재 주소에 화면 상태를 기록한다. 새 기록을 만들지 않고 현재 기록을 바꾼다.
 * 공유 문자열로 만들 수 없는 상태이면 이전 상태가 남지 않도록 주소에서 시나리오 상태를 지운다.
 */
export function writeScenarioToUrl(scenario: ScenarioInput, view: ScenarioView = {}): void {
  let encoded: string
  try {
    encoded = encodeShareState(scenario, view)
  } catch (error) {
    if (error instanceof ApplicationError) {
      clearScenarioFromUrl()
      return
    }
    throw error
  }
  const url = new URL(window.location.href)
  url.searchParams.set(SCENARIO_PARAM, encoded)
  url.searchParams.delete('rev')
  url.searchParams.delete('viewMode')
  if (view.example) url.searchParams.set('example', '1')
  else url.searchParams.delete('example')
  window.history.replaceState(window.history.state, '', url)
}

export function clearScenarioFromUrl(): void {
  const url = new URL(window.location.href)
  url.searchParams.delete(SCENARIO_PARAM)
  window.history.replaceState(window.history.state, '', url)
}
