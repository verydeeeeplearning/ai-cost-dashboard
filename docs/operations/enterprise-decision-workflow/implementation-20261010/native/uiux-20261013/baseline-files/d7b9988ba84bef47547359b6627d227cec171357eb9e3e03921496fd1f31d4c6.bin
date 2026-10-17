'use client'
import { useState } from 'react'
import type { ProjectDto, ScenarioDto } from '@/application/platform/dtos/projects'
import { SideDrawer } from '../side-drawer'
import { platformScreenError } from '@/presentation/platform/platform-error'
import styles from './platform-projects.module.css'

export interface ForkFields {
  readonly name: string
  readonly purpose: NonNullable<ScenarioDto['forkedFrom']>['purpose']
  readonly targetProjectId?: string
  readonly referenceReleaseId?: string
}
export function ForkDialog({
  defaultName,
  projects,
  currentReleaseId,
  onClose,
  onFork,
}: {
  readonly defaultName: string
  readonly projects: readonly ProjectDto[]
  /** 가격 갱신 복제의 기본 공개 가격 버전이다. 현재 공개 버전을 알면 입력 없이 복제할 수 있다. */
  readonly currentReleaseId?: string
  readonly onClose: () => void
  readonly onFork: (fields: ForkFields) => Promise<void>
}) {
  const [name, setName] = useState(`${defaultName} 복제`),
    [purpose, setPurpose] = useState<ForkFields['purpose']>('copy'),
    [targetProjectId, setTarget] = useState(
      projects.find((project) => project.status === 'active')?.id ?? '',
    ),
    [release, setRelease] = useState(currentReleaseId ?? ''),
    [pending, setPending] = useState(false),
    [error, setError] = useState<string | null>(null)
  return (
    <SideDrawer title="시나리오 복제" onClose={onClose}>
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault()
          setPending(true)
          setError(null)
          void onFork({
            name,
            purpose,
            ...(targetProjectId ? { targetProjectId } : {}),
            ...(purpose === 'price_refresh' ? { referenceReleaseId: release } : {}),
          })
            .then(onClose)
            .catch((cause: unknown) => setError(platformScreenError(cause).message))
            .finally(() => setPending(false))
        }}
      >
        <label>
          복제 시나리오 이름
          <input
            required
            maxLength={100}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label>
          목적
          <select
            value={purpose}
            onChange={(event) => setPurpose(event.target.value as ForkFields['purpose'])}
          >
            <option value="copy">복제</option>
            <option value="experiment">실험</option>
            <option value="price_refresh">가격 갱신</option>
          </select>
        </label>
        <label>
          대상 프로젝트
          <select value={targetProjectId} onChange={(event) => setTarget(event.target.value)}>
            {projects
              .filter((project) => project.status === 'active')
              .map((project) => (
                <option value={project.id} key={project.id}>
                  {project.name}
                </option>
              ))}
          </select>
        </label>
        {purpose === 'price_refresh' ? (
          <label>
            기준정보 릴리스
            <input required value={release} onChange={(event) => setRelease(event.target.value)} />
          </label>
        ) : null}
        <p>복제 뒤에는 새 시나리오의 개정 이력을 확인할 수 있다.</p>
        {error ? <p role="alert">{error}</p> : null}
        <button type="submit" disabled={pending}>
          복제하기
        </button>
      </form>
    </SideDrawer>
  )
}
