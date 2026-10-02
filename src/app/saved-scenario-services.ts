'use client'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { RevisionDetailDto } from '@/application/platform/dtos/projects'
import { revisionInputHash } from '@/application/platform/revision-input-hash'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import {
  PlatformApiClient,
  PlatformApiError,
} from '@/infrastructure/api-client/platform-api-client'
import { ScenarioInputParserAdapter } from '@/infrastructure/parsers/scenario-input-parser'
import type {
  ScenarioStoreServices,
  ScenarioLoadState,
  ScenarioView,
} from '@/presentation/state/scenario-store'
import {
  loadDefaultScenario,
  container,
  loadInitialScenario,
  writeScenarioToUrl,
  clearScenarioFromUrl,
} from './app-services'

export const PENDING_SAVE_KEY = 'ai-cost-dashboard:pending-save:v1'
const DRAFT_PREFIX = 'ai-cost-dashboard:draft:'
const BACKUP_PREFIX = 'ai-cost-dashboard:conflict-backup:'
const SCENARIO_ROUTES = new Set([
  '/',
  '/mix',
  '/crossover',
  '/hardware',
  '/models',
  '/workloads',
  '/experiments',
  '/catalog',
  '/report',
  '/report/brief',
])
interface BrowserClerk {
  readonly loaded?: boolean
  readonly user?: { readonly id: string }
  readonly session?: {
    getToken(options?: { readonly skipCache?: boolean }): Promise<string | null>
  }
}
function clerk(): BrowserClerk | undefined {
  return (window as unknown as { Clerk?: BrowserClerk }).Clerk
}
function readView(): ScenarioView {
  const query = new URLSearchParams(window.location.search)
  const viewMode = query.get('viewMode')
  const example = query.get('example') === '1' ? { example: true } : {}
  if (viewMode === 'review' || viewMode === 'presentation') return { viewMode, ...example }
  const shared = query.get('s')
  if (shared !== null) {
    try {
      const { viewMode: encodedView } = container.shareStateCodec.decode(shared)
      return encodedView === undefined ? example : { viewMode: encodedView, ...example }
    } catch {
      return {}
    }
  }
  return example
}

/** 개정본을 요청할 때만 Clerk 세션 준비를 기다리며, 방문자의 기본 계산은 즉시 시작한다. */
export async function browserSessionToken(options?: {
  readonly skipCache?: boolean
}): Promise<string | null> {
  const limit = Date.now() + 10_000
  while (!clerk()?.loaded && Date.now() < limit)
    await new Promise<void>((done) => setTimeout(done, 25))
  return clerk()?.session?.getToken(options) ?? null
}
function pendingSave(): { input: ScenarioInput; source: 'editor' | 'share_link' } | null {
  try {
    const raw = sessionStorage.getItem(PENDING_SAVE_KEY)
    if (!raw) return null
    const value = JSON.parse(raw)
    return {
      input: new ScenarioInputParserAdapter().parse(value.input),
      source: value.source === 'share_link' ? 'share_link' : 'editor',
    }
  } catch {
    return null
  }
}
export function pendingSaveInput(): ScenarioInput | null {
  return pendingSave()?.input ?? null
}
export function rememberPendingSave(
  input: ScenarioInput,
  source: 'editor' | 'share_link' = 'editor',
): void {
  sessionStorage.setItem(PENDING_SAVE_KEY, JSON.stringify({ input, source }))
}
function readOwnedInput(key: string): ScenarioInput | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    if (value === null || value.ownerId !== (clerk()?.user?.id ?? '')) return null
    return new ScenarioInputParserAdapter().parse(value.input)
  } catch {
    return null
  }
}
function writeOwnedInput(key: string, input: ScenarioInput): void {
  try {
    sessionStorage.setItem(key, JSON.stringify({ ownerId: clerk()?.user?.id ?? '', input }))
  } catch {
    /* 탭의 저장 공간이 부족해도 편집한 입력은 화면에 유지한다. */
  }
}
export function readConflictBackup(revisionId: string): ScenarioInput | null {
  return readOwnedInput(BACKUP_PREFIX + revisionId)
}
export function rememberConflictBackup(revisionId: string, input: ScenarioInput): void {
  writeOwnedInput(BACKUP_PREFIX + revisionId, input)
}
export function clearConflictBackup(revisionId: string): void {
  sessionStorage.removeItem(BACKUP_PREFIX + revisionId)
}

export function createScenarioStoreServices(
  authEnabled: boolean,
  injectedApi?: Pick<PlatformApiClient, 'request'>,
): ScenarioStoreServices {
  const api = injectedApi ?? new PlatformApiClient({ getToken: browserSessionToken })
  const hasher = new Sha256Hasher()
  const revisionId = () => new URLSearchParams(window.location.search).get('rev')
  const readLocation = () => {
    const query = new URLSearchParams(window.location.search),
      id = query.get('rev'),
      share = query.get('s')
    return {
      inputKey: id
        ? `rev:${id}`
        : share !== null
          ? `s:${share}`
          : query.get('save') === '1'
            ? 'pending-save'
            : null,
      view: readView(),
      readOnly: !SCENARIO_ROUTES.has(window.location.pathname),
    }
  }
  const loadRevision = async (id: string): Promise<RevisionDetailDto> => {
    if (!authEnabled) throw new PlatformApiError(503, { code: 'PLATFORM_NOT_CONFIGURED' })
    return api.request<RevisionDetailDto>(`/api/scenario-revisions/${id}`)
  }
  const writeRevisionToUrl = (id: string, view: ScenarioView) => {
    if (!SCENARIO_ROUTES.has(window.location.pathname)) return
    const url = new URL(window.location.href)
    url.searchParams.delete('s')
    url.searchParams.set('rev', id)
    url.searchParams.delete('viewMode')
    url.searchParams.delete('example')
    if (view.viewMode !== undefined) url.searchParams.set('viewMode', view.viewMode)
    if (view.example) url.searchParams.set('example', '1')
    window.history.replaceState(window.history.state, '', url)
    window.dispatchEvent(new Event('ai-cost-dashboard:revision-url-changed'))
  }
  return {
    loadInitial: async (): Promise<ScenarioLoadState> => {
      const id = revisionId()
      if (id) {
        try {
          const revision = await loadRevision(id)
          return {
            status: 'ready',
            scenario: revision.input,
            savedRevision: revision,
            ...readView(),
          }
        } catch (cause) {
          return {
            status: 'error',
            error: {
              code: 'UNEXPECTED_ERROR',
              message:
                cause instanceof PlatformApiError
                  ? cause.message
                  : '저장한 개정본을 불러오지 못했다.',
              issues: [],
            },
          }
        }
      }
      const pending =
        new URLSearchParams(window.location.search).get('save') === '1' ? pendingSave() : null
      if (pending) return { status: 'ready', scenario: pending.input, source: pending.source }
      const source = new URLSearchParams(window.location.search).has('s') ? 'share_link' : 'editor'
      const initial = await loadInitialScenario(window.location.search, {
        empty: window.location.pathname === '/workloads',
      })
      return initial.status === 'ready' ? { ...initial, source } : initial
    },
    loadDefault: loadDefaultScenario,
    writeToUrl: (input, view) => {
      if (SCENARIO_ROUTES.has(window.location.pathname)) writeScenarioToUrl(input, view)
    },
    writeRevisionToUrl,
    loadRevision,
    readRevisionId: revisionId,
    readLocation,
    clearUrl: () => {
      clearScenarioFromUrl()
      const url = new URL(window.location.href)
      url.searchParams.delete('rev')
      url.searchParams.delete('example')
      window.history.replaceState(window.history.state, '', url)
    },
    inputHash: (input) => revisionInputHash(input, hasher),
    readDraft: (id) => readOwnedInput(DRAFT_PREFIX + id),
    saveDraft: (id, input) => writeOwnedInput(DRAFT_PREFIX + id, input),
    clearDraft: (id) => sessionStorage.removeItem(DRAFT_PREFIX + id),
  }
}
