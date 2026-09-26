'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { DecisionQuestionTypeDto } from '@/application/dtos/decision-summary'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { ViewMode } from '@/application/ports/share-state-codec'
import { COPY } from '@/presentation/copy'
import { UNEXPECTED_ERROR, type ScreenErrorDto } from '@/presentation/view-models/screen-result'

/** 요약 화면의 보기 방식과 결정 질문이다. 주소와 공유 링크에 시나리오와 함께 기록한다. */
export interface ScenarioView {
  readonly viewMode?: ViewMode
  readonly questionType?: DecisionQuestionTypeDto
}

/** 공유 링크나 기본값에서 복원한 화면 상태다. 보기 방식과 결정 질문은 공유 링크에만 있다. */
export interface ReadyScenario extends ScenarioView {
  readonly status: 'ready'
  readonly scenario: ScenarioInput
}

export type ScenarioLoadState =
  | { readonly status: 'loading' }
  | ReadyScenario
  | { readonly status: 'error'; readonly error: ScreenErrorDto }

/**
 * 시나리오를 불러오는 함수가 예외를 던지면 UNEXPECTED_ERROR 오류 상태로 바꾼다. 따라서 모든 화면이 '시나리오를
 * 불러오는 중' 상태에 남지 않고, 새로 고침 안내와 기본 시나리오로 시작하는 버튼을 표시한다.
 */
function settleLoad(pending: Promise<ScenarioLoadState>): Promise<ScenarioLoadState> {
  return pending.catch(() => ({
    status: 'error',
    error: { code: UNEXPECTED_ERROR, message: COPY.unexpectedError, issues: [] },
  }))
}

/** 저장소가 사용하는 주소 입출력이다. Presentation 계층은 브라우저 주소를 직접 다루지 않는다. */
export interface ScenarioStoreServices {
  /** 주소의 시나리오를 복원한다. 주소에 시나리오가 없으면 기본 시나리오를 만든다. */
  readonly loadInitial: () => Promise<ScenarioLoadState>
  readonly loadDefault: () => Promise<ScenarioLoadState>
  readonly writeToUrl: (scenario: ScenarioInput, view: ScenarioView) => void
  readonly clearUrl: () => void
}

export interface ScenarioStore {
  readonly state: ScenarioLoadState
  /**
   * 시나리오를 바꾸고 주소에 기록한다. 내용이 같은 시나리오이면 아무것도 하지 않는다. 객체 속성의 순서와 값이
   * undefined인 속성은 내용으로 비교하지 않는다.
   */
  readonly setScenario: (scenario: ScenarioInput) => void
  /** 보기 방식과 결정 질문을 바꾸고 주소에 기록한다. 값이 같으면 아무것도 하지 않는다. */
  readonly setView: (view: Required<ScenarioView>) => void
  /** 주소의 시나리오를 지우고 기본 시나리오를 불러온다. */
  readonly startWithDefault: () => void
  /**
   * 저장한 시나리오를 불러와 현재 시나리오를 바꾸고 주소에 기록한다. 보기 상태는 유지한다. 주소 상태가 손상된 오류
   * 상태에서도 불러올 수 있다.
   */
  readonly replaceScenario: (scenario: ScenarioInput) => void
  /** 불러오기로 시나리오를 바꾼 횟수다. 입력 상태를 가진 화면은 이 값을 key에 넣어 입력 상태를 새로 시작한다. */
  readonly revision: number
}

interface StoreState {
  readonly load: ScenarioLoadState
  /** 사용자가 바꾼 횟수다. 값이 바뀌면 현재 상태를 주소에 기록한다. */
  readonly changes: number
  readonly revision: number
}

const ScenarioStoreContext = createContext<ScenarioStore | undefined>(undefined)

/** 준비된 시나리오의 보기 상태만 모은다. 값이 없는 항목은 넣지 않는다. */
export function viewOf(state: ReadyScenario): ScenarioView {
  return {
    ...(state.viewMode === undefined ? {} : { viewMode: state.viewMode }),
    ...(state.questionType === undefined ? {} : { questionType: state.questionType }),
  }
}

interface ScenarioStoreProviderProps {
  readonly services: ScenarioStoreServices
  /** 현재 화면의 위치다. 위치가 바뀌면 현재 시나리오를 주소에 다시 기록한다. */
  readonly locationKey: string
  readonly children: ReactNode
}

/**
 * 모든 화면이 함께 사용하는 시나리오 저장소다. 주소의 시나리오는 처음 한 번만 복원하고, 화면을 옮겨도
 * 같은 시나리오와 보기 상태를 유지한다. 손상된 주소 상태는 기본값으로 바꾸지 않고 오류 상태로 알린다.
 */
export function ScenarioStoreProvider({
  services,
  locationKey,
  children,
}: ScenarioStoreProviderProps) {
  const [store, setStore] = useState<StoreState>({
    load: { status: 'loading' },
    changes: 0,
    revision: 0,
  })

  useEffect(() => {
    let cancelled = false
    void settleLoad(services.loadInitial()).then((load) => {
      if (!cancelled) {
        setStore((current) => ({ ...current, load, changes: 0 }))
      }
    })
    return () => {
      cancelled = true
    }
  }, [services])

  const writeCurrent = useEffectEvent(() => {
    const { load } = store
    if (load.status === 'ready') {
      services.writeToUrl(load.scenario, viewOf(load))
    }
  })

  useEffect(() => {
    if (store.changes > 0) {
      writeCurrent()
    }
  }, [store.changes])

  // 뒤로 가기처럼 이전 주소로 옮긴 경우에도 주소가 현재 시나리오를 가리키도록 다시 기록한다.
  useEffect(() => {
    writeCurrent()
  }, [locationKey])

  const setScenario = useCallback((scenario: ScenarioInput) => {
    setStore((current) =>
      current.load.status !== 'ready' || sameContent(current.load.scenario, scenario)
        ? current
        : { ...current, load: { ...current.load, scenario }, changes: current.changes + 1 },
    )
  }, [])

  const setView = useCallback((view: Required<ScenarioView>) => {
    setStore((current) =>
      current.load.status !== 'ready' ||
      (current.load.viewMode === view.viewMode && current.load.questionType === view.questionType)
        ? current
        : { ...current, load: { ...current.load, ...view }, changes: current.changes + 1 },
    )
  }, [])

  const startWithDefault = useCallback(() => {
    services.clearUrl()
    setStore((current) => ({ ...current, load: { status: 'loading' }, changes: 0 }))
    void settleLoad(services.loadDefault()).then((load) =>
      setStore((current) => ({ ...current, load, changes: 0 })),
    )
  }, [services])

  const replaceScenario = useCallback((scenario: ScenarioInput) => {
    setStore((current) => ({
      load: {
        status: 'ready',
        scenario,
        ...(current.load.status === 'ready' ? viewOf(current.load) : {}),
      },
      changes: current.changes + 1,
      revision: current.revision + 1,
    }))
  }, [])

  const value = useMemo<ScenarioStore>(
    () => ({
      state: store.load,
      setScenario,
      setView,
      startWithDefault,
      replaceScenario,
      revision: store.revision,
    }),
    [store.load, store.revision, setScenario, setView, startWithDefault, replaceScenario],
  )
  return <ScenarioStoreContext.Provider value={value}>{children}</ScenarioStoreContext.Provider>
}

/**
 * 두 JSON 값의 내용이 같은지 비교한다. 객체 속성의 순서와 값이 undefined인 속성은 비교하지 않는다. 화면이 같은
 * 내용의 시나리오를 새 객체로 다시 전달해도 주소 기록과 계산을 반복하지 않기 위해 사용한다.
 */
function sameContent(left: unknown, right: unknown): boolean {
  if (left === right) {
    return true
  }
  if (typeof left !== 'object' || typeof right !== 'object' || left === null || right === null) {
    return false
  }
  if (Array.isArray(left) || Array.isArray(right)) {
    return (
      Array.isArray(left) &&
      Array.isArray(right) &&
      left.length === right.length &&
      left.every((item, index) => sameContent(item, right[index]))
    )
  }
  const leftEntries = definedEntries(left)
  const rightRecord = Object.fromEntries(definedEntries(right))
  return (
    leftEntries.length === Object.keys(rightRecord).length &&
    leftEntries.every(
      ([key, value]) => Object.hasOwn(rightRecord, key) && sameContent(value, rightRecord[key]),
    )
  )
}

function definedEntries(value: object): [string, unknown][] {
  return Object.entries(value).filter(([, item]) => item !== undefined)
}

/** 시나리오 저장소를 가져온다. ScenarioStoreProvider 밖에서 사용하면 오류를 던진다. */
export function useScenarioStore(): ScenarioStore {
  const store = useContext(ScenarioStoreContext)
  if (store === undefined) {
    throw new Error('useScenarioStore는 ScenarioStoreProvider 안에서만 사용한다.')
  }
  return store
}
