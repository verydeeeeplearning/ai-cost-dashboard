'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { createDecisionDraft, type DecisionDraft } from '@/application/scenario/decision-draft'
import type { RevisionDetailDto } from '@/application/platform/dtos/projects'
import type { ViewMode } from '@/application/ports/share-state-codec'
import { COPY } from '@/presentation/copy'
import { UNEXPECTED_ERROR, type ScreenErrorDto } from '@/presentation/view-models/screen-result'

/** 요약 화면의 보기 방식이다. 주소와 공유 링크에 시나리오와 함께 기록한다. */
export interface ScenarioView {
  readonly viewMode?: ViewMode
  readonly example?: boolean
}

/** 공유 링크나 기본값에서 복원한 화면 상태다. 보기 방식은 공유 링크에만 있다. */
export interface ReadyScenario extends ScenarioView {
  readonly status: 'ready'
  readonly scenario: ScenarioInput
  readonly savedRevision?: RevisionDetailDto
  readonly draftRestored?: boolean
  readonly source?: 'editor' | 'share_link'
}

export type ScenarioLoadState =
  | { readonly status: 'loading' }
  | { readonly status: 'draft'; readonly draft: DecisionDraft }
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
  /** 주소의 입력을 복원한다. 입력이 없으면 빈 검토를 만들고 명시 선택한 예시를 구분한다. */
  readonly loadInitial: () => Promise<ScenarioLoadState>
  readonly loadDefault: () => Promise<ScenarioLoadState>
  readonly writeToUrl: (scenario: ScenarioInput, view: ScenarioView) => void
  readonly clearUrl: () => void
  readonly writeRevisionToUrl?: (id: string, view: ScenarioView) => void
  readonly inputHash?: (input: ScenarioInput) => Promise<string>
  readonly readDraft?: (id: string) => ScenarioInput | null
  readonly saveDraft?: (id: string, input: ScenarioInput) => void
  readonly clearDraft?: (id: string) => void
  readonly readRevisionId?: () => string | null
  readonly loadRevision?: (id: string) => Promise<RevisionDetailDto>
  readonly readLocation?: () => {
    readonly inputKey: string | null
    readonly view: ScenarioView
    readonly readOnly: boolean
  }
}

export interface ScenarioStore {
  readonly comparisonSource: ScenarioLoadState | undefined
  readonly startComparison: (
    input: ScenarioInput | DecisionDraft,
    revision?: RevisionDetailDto,
    expectedInput?: ScenarioInput | DecisionDraft,
  ) => void
  readonly restoreComparison: () => void
  readonly state: ScenarioLoadState
  readonly startNewReview: (releaseId: string) => void
  readonly setDecisionDraft: (draft: DecisionDraft) => void
  /**
   * 시나리오를 바꾸고 주소에 기록한다. 내용이 같은 시나리오이면 아무것도 하지 않는다. 객체 속성의 순서와 값이
   * undefined인 속성은 내용으로 비교하지 않는다.
   */
  readonly setScenario: (scenario: ScenarioInput) => void
  /** 보기 방식과 결정 질문을 바꾸고 주소에 기록한다. 값이 같으면 아무것도 하지 않는다. */
  readonly setView: (view: Required<Pick<ScenarioView, 'viewMode'>>) => void
  /** 주소의 시나리오를 지우고 기본 시나리오를 불러온다. */
  readonly startWithDefault: () => void
  /**
   * 저장한 시나리오를 불러와 현재 시나리오를 바꾸고 주소에 기록한다. 보기 상태는 유지한다. 주소 상태가 손상된 오류
   * 상태에서도 불러올 수 있다.
   */
  readonly replaceScenario: (scenario: ScenarioInput) => void
  /** 현재 개정본 문맥을 유지하고, 보관한 입력을 화면의 입력 칸에도 다시 불러온다. */
  readonly restoreDraft: (scenario: ScenarioInput) => void
  /** 불러오기로 시나리오를 바꾼 횟수다. 입력 상태를 가진 화면은 이 값을 key에 넣어 입력 상태를 새로 시작한다. */
  readonly resetKey: number
  readonly dirty: boolean
  readonly adoptRevision: (revision: RevisionDetailDto) => void
  readonly openRevision: (id: string) => Promise<void>
}

interface StoreState {
  readonly load: ScenarioLoadState
  readonly comparisonSource?: ScenarioLoadState
  /** 사용자가 바꾼 횟수다. 값이 바뀌면 현재 상태를 주소에 기록한다. */
  readonly changes: number
  readonly resetKey: number
}

const ScenarioStoreContext = createContext<ScenarioStore | undefined>(undefined)

/** 준비된 시나리오의 보기 상태만 모은다. 값이 없는 항목은 넣지 않는다. */
export function viewOf(state: ReadyScenario): ScenarioView {
  return {
    ...(state.viewMode === undefined ? {} : { viewMode: state.viewMode }),
    ...(state.example ? { example: true } : {}),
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
    resetKey: 0,
  })
  const [dirty, setDirty] = useState(false)
  const loadSequence = useRef(0)
  const inputLocation = useRef<string | null>(null)
  const pendingLocation = useRef<{
    readonly key: string
    readonly load?: ScenarioLoadState
  } | null>(null)

  useEffect(() => {
    let cancelled = false
    const sequence = ++loadSequence.current
    inputLocation.current = services.readLocation?.().inputKey ?? null
    pendingLocation.current = null
    void settleLoad(services.loadInitial()).then((load) => {
      if (!cancelled && sequence === loadSequence.current) {
        const saved = load.status === 'ready' ? load.savedRevision : undefined
        const draft = saved === undefined ? null : services.readDraft?.(saved.id)
        const restored =
          draft && load.status === 'ready'
            ? { ...load, scenario: draft, draftRestored: true }
            : load
        setStore((current) => ({
          ...current,
          load: restored,
          changes: 0,
          resetKey: saved === undefined ? current.resetKey : current.resetKey + 1,
        }))
      }
    })
    return () => {
      cancelled = true
    }
  }, [services])

  const writeCurrent = useEffectEvent(() => {
    const arrival = services.readLocation?.()
    if (
      arrival?.readOnly ||
      pendingLocation.current !== null ||
      (arrival?.inputKey != null && arrival.inputKey !== inputLocation.current)
    )
      return
    const { load } = store
    if (load.status === 'ready') {
      if (load.savedRevision && services.writeRevisionToUrl)
        services.writeRevisionToUrl(load.savedRevision.id, viewOf(load))
      else services.writeToUrl(load.scenario, viewOf(load))
      inputLocation.current = services.readLocation?.().inputKey ?? null
    }
  })

  const openRevision = useCallback(
    async (id: string) => {
      if (!services.loadRevision) return
      pendingLocation.current = null
      const sequence = ++loadSequence.current
      setStore((current) => ({ ...current, load: { status: 'loading' }, changes: 0 }))
      try {
        const revision = await services.loadRevision(id)
        if (sequence !== loadSequence.current) return
        const draft = services.readDraft?.(id)
        setStore((current) => ({
          load: {
            status: 'ready',
            scenario: draft ?? revision.input,
            savedRevision: revision,
            ...(draft ? { draftRestored: true } : {}),
          },
          changes: 1,
          resetKey: current.resetKey + 1,
        }))
      } catch {
        if (sequence === loadSequence.current)
          setStore((current) => ({
            ...current,
            load: {
              status: 'error',
              error: {
                code: UNEXPECTED_ERROR,
                message: '저장한 개정본을 불러오지 못했다. 로그인 상태와 접근 권한을 확인한다.',
                issues: [],
              },
            },
          }))
      }
    },
    [services],
  )
  const syncLocation = useEffectEvent(() => {
    const location = services.readLocation?.()
    if (location !== undefined) {
      if (location.readOnly) return
      if (location.inputKey !== null && location.inputKey !== inputLocation.current) {
        if (pendingLocation.current?.key === location.inputKey) return
        const previous = store.load
        if (
          previous.status === 'ready' &&
          previous.savedRevision &&
          !sameContent(previous.scenario, previous.savedRevision.input)
        )
          services.saveDraft?.(previous.savedRevision.id, previous.scenario)
        const key = location.inputKey
        pendingLocation.current = { key }
        const sequence = ++loadSequence.current
        setStore((current) => ({ ...current, load: { status: 'loading' }, changes: 0 }))
        void settleLoad(services.loadInitial()).then((load) => {
          if (sequence !== loadSequence.current) return
          const saved = load.status === 'ready' ? load.savedRevision : undefined
          const draft = saved === undefined ? null : services.readDraft?.(saved.id)
          const restored =
            draft && load.status === 'ready'
              ? { ...load, scenario: draft, draftRestored: true }
              : load
          pendingLocation.current = { key, load: restored }
          setStore((current) => ({
            load: restored,
            changes: 0,
            resetKey: current.resetKey + 1,
          }))
        })
        return
      }
      if (location.inputKey !== null) {
        if (
          store.load.status === 'ready' &&
          (store.load.viewMode !== location.view.viewMode ||
            store.load.example !== location.view.example)
        ) {
          setStore((current) => {
            if (current.load.status !== 'ready') return current
            return {
              ...current,
              load: {
                ...current.load,
                viewMode: location.view.viewMode,
                example: location.view.example,
              },
            }
          })
        }
        return
      }
      if (store.load.status !== 'loading') writeCurrent()
      return
    }
    if (store.load.status === 'loading') return
    const id = services.readRevisionId?.()
    const current = store.load.status === 'ready' ? store.load.savedRevision?.id : undefined
    if (id && id !== current && services.loadRevision) void openRevision(id)
    else writeCurrent()
  })

  useEffect(() => {
    const pending = pendingLocation.current
    if (pending?.load === store.load) {
      inputLocation.current = pending.key
      pendingLocation.current = null
    }
  }, [store.load])

  useEffect(() => {
    if (store.changes > 0) {
      writeCurrent()
    }
  }, [store.changes])

  // 도착 주소의 입력을 먼저 복원한다. 식별자가 없는 화면 이동은 같은 탭 입력을 유지한다.
  useEffect(() => {
    let active = true
    void Promise.resolve().then(() => {
      if (active) syncLocation()
    })
    return () => {
      active = false
    }
  }, [locationKey])

  useEffect(() => {
    if (store.load.status !== 'draft' || store.changes === 0) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [store.load.status, store.changes])

  useEffect(() => {
    let cancelled = false
    const load = store.load
    const saved = load.status === 'ready' ? load.savedRevision : undefined
    if (load.status !== 'ready' || saved === undefined) {
      void Promise.resolve().then(() => {
        if (!cancelled) setDirty(load.status === 'draft' && store.changes > 0)
      })
      return () => {
        cancelled = true
      }
    }
    const pending = services.inputHash
      ? services.inputHash(load.scenario).then(
          (hash) => hash !== saved.inputHash,
          () => true,
        )
      : Promise.resolve(!sameContent(load.scenario, saved.input))
    void pending.then((changed) => {
      if (cancelled) return
      setDirty(changed)
      if (changed) services.saveDraft?.(saved.id, load.scenario)
      else services.clearDraft?.(saved.id)
    })
    return () => {
      cancelled = true
    }
  }, [store.load, store.changes, services])

  const startNewReview = useCallback(
    (releaseId: string) => {
      loadSequence.current += 1
      pendingLocation.current = null
      services.clearUrl()
      setStore((current) => ({
        load: { status: 'draft', draft: createDecisionDraft(releaseId) },
        changes: 0,
        resetKey: current.resetKey + 1,
      }))
    },
    [services],
  )
  const setDecisionDraft = useCallback((draft: DecisionDraft) => {
    setStore((current) =>
      current.load.status !== 'draft' || sameContent(current.load.draft, draft)
        ? current
        : { ...current, load: { status: 'draft', draft }, changes: current.changes + 1 },
    )
  }, [])

  const setScenario = useCallback((scenario: ScenarioInput) => {
    setStore((current) =>
      current.load.status !== 'ready' || sameContent(current.load.scenario, scenario)
        ? current
        : { ...current, load: { ...current.load, scenario }, changes: current.changes + 1 },
    )
  }, [])

  const setView = useCallback((view: Required<Pick<ScenarioView, 'viewMode'>>) => {
    setStore((current) =>
      current.load.status !== 'ready' || current.load.viewMode === view.viewMode
        ? current
        : { ...current, load: { ...current.load, ...view }, changes: current.changes + 1 },
    )
  }, [])

  const startWithDefault = useCallback(() => {
    const sequence = ++loadSequence.current
    pendingLocation.current = null
    services.clearUrl()
    setStore((current) => ({ ...current, load: { status: 'loading' }, changes: 0 }))
    void settleLoad(services.loadDefault()).then((load) => {
      if (sequence === loadSequence.current)
        setStore((current) => ({
          ...current,
          load: load.status === 'ready' ? { ...load, example: true } : load,
          changes: 0,
          resetKey: current.resetKey + 1,
        }))
    })
  }, [services])

  const replaceScenario = useCallback((scenario: ScenarioInput) => {
    loadSequence.current += 1
    pendingLocation.current = null
    setStore((current) => ({
      load: {
        status: 'ready',
        scenario,
        ...(current.load.status === 'ready' ? viewOf(current.load) : {}),
      },
      changes: current.changes + 1,
      resetKey: current.resetKey + 1,
    }))
  }, [])

  const startComparison = useCallback(
    (
      input: ScenarioInput | DecisionDraft,
      revision?: RevisionDetailDto,
      expectedInput?: ScenarioInput | DecisionDraft,
    ) => {
      setStore((current) => {
        const activeInput =
          current.load.status === 'ready'
            ? current.load.scenario
            : current.load.status === 'draft'
              ? current.load.draft
              : undefined
        if (expectedInput !== undefined && activeInput !== expectedInput) return current
        return {
          ...current,
          comparisonSource: current.comparisonSource ?? current.load,
          load:
            'schemaVersion' in input
              ? {
                  status: 'ready',
                  scenario: input,
                  ...(revision === undefined ? {} : { savedRevision: revision }),
                }
              : { status: 'draft', draft: input },
          changes: current.changes + 1,
          resetKey: current.resetKey + 1,
        }
      })
    },
    [],
  )
  const restoreComparison = useCallback(() => {
    setStore((current) =>
      current.comparisonSource === undefined
        ? current
        : {
            load: current.comparisonSource,
            changes: current.changes + 1,
            resetKey: current.resetKey + 1,
          },
    )
  }, [])

  const adoptRevision = useCallback(
    (revision: RevisionDetailDto) => {
      loadSequence.current += 1
      pendingLocation.current = null
      setStore((current) => {
        if (current.load.status === 'ready' && current.load.savedRevision)
          services.clearDraft?.(current.load.savedRevision.id)
        return {
          load: {
            status: 'ready',
            scenario: revision.input,
            savedRevision: revision,
            ...(current.load.status === 'ready' ? viewOf(current.load) : {}),
          },
          changes: current.changes + 1,
          resetKey: current.resetKey + 1,
        }
      })
      setDirty(false)
    },
    [services],
  )
  const restoreDraft = useCallback((scenario: ScenarioInput) => {
    setStore((current) =>
      current.load.status !== 'ready'
        ? current
        : {
            ...current,
            load: { ...current.load, scenario, draftRestored: true },
            changes: current.changes + 1,
            resetKey: current.resetKey + 1,
          },
    )
  }, [])

  const value = useMemo<ScenarioStore>(
    () => ({
      state: store.load,
      comparisonSource: store.comparisonSource,
      startComparison,
      restoreComparison,
      startNewReview,
      setDecisionDraft,
      setScenario,
      setView,
      startWithDefault,
      replaceScenario,
      restoreDraft,
      resetKey: store.resetKey,
      dirty,
      adoptRevision,
      openRevision,
    }),
    [
      store.load,
      store.comparisonSource,
      startComparison,
      restoreComparison,
      startNewReview,
      setDecisionDraft,
      store.resetKey,
      dirty,
      adoptRevision,
      openRevision,
      setScenario,
      setView,
      startWithDefault,
      replaceScenario,
      restoreDraft,
    ],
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
