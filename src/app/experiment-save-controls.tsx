'use client'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import type { ProjectDto, SaveResultDto } from '@/application/platform/dtos/projects'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { ExperimentsViewDto } from '@/application/dtos/experiments-view'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformApiError } from '@/infrastructure/api-client/platform-api-client'
import type { OptimizationExperimentDto } from '@/application/platform/dtos/budgets'
import { diffScenarioInputs } from '@/domain/platform/projects/scenario-input-diff'
import { SideDrawer } from '@/presentation/components/side-drawer'
import { platformScreenError } from '@/presentation/platform/platform-error'
import { useScenarioStore } from '@/presentation/state/scenario-store'
import { usePlatformOrganization } from './use-platform-organization'
import styles from '@/presentation/components/platform/platform-projects.module.css'

/** 현재 저장 개정의 실험 설정을 복제 시나리오에 저장한다. */
export function ExperimentSaveControls({
  preview,
}: {
  readonly preview?: { readonly input: ScenarioInput; readonly view: ExperimentsViewDto }
} = {}) {
  const store = useScenarioStore(),
    context = usePlatformOrganization(),
    router = useRouter()
  const ready = store.state.status === 'ready' ? store.state : undefined,
    revision = ready?.savedRevision
  const [project, setProject] = useState<{ ownerId: string; project: ProjectDto } | null>(null)
  const [open, setOpen] = useState(false),
    [name, setName] = useState('실험 시나리오'),
    [pending, setPending] = useState(false),
    [error, setError] = useState<string | null>(null)
  const [mode, setMode] = useState<'preview' | 'adopt'>('preview')
  const [savedNotice, setSavedNotice] = useState<string>()
  const currentOperation = useRef<{
    readonly ownerId: string | undefined
    readonly input: string
  } | null>(null)
  const lastRequest = useRef<{ readonly signature: string; readonly key: string } | undefined>(
    undefined,
  )
  const ownerId = context.me?.user?.id,
    projectId = revision?.projectId
  useEffect(() => {
    if (!projectId || !ownerId) return
    let active = true
    void context.api
      .request<ProjectDto>(`/api/projects/${projectId}`)
      .then((value) => {
        if (active) setProject({ ownerId, project: value })
      })
      .catch((cause: unknown) => {
        if (active) setError(platformScreenError(cause).message)
      })
    return () => {
      active = false
    }
  }, [context.api, ownerId, projectId])
  const current =
    project && project.ownerId === ownerId && project.project.id === projectId
      ? project.project
      : null
  const canWrite =
    context.me?.organizations
      .find((org) => org.id === current?.organizationId)
      ?.permissions.includes('scenario.write') ?? false
  const otherChanges =
    revision && ready
      ? diffScenarioInputs(revision.input, ready.scenario).some(
          (change) => !change.path.startsWith('experiments'),
        )
      : false
  const enabled = Boolean(revision && current?.status === 'active' && canWrite && !otherChanges)
  const inputKey = ready === undefined ? '' : canonicalJson(ready.scenario)
  useEffect(() => {
    currentOperation.current = { ownerId, input: inputKey }
    return () => {
      currentOperation.current = null
    }
  }, [ownerId, inputKey])
  const canAdopt = Boolean(
    revision &&
    current?.status === 'active' &&
    canWrite &&
    preview?.view.adoption !== undefined &&
    canonicalJson(preview.input) === inputKey,
  )
  return (
    <section className={styles.page} aria-label="실험 시나리오 저장">
      <div className={styles.actions}>
        <button
          type="button"
          disabled={!enabled || pending}
          onClick={() => {
            setMode('preview')
            setOpen(true)
            setError(null)
          }}
        >
          실험 시나리오로 저장
        </button>
        <button
          type="button"
          disabled={!canAdopt || pending}
          onClick={() => {
            setMode('adopt')
            setOpen(true)
            setError(null)
          }}
        >
          {otherChanges ? '수정 내용 저장 후 개선안 채택' : '개선안 채택'}
        </button>
      </div>
      <p>
        {!revision
          ? '먼저 시나리오를 프로젝트에 저장한다.'
          : otherChanges
            ? '실험 설정 외의 변경 입력은 새 개정본으로 먼저 저장한다.'
            : !canWrite
              ? '실험을 저장하려면, 편집자 역할이 필요하다.'
              : '기준 개정본의 입력과 승인 예산을 유지하고, 실험 설정을 새 시나리오로 복제한다.'}
      </p>
      {!open && error ? <p role="alert">{error}</p> : null}
      {savedNotice === undefined ? null : <p role="status">{savedNotice}</p>}
      {open ? (
        <SideDrawer
          title={mode === 'adopt' ? '개선안 채택' : '실험 시나리오로 저장'}
          onClose={() => {
            if (!pending) setOpen(false)
          }}
        >
          <form
            className={styles.form}
            onSubmit={(event) => {
              event.preventDefault()
              if (!(mode === 'adopt' ? canAdopt : enabled) || !revision || !ready || pending) return
              setPending(true)
              setError(null)
              const allowedInputs = [inputKey]
              const isCurrent = () =>
                currentOperation.current?.ownerId === ownerId &&
                currentOperation.current !== null &&
                allowedInputs.includes(currentOperation.current.input)
              const request = async <T,>(path: string, body: unknown): Promise<T> => {
                const signature = canonicalJson({ ownerId, path, body })
                if (lastRequest.current?.signature !== signature)
                  lastRequest.current = { signature, key: crypto.randomUUID() }
                const key = lastRequest.current.key
                const send = () => {
                  if (!isCurrent())
                    throw new Error('현재 입력이나 계정이 바뀌었다. 개선안을 다시 검토한다.')
                  return context.api.request<T>(path, { method: 'POST', body, idempotencyKey: key })
                }
                try {
                  return await send()
                } catch (cause) {
                  if (
                    cause instanceof TypeError ||
                    (cause instanceof PlatformApiError && cause.retryable)
                  )
                    return send()
                  throw cause
                }
              }
              void (async () => {
                let base = revision
                if (mode === 'adopt' && otherChanges) {
                  const saved = await request<SaveResultDto>(
                    `/api/scenarios/${revision.scenarioId}/revisions`,
                    {
                      expectedRevisionId: revision.id,
                      input: ready.scenario,
                      note: '개선안 채택 전 수정 내용 저장',
                    },
                  )
                  if (!isCurrent()) return
                  base = saved.revision
                  allowedInputs.push(canonicalJson(base.input))
                  setSavedNotice(
                    `개정 ${base.number}에 수정 내용을 저장했다. 채택이 실패하면 채택만 다시 시도한다.`,
                  )
                  store.adoptRevision(base)
                }
                const binding = mode === 'adopt' ? preview!.view.adoption! : undefined
                const saved = await request<OptimizationExperimentDto>(
                  '/api/optimization-experiments',
                  {
                    baseRevisionId: base.id,
                    name,
                    experiments:
                      mode === 'adopt' ? binding!.rules : (ready.scenario.experiments ?? {}),
                    ...(binding === undefined
                      ? {}
                      : {
                          mode: 'adopt',
                          expectedInputHash: binding.inputHash,
                          expectedPreviewHash: binding.previewHash,
                        }),
                  },
                )
                if (!isCurrent()) return
                if (saved.run.status === 'failed') {
                  setSavedNotice(
                    `개정 ${saved.revision.number}을 저장했지만 계산이 실패했다. 저장한 실행에서 실패 상태를 확인한다.`,
                  )
                  setOpen(false)
                  return
                }
                store.startComparison(saved.revision.input, saved.revision)
                router.push(`/projects/${saved.scenario.projectId}/scenarios/${saved.scenario.id}`)
              })()
                .catch((cause: unknown) => {
                  if (isCurrent()) setError(platformScreenError(cause).message)
                })
                .finally(() => {
                  if (currentOperation.current !== null) setPending(false)
                })
            }}
          >
            <p>기준 개정 {revision?.number}을 복제한다.</p>
            <label>
              {mode === 'adopt' ? '비교안 이름' : '실험 시나리오 이름'}
              <input
                required
                maxLength={100}
                value={name}
                disabled={pending}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            {error ? <p role="alert">{error}</p> : null}
            <button type="submit" disabled={pending || !name.trim()}>
              {mode === 'adopt' ? '개선안 채택' : '실험 저장'}
            </button>
          </form>
        </SideDrawer>
      ) : null}
    </section>
  )
}
