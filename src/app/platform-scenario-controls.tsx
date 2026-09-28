'use client'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import type { ProjectDto, SaveResultDto } from '@/application/platform/dtos/projects'
import { diffScenarioInputs } from '@/domain/platform/projects/scenario-input-diff'
import { PlatformApiError } from '@/infrastructure/api-client/platform-api-client'
import { ScenarioContext } from '@/presentation/components/platform/scenario-context'
import {
  SaveDialog,
  ConflictDialog,
  type SaveFields,
  type RevisionConflictDetails,
} from '@/presentation/components/platform/save-dialogs'
import type { ContextBarClientRecord } from '@/presentation/components/context-bar'
import { useScenarioStore } from '@/presentation/state/scenario-store'
import { platformScreenError } from '@/presentation/platform/platform-error'
import { listAllPages } from './platform-pages'
import {
  PENDING_SAVE_KEY,
  rememberPendingSave,
  rememberConflictBackup,
  readConflictBackup,
  clearConflictBackup,
} from './saved-scenario-services'
import { usePlatformOrganization } from './use-platform-organization'
import styles from '@/presentation/components/context-bar.module.css'

/** 현재 입력, 로그인, 조직 권한과 서버 저장 응답을 연결한다. */
export function PlatformScenarioControls({ client }: { readonly client?: ContextBarClientRecord }) {
  const context = usePlatformOrganization(),
    store = useScenarioStore(),
    router = useRouter()
  const ready = store.state.status === 'ready' ? store.state : undefined
  const revision = ready?.savedRevision
  const [dialog, setDialog] = useState<'create' | 'revision' | null>(null),
    [projects, setProjects] = useState<readonly ProjectDto[]>([]),
    [savedOrganizationId, setSavedOrganizationId] = useState<string | null>(null),
    [saving, setSaving] = useState(false),
    [failed, setFailed] = useState(false),
    [notice, setNotice] = useState<string | null>(null),
    [conflict, setConflict] = useState<RevisionConflictDetails | null>(null),
    [backup, setBackup] = useState<SaveResultDto['revision']['input'] | null>(null)
  const resumed = useRef(false)
  const [targetOrganizationId, setTargetOrganizationId] = useState<string | null>(null)
  const writable =
    context.me?.organizations.filter((organization) =>
      organization.permissions.includes('scenario.write'),
    ) ?? []
  const target =
    writable.find((organization) => organization.id === context.organization?.id) ?? writable[0]
  const canWrite =
    savedOrganizationId !== null &&
    writable.some((organization) => organization.id === savedOrganizationId)
  const savedProjectId = revision?.projectId
  const actorId = context.me?.user?.id
  const savedRevisionId = revision?.id
  useEffect(() => {
    let active = true
    void Promise.resolve().then(() => {
      if (active) setBackup(savedRevisionId && actorId ? readConflictBackup(savedRevisionId) : null)
    })
    return () => {
      active = false
    }
  }, [savedRevisionId, actorId])
  useEffect(() => {
    if (!savedProjectId || !actorId) return
    let active = true
    void context.api
      .request<ProjectDto>(`/api/projects/${savedProjectId}`)
      .then((project) => {
        if (active) setSavedOrganizationId(project.organizationId)
      })
      .catch((cause: unknown) => {
        if (active) setNotice(platformScreenError(cause).message)
      })
    return () => {
      active = false
    }
  }, [context.api, savedProjectId, actorId])

  async function open(mode: 'create' | 'revision') {
    if (!ready) return
    if (!context.isSignedIn) {
      rememberPendingSave(ready.scenario, ready.source)
      const url = new URL(window.location.href)
      url.searchParams.delete('s')
      url.searchParams.delete('rev')
      url.searchParams.set('save', '1')
      router.push(`/sign-in?redirect_url=${encodeURIComponent(url.pathname + url.search)}`)
      return
    }
    if (!target) {
      setNotice('편집 권한이 있는 조직이 없다.')
      return
    }
    setSaving(true)
    setFailed(false)
    try {
      const organizationId = revision ? (savedOrganizationId ?? target.id) : target.id
      setTargetOrganizationId(organizationId)
      setProjects(
        await listAllPages<ProjectDto>(
          context.api,
          `/api/projects?organizationId=${organizationId}&status=active`,
        ),
      )
      setDialog(mode)
    } catch (cause) {
      setNotice(platformScreenError(cause).message)
    } finally {
      setSaving(false)
    }
  }
  useEffect(() => {
    if (
      !context.isSignedIn ||
      !context.me ||
      !ready ||
      resumed.current ||
      new URLSearchParams(window.location.search).get('save') !== '1'
    )
      return
    resumed.current = true
    void Promise.resolve().then(() => open('create'))
  })

  async function save(fields: SaveFields) {
    if (!ready) return
    setSaving(true)
    setFailed(false)
    setNotice(null)
    const key = crypto.randomUUID()
    const body =
      dialog === 'revision' && revision
        ? {
            expectedRevisionId: revision.id,
            input: ready.scenario,
            note: fields.note,
            assumptions: fields.assumptions,
            ...(client ? { client } : {}),
          }
        : {
            name: fields.name,
            input: ready.scenario,
            note: fields.note,
            assumptions: fields.assumptions,
            source: ready.source ?? 'editor',
            ...(client ? { client } : {}),
          }
    const path =
      dialog === 'revision' && revision
        ? `/api/scenarios/${revision.scenarioId}/revisions`
        : `/api/projects/${fields.projectId}/scenarios`
    const send = () =>
      context.api.request<SaveResultDto>(path, { method: 'POST', body, idempotencyKey: key })
    try {
      let result: SaveResultDto
      try {
        result = await send()
      } catch (cause) {
        if (cause instanceof TypeError || (cause instanceof PlatformApiError && cause.retryable))
          result = await send()
        else throw cause
      }
      store.adoptRevision(result.revision)
      setDialog(null)
      sessionStorage.removeItem(PENDING_SAVE_KEY)
      const url = new URL(window.location.href)
      url.searchParams.delete('save')
      window.history.replaceState(window.history.state, '', url)
      setNotice(
        result.unchanged
          ? '바뀐 입력이 없어 새 개정본을 만들지 않았다.'
          : result.matchesClient === false
            ? '화면의 계산 정보와 서버 계산 정보가 다르다. 저장한 결과는 서버 계산 기록을 따른다.'
            : `${result.revision.project.name}에 ${result.scenario.name}을 저장했다(개정 ${result.revision.number}).`,
      )
    } catch (cause) {
      setFailed(true)
      if (
        cause instanceof PlatformApiError &&
        cause.code === 'REVISION_CONFLICT' &&
        cause.details
      ) {
        setConflict(cause.details as unknown as RevisionConflictDetails)
        setDialog(null)
      } else throw cause
    } finally {
      setSaving(false)
    }
  }
  const changes = revision && ready ? diffScenarioInputs(revision.input, ready.scenario) : []
  return (
    <>
      {revision ? (
        <ScenarioContext
          revision={revision}
          dirty={store.dirty}
          canWrite={canWrite}
          saving={saving}
          failed={failed}
          clientKey={client?.calculationKey}
          clientEngine={client?.engineVersion}
          notice={ready?.draftRestored && !notice ? '저장하지 않은 변경을 복원했다.' : notice}
          onSave={() => void open('revision')}
        />
      ) : (
        <div className={styles.actions}>
          <button
            className={styles.button}
            type="button"
            disabled={!ready || !context.isLoaded || (context.isSignedIn && !context.me) || saving}
            onClick={() => void open('create')}
          >
            프로젝트에 저장
          </button>
          {context.isSignedIn && context.me && !target ? (
            <span>편집 권한이 있는 조직이 없다.</span>
          ) : null}
          {notice ? <p role="status">{notice}</p> : null}
        </div>
      )}
      {backup ? (
        <button
          type="button"
          onClick={() => {
            store.restoreDraft(backup)
            if (savedRevisionId) clearConflictBackup(savedRevisionId)
            setBackup(null)
            setNotice('보관한 변경을 다시 열었다.')
          }}
        >
          보관한 변경 다시 열기
        </button>
      ) : null}
      {dialog ? (
        <SaveDialog
          mode={dialog}
          projects={projects}
          revision={dialog === 'revision' ? revision : undefined}
          changes={changes}
          onClose={() => setDialog(null)}
          onSave={save}
          onCreateProject={async (fields) =>
            context.api.request<ProjectDto>('/api/projects', {
              method: 'POST',
              body: { organizationId: targetOrganizationId ?? target?.id, ...fields },
            })
          }
        />
      ) : null}
      {conflict ? (
        <ConflictDialog
          latest={conflict}
          onClose={() => setConflict(null)}
          onCopy={() => {
            setConflict(null)
            void open('create')
          }}
          onLatest={() => {
            if (ready) {
              setBackup(ready.scenario)
              rememberConflictBackup(conflict.latestRevisionId, ready.scenario)
            }
            const id = conflict.latestRevisionId
            setConflict(null)
            void store.openRevision(id).then(() => setNotice('내 변경은 현재 탭에 보관했다.'))
          }}
        />
      ) : null}
    </>
  )
}
