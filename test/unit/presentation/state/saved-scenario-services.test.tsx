import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createScenarioStoreServices,
  rememberPendingSave,
  rememberConflictBackup,
  readConflictBackup,
  clearConflictBackup,
} from '@/app/saved-scenario-services'
import { buildShareUrl, container } from '@/app/app-services'
import { platformProjectViews } from '../../../support/platform-project-views'
beforeEach(() => {
  sessionStorage.clear()
  window.history.replaceState(null, '', '/')
  Object.defineProperty(window, 'Clerk', {
    value: { loaded: true, user: { id: 'first-user' } },
    configurable: true,
  })
})
describe('개정본의 브라우저 주소와 탭 보관', () => {
  it('명시적으로 연 예시는 보기 표시를 유지하며 새로운 검토에서는 표시를 제거한다', async () => {
    window.history.replaceState(null, '', '/?example=1')
    const services = createScenarioStoreServices(false)
    const state = await services.loadInitial()
    expect(state).toMatchObject({ status: 'ready', example: true })
    if (state.status !== 'ready') return
    services.writeToUrl(state.scenario, { example: true })
    expect(new URLSearchParams(window.location.search).get('example')).toBe('1')
    services.clearUrl()
    expect(new URLSearchParams(window.location.search).has('example')).toBe(false)
  })
  it.each(['/models', '/workloads'])(
    '새 시나리오 경로 %s에서도 저장 개정과 보기 상태를 복원하고 기록한다',
    async (path) => {
      const f = await platformProjectViews(),
        request = vi.fn(async () => f.revision)
      window.history.replaceState(
        null,
        '',
        `${path}?rev=${f.revision.id}&viewMode=review&mp=keep&hw=keep`,
      )
      const services = createScenarioStoreServices(true, { request } as Parameters<
        typeof createScenarioStoreServices
      >[1])
      expect(await services.loadInitial()).toMatchObject({
        status: 'ready',
        savedRevision: { id: f.revision.id },
        viewMode: 'review',
      })
      services.writeRevisionToUrl?.(f.revision.id, { viewMode: 'presentation' })
      expect(new URLSearchParams(window.location.search).get('viewMode')).toBe('presentation')
      services.clearUrl()
      services.writeToUrl(f.revision.input, {})
      expect(new URLSearchParams(window.location.search).has('s')).toBe(true)
      expect(new URLSearchParams(window.location.search).get('mp')).toBe('keep')
    },
  )
  it('고정 실행 주소에는 작성 중 입력을 기록하지 않는다', async () => {
    const f = await platformProjectViews()
    window.history.replaceState(null, '', `/runs/fixed?rev=${f.revision.id}&s=invalid`)
    const services = createScenarioStoreServices(true)
    services.writeToUrl(f.revision.input, {})
    services.writeRevisionToUrl?.(f.revision.id, {})
    expect(window.location.pathname + window.location.search).toBe(
      `/runs/fixed?rev=${f.revision.id}&s=invalid`,
    )
  })
  it('주소·선택 없는 업무 입력 진입은 예시를 생성하지 않고 빈 초안으로 시작한다', async () => {
    window.history.replaceState(null, '', '/workloads')
    const example = vi.spyOn(container.createDefaultScenario, 'execute')
    try {
      const state = await createScenarioStoreServices(false).loadInitial()
      expect(state).toMatchObject({
        status: 'draft',
        draft: { selection: {}, baselineSelection: null, periods: [], workloads: [] },
      })
      expect(example).not.toHaveBeenCalled()
    } finally {
      example.mockRestore()
    }
  })
  it('rev를 조회하고, 이동 주소에 입력 전체를 기록하지 않으며, 공유 주소는 s만 포함한다. 기존 주소의 결정 질문 값은 무시한다', async () => {
    const f = await platformProjectViews(),
      request = vi.fn(async () => f.revision)
    window.history.replaceState(
      null,
      '',
      `/?rev=${f.revision.id}&viewMode=presentation&questionType=savings`,
    )
    const services = createScenarioStoreServices(true, { request } as Parameters<
      typeof createScenarioStoreServices
    >[1])
    const loaded = await services.loadInitial()
    expect(loaded).toMatchObject({
      savedRevision: { id: f.revision.id },
      scenario: f.revision.input,
      viewMode: 'presentation',
    })
    expect(loaded).not.toHaveProperty('questionType')
    expect(request).toHaveBeenCalledWith(`/api/scenario-revisions/${f.revision.id}`)
    services.writeRevisionToUrl?.(f.revision.id, { viewMode: 'review' })
    expect(new URLSearchParams(window.location.search).has('s')).toBe(false)
    const share = new URL(await buildShareUrl(f.revision.input))
    expect(share.searchParams.has('s')).toBe(true)
    expect(share.searchParams.has('rev')).toBe(false)
  })
  it('프로젝트 화면 주소에는 시나리오 입력과 개정 인자를 추가하지 않는다', async () => {
    const f = await platformProjectViews()
    window.history.replaceState(null, '', '/projects')
    const services = createScenarioStoreServices(false)
    services.writeToUrl(f.revision.input, {})
    services.writeRevisionToUrl?.(f.revision.id, {})
    expect(window.location.search).toBe('')
  })
  it('하드웨어 화면 주소에는 비교 조건(hw)을 유지하고, 시나리오 입력과 개정 인자를 기록한다', async () => {
    const f = await platformProjectViews()
    window.history.replaceState(null, '', '/hardware?hw=state')
    const services = createScenarioStoreServices(false)
    services.writeToUrl(f.revision.input, {})
    const written = new URLSearchParams(window.location.search)
    expect(written.get('hw')).toBe('state')
    expect(written.has('s')).toBe(true)
    services.writeRevisionToUrl?.(f.revision.id, {})
    const revised = new URLSearchParams(window.location.search)
    expect(revised.get('hw')).toBe('state')
    expect(revised.get('rev')).toBe(f.revision.id)
    expect(revised.has('s')).toBe(false)
  })
  it('다른 계정은 같은 탭에 보관한 입력을 복원하지 않는다', async () => {
    const f = await platformProjectViews(),
      services = createScenarioStoreServices(true)
    services.saveDraft?.(f.revision.id, f.revision.input)
    expect(services.readDraft?.(f.revision.id)).toEqual(f.revision.input)
    Object.defineProperty(window, 'Clerk', {
      value: { loaded: true, user: { id: 'second-user' } },
      configurable: true,
    })
    expect(services.readDraft?.(f.revision.id)).toBeNull()
  })
  it('로그인 전에 보관한 입력은 처음 연 공유 링크의 출처를 유지한다', async () => {
    const f = await platformProjectViews()
    rememberPendingSave(f.revision.input, 'share_link')
    window.history.replaceState(null, '', '/mix?save=1')
    expect(await createScenarioStoreServices(true).loadInitial()).toMatchObject({
      scenario: f.revision.input,
      source: 'share_link',
    })
  })
  it('충돌 뒤 보관한 입력은 같은 계정과 최신 개정에서만 다시 열 수 있다', async () => {
    const f = await platformProjectViews()
    rememberConflictBackup(f.revision.id, f.revision.input)
    expect(readConflictBackup(f.revision.id)).toEqual(f.revision.input)
    expect(readConflictBackup('다른 개정')).toBeNull()
    Object.defineProperty(window, 'Clerk', {
      value: { loaded: true, user: { id: 'second-user' } },
      configurable: true,
    })
    expect(readConflictBackup(f.revision.id)).toBeNull()
    clearConflictBackup(f.revision.id)
    expect(sessionStorage.length).toBe(0)
  })
})
