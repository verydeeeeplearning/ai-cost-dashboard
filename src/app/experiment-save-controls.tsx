'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import type { ProjectDto } from '@/application/platform/dtos/projects'
import type { OptimizationExperimentDto } from '@/application/platform/dtos/budgets'
import { diffScenarioInputs } from '@/domain/platform/projects/scenario-input-diff'
import { SideDrawer } from '@/presentation/components/side-drawer'
import { platformScreenError } from '@/presentation/platform/platform-error'
import { useScenarioStore } from '@/presentation/state/scenario-store'
import { usePlatformOrganization } from './use-platform-organization'
import styles from '@/presentation/components/platform/platform-projects.module.css'

/** 현재 저장 개정의 실험 설정을 복제 시나리오에 저장한다. */
export function ExperimentSaveControls() {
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
  return (
    <section className={styles.page} aria-label="실험 시나리오 저장">
      <div className={styles.actions}>
        <button
          type="button"
          disabled={!enabled || pending}
          onClick={() => {
            setOpen(true)
            setError(null)
          }}
        >
          실험 시나리오로 저장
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
      {open ? (
        <SideDrawer
          title="실험 시나리오로 저장"
          onClose={() => {
            if (!pending) setOpen(false)
          }}
        >
          <form
            className={styles.form}
            onSubmit={(event) => {
              event.preventDefault()
              if (!enabled || !revision || !ready || pending) return
              setPending(true)
              setError(null)
              void context.api
                .request<OptimizationExperimentDto>('/api/optimization-experiments', {
                  method: 'POST',
                  body: {
                    baseRevisionId: revision.id,
                    name,
                    experiments: ready.scenario.experiments ?? {},
                  },
                })
                .then((saved) => {
                  router.push(
                    `/projects/${saved.scenario.projectId}/scenarios/${saved.scenario.id}`,
                  )
                })
                .catch((cause: unknown) => setError(platformScreenError(cause).message))
                .finally(() => setPending(false))
            }}
          >
            <p>기준 개정 {revision?.number}을 복제한다.</p>
            <label>
              실험 시나리오 이름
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
              실험 저장
            </button>
          </form>
        </SideDrawer>
      ) : null}
    </section>
  )
}
