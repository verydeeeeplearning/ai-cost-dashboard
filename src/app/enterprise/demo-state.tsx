'use client'

import {
  createContext,
  useContext,
  useCallback,
  useMemo,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type Dispatch,
  type SetStateAction,
} from 'react'
import type { Hasher } from '@/application/ports/hasher'
import type { DemoPortfolioCode } from '@/application/enterprise/dtos/portfolio-screen'
import type { EnterpriseDemoScopeKey } from '@/application/enterprise/dtos/screen-context'
import type {
  DemoReviewRepository,
  DemoReviewState,
  DemoReviewDocument,
} from '@/application/enterprise/ports/demo-review-repository'
import { DemoStoreError } from '@/application/enterprise/ports/demo-review-repository'
import {
  createDemoReviewDocument,
  createDemoSelectionRecord,
} from '@/application/enterprise/demo-review'
import {
  BrowserDemoHasher,
  BrowserDemoReviewRepository,
} from '@/infrastructure/persistence/browser-demo-review-repository'

export interface DemoReviewDependencies {
  readonly repository: DemoReviewRepository
  readonly hasher: Hasher
  readonly createId: () => string
  readonly now: () => string
  readonly writable?: boolean
}
interface PortfolioDemoState {
  readonly dataset: EnterpriseDemoScopeKey
  readonly selected: readonly DemoPortfolioCode[]
  readonly setSelected: Dispatch<SetStateAction<readonly DemoPortfolioCode[]>>
  readonly query: string
  readonly setQuery: Dispatch<SetStateAction<string>>
  readonly storageConnected: boolean
  readonly loading: boolean
  readonly saving: boolean
  readonly state: DemoReviewState | null
  readonly error: { readonly code: string; readonly message: string } | null
  readonly message: string
  readonly saveReview: () => Promise<DemoReviewDocument | undefined>
  readonly saveSelection: (
    review: DemoReviewDocument,
    reason: string,
    conditions: readonly string[],
  ) => Promise<void>
  readonly reload: () => Promise<void>
  readonly recover: () => Promise<void>
}
const DemoState = createContext<PortfolioDemoState | null>(null)
function errorValue(value: unknown) {
  return value instanceof DemoStoreError
    ? { code: value.code, message: value.message }
    : {
        code: 'STORAGE_UNAVAILABLE',
        message: '브라우저 기록을 처리하지 못했습니다. 현재 입력을 유지합니다.',
      }
}
function defaultDependencies(): DemoReviewDependencies {
  const hasher = new BrowserDemoHasher()
  return {
    repository: new BrowserDemoReviewRepository({ hasher }),
    hasher,
    createId: () => crypto.randomUUID(),
    now: () => new Date().toISOString(),
  }
}
export function EnterpriseDemoStateProvider({
  children,
  dataset = 'PF-Q4',
  dependencies,
}: {
  readonly children: ReactNode
  readonly dataset?: EnterpriseDemoScopeKey
  readonly dependencies?: DemoReviewDependencies
}) {
  return (
    <DemoScopeState key={dataset} dataset={dataset} dependencies={dependencies}>
      {children}
    </DemoScopeState>
  )
}
function DemoScopeState({
  children,
  dataset,
  dependencies,
}: {
  readonly children: ReactNode
  readonly dataset: EnterpriseDemoScopeKey
  readonly dependencies?: DemoReviewDependencies
}) {
  const [services] = useState(() => dependencies ?? defaultDependencies()),
    [selected, setSelectedRaw] = useState<readonly DemoPortfolioCode[]>(['B', 'C', 'S']),
    [query, setQueryRaw] = useState('')
  const [state, setState] = useState<DemoReviewState | null>(null),
    [loading, setLoading] = useState(true),
    [saving, setSaving] = useState(false),
    [error, setError] = useState<PortfolioDemoState['error']>(null),
    [message, setMessage] = useState('')
  const active = useRef(true),
    busy = useRef(false),
    latestDraft = useRef(''),
    generation = useRef(0)
  const draftTouched = useRef(false)
  const setSelected: Dispatch<SetStateAction<readonly DemoPortfolioCode[]>> = useCallback(
    (value) => {
      draftTouched.current = true
      setSelectedRaw(value)
    },
    [],
  )
  const setQuery: Dispatch<SetStateAction<string>> = useCallback((value) => {
    draftTouched.current = true
    setQueryRaw(value)
  }, [])
  const reviewCommand = useRef<{ signature: string; document: DemoReviewDocument } | null>(null),
    selectionCommand = useRef<{
      signature: string
      record: Awaited<ReturnType<typeof createDemoSelectionRecord>>
    } | null>(null)
  const scope = useMemo(() => ({ dataMode: 'demo' as const, dataset }), [dataset])
  const writable =
    services.writable ??
    (!loading &&
      typeof navigator !== 'undefined' &&
      Boolean(navigator.locks) &&
      Boolean(globalThis.crypto?.subtle))
  const accept = useCallback((value: DemoReviewState) => {
    if (value.generation < generation.current) return
    generation.current = value.generation
    setState(value)
  }, [])
  useEffect(() => {
    active.current = true
    let cancelled = false
    void services.repository.read(scope).then(
      (value) => {
        if (!active.current || cancelled) return
        accept(value)
        if (value.draft) {
          latestDraft.current = JSON.stringify(value.draft)
          if (!draftTouched.current) {
            setSelectedRaw(value.draft.selectedCodes)
            setQueryRaw(value.draft.query)
          }
        } else latestDraft.current = JSON.stringify({ selectedCodes: ['B', 'C', 'S'], query: '' })
        setLoading(false)
      },
      (caught) => {
        if (active.current && !cancelled) {
          setError(errorValue(caught))
          setLoading(false)
        }
      },
    )
    return () => {
      active.current = false
      cancelled = true
    }
  }, [services, dataset, scope, accept])
  useEffect(() => {
    if (loading || !writable || error?.code === 'CORRUPT_FORMAT') return
    const draft = { selectedCodes: selected, query },
      signature = JSON.stringify(draft)
    if (signature === latestDraft.current) return
    latestDraft.current = signature
    void services.repository.saveDraft(scope, draft).then(
      (value) => {
        if (active.current) accept(value)
      },
      (caught) => {
        if (active.current) {
          latestDraft.current = ''
          setError(errorValue(caught))
        }
      },
    )
  }, [selected, query, loading, writable, services, dataset, scope, accept, error?.code])
  async function saveReview() {
    if (busy.current || !writable || loading || dataset !== 'PF-Q4') return
    busy.current = true
    setSaving(true)
    setError(null)
    setMessage('')
    const captured = [...selected],
      signature = JSON.stringify(captured)
    try {
      if (reviewCommand.current?.signature !== signature)
        reviewCommand.current = {
          signature,
          document: await createDemoReviewDocument(
            {
              scope,
              selected: captured,
              id: services.createId(),
              operationId: services.createId(),
              savedAt: services.now(),
            },
            services.hasher,
          ),
        }
      if (!active.current) return
      const document = reviewCommand.current.document,
        value = await services.repository.saveReview(document, generation.current)
      if (!active.current) return
      accept(value)
      const saved = value.reviews.find((item) => item.operationId === document.operationId)!
      setMessage('이 브라우저에 검토안을 저장했습니다. 서버 저장·투자 승인이 아닙니다.')
      return saved
    } catch (caught) {
      if (active.current) setError(errorValue(caught))
      return undefined
    } finally {
      busy.current = false
      if (active.current) setSaving(false)
    }
  }
  async function saveSelection(
    review: DemoReviewDocument,
    reason: string,
    conditions: readonly string[],
  ) {
    if (busy.current || !writable || loading) return
    busy.current = true
    setSaving(true)
    setError(null)
    setMessage('')
    const signature = JSON.stringify({ reviewId: review.id, reason, conditions })
    try {
      if (selectionCommand.current?.signature !== signature)
        selectionCommand.current = {
          signature,
          record: await createDemoSelectionRecord(
            {
              scope,
              id: services.createId(),
              operationId: services.createId(),
              review,
              reason,
              reconsiderConditions: conditions,
              recordedAt: services.now(),
            },
            services.hasher,
          ),
        }
      if (!active.current) return
      const value = await services.repository.saveSelection(
        selectionCommand.current.record,
        generation.current,
      )
      if (!active.current) return
      accept(value)
      setMessage(
        '이 브라우저에 선택 기록을 저장했습니다. 투자 승인·계약·지급은 실행하지 않았습니다.',
      )
    } catch (caught) {
      if (active.current) setError(errorValue(caught))
    } finally {
      busy.current = false
      if (active.current) setSaving(false)
    }
  }
  async function reload() {
    try {
      const value = await services.repository.read(scope)
      if (active.current) {
        accept(value)
        setError(null)
        setMessage('최신 브라우저 기록을 조회했습니다. 현재 편집 입력은 유지합니다.')
      }
    } catch (caught) {
      if (active.current) setError(errorValue(caught))
    }
  }
  async function recover() {
    if (!writable || busy.current) return
    busy.current = true
    setSaving(true)
    try {
      const value = await services.repository.recover(scope)
      if (!active.current) return
      generation.current = value.generation
      accept(value)
      reviewCommand.current = null
      selectionCommand.current = null
      setError(null)
      latestDraft.current = ''
      setMessage(
        '오류 자료를 별도 보관하고 새 브라우저 기록을 시작했습니다. 현재 입력은 유지합니다.',
      )
    } catch (caught) {
      if (active.current) setError(errorValue(caught))
    } finally {
      busy.current = false
      if (active.current) setSaving(false)
    }
  }
  return (
    <DemoState.Provider
      value={{
        dataset,
        selected,
        setSelected,
        query,
        setQuery,
        storageConnected: writable,
        loading,
        saving,
        state,
        error,
        message,
        saveReview,
        saveSelection,
        reload,
        recover,
      }}
    >
      {children}
    </DemoState.Provider>
  )
}
export function usePortfolioDemoState(): PortfolioDemoState {
  const context = useContext(DemoState),
    [selected, setSelected] = useState<readonly DemoPortfolioCode[]>(['B', 'C', 'S']),
    [query, setQuery] = useState('')
  return (
    context ?? {
      dataset: 'PF-Q4',
      selected,
      setSelected,
      query,
      setQuery,
      storageConnected: false,
      loading: false,
      saving: false,
      state: null,
      error: null,
      message: '',
      saveReview: async () => undefined,
      saveSelection: async () => {},
      reload: async () => {},
      recover: async () => {},
    }
  )
}
