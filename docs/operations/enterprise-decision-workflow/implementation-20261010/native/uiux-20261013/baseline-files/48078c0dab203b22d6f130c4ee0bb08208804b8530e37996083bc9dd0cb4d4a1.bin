'use client'
import { useState } from 'react'
import type {
  ProjectDto,
  ProjectUserRef,
  RevisionDetailDto,
} from '@/application/platform/dtos/projects'
import { SideDrawer } from '../side-drawer'
import { platformScreenError } from '@/presentation/platform/platform-error'
import { changedInputLabel } from '@/presentation/view-models/changed-fields'
import { userDisplayName } from '@/presentation/view-models/user-label'
import { formatLocalDateTime } from '@/presentation/view-models/format'
import { ProjectForm, type ProjectFields } from './project-form'
import styles from './platform-projects.module.css'

export interface SaveFields {
  readonly projectId: string
  readonly name: string
  readonly note: string
  readonly assumptions: RevisionDetailDto['assumptions']
}
export interface RevisionConflictDetails {
  readonly latestRevisionId: string
  readonly latestRevisionNumber: number
  readonly savedBy: ProjectUserRef
  readonly savedAt: string
}
export function SaveDialog({
  mode,
  projects,
  revision,
  changes = [],
  onClose,
  onSave,
  onCreateProject,
}: {
  readonly mode: 'create' | 'revision'
  readonly projects: readonly ProjectDto[]
  readonly revision?: RevisionDetailDto
  readonly changes?: RevisionDetailDto['changes']
  readonly onClose: () => void
  readonly onSave: (fields: SaveFields) => Promise<void>
  readonly onCreateProject?: (fields: ProjectFields) => Promise<ProjectDto>
}) {
  const [projectId, setProject] = useState(revision?.projectId ?? projects[0]?.id ?? ''),
    [name, setName] = useState(`시나리오 ${new Date().toLocaleDateString('sv-SE')}`),
    [note, setNote] = useState(''),
    [owner, setOwner] = useState(revision?.assumptions.owner ?? ''),
    [memo, setMemo] = useState(revision?.assumptions.memo ?? ''),
    [openItems, setOpenItems] = useState(revision?.assumptions.openItems.join('\n') ?? ''),
    [pending, setPending] = useState(false),
    [error, setError] = useState<string | null>(null),
    [creatingProject, setCreatingProject] = useState(false),
    [created, setCreated] = useState<readonly ProjectDto[]>([])
  return (
    <SideDrawer title={mode === 'create' ? '프로젝트에 저장' : '새 개정본 저장'} onClose={onClose}>
      {creatingProject && onCreateProject ? (
        <ProjectForm
          onSubmit={async (fields) => {
            const project = await onCreateProject(fields)
            setCreated((rows) => [...rows, project])
            setProject(project.id)
            setCreatingProject(false)
          }}
        />
      ) : (
        <form
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault()
            setPending(true)
            setError(null)
            void onSave({
              projectId,
              name,
              note,
              assumptions: {
                owner,
                memo,
                openItems: openItems
                  .split('\n')
                  .map((item) => item.trim())
                  .filter(Boolean),
              },
            })
              .catch((cause: unknown) => setError(platformScreenError(cause).message))
              .finally(() => setPending(false))
          }}
        >
          {mode === 'create' ? (
            <>
              <label>
                대상 프로젝트
                <select
                  required
                  value={projectId}
                  onChange={(event) => setProject(event.target.value)}
                >
                  <option value="" disabled>
                    프로젝트 선택
                  </option>
                  {[...projects, ...created].map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name}
                    </option>
                  ))}
                </select>
              </label>
              {onCreateProject ? (
                <button type="button" onClick={() => setCreatingProject(true)}>
                  새 프로젝트 만들기
                </button>
              ) : null}
              <label>
                시나리오 이름
                <input
                  required
                  maxLength={100}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </label>
            </>
          ) : (
            <>
              <p>기준 개정 {revision?.number}</p>
              <h3>바뀐 입력 항목</h3>
              {changes.length ? (
                <ul>
                  {changes.map((change) => (
                    <li key={change.path}>
                      {changedInputLabel(change.path)}: {JSON.stringify(change.before)} →{' '}
                      {JSON.stringify(change.after)}
                    </li>
                  ))}
                </ul>
              ) : (
                <p>바뀐 입력이 없다.</p>
              )}
            </>
          )}
          <label>
            개정 메모
            <textarea
              maxLength={500}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          <label>
            담당자
            <input
              maxLength={100}
              value={owner}
              onChange={(event) => setOwner(event.target.value)}
            />
          </label>
          <label>
            가정 메모
            <textarea
              maxLength={2000}
              value={memo}
              onChange={(event) => setMemo(event.target.value)}
            />
          </label>
          <label>
            미확정 항목
            <textarea value={openItems} onChange={(event) => setOpenItems(event.target.value)} />
          </label>
          <p>미확정 항목은 한 줄에 1개씩 입력한다.</p>
          {error ? <p role="alert">{error}</p> : null}
          <button type="submit" disabled={pending || (mode === 'create' && !projectId)}>
            저장
          </button>
        </form>
      )}
    </SideDrawer>
  )
}
export function ConflictDialog({
  latest,
  onLatest,
  onCopy,
  onClose,
}: {
  readonly latest: RevisionConflictDetails
  readonly onLatest: () => void
  readonly onCopy: () => void
  readonly onClose: () => void
}) {
  return (
    <SideDrawer title="저장 충돌" onClose={onClose}>
      <div className={styles.form}>
        <p>
          다른 사용자({userDisplayName(latest.savedBy)})가 개정 {latest.latestRevisionNumber}를
          저장했다({formatLocalDateTime(latest.savedAt)}).
        </p>
        <button type="button" onClick={onLatest}>
          최신 개정본 열기
        </button>
        <button type="button" onClick={onCopy}>
          내 변경을 새 시나리오로 저장
        </button>
        <button type="button" onClick={onClose}>
          취소
        </button>
      </div>
    </SideDrawer>
  )
}
