'use client'
import Link from 'next/link'
import { useState } from 'react'
import type { ProjectDto } from '@/application/platform/dtos/projects'
import { SideDrawer } from '../side-drawer'
import { formatLocalDateTime, formatMoneyFull } from '@/presentation/view-models/format'
import { userDisplayName } from '@/presentation/view-models/user-label'
import { PlatformTable } from './platform-table'
import { PlatformTabs } from './platform-tabs'
import { ProjectForm, type ProjectFields } from './project-form'
import styles from './platform-projects.module.css'

export interface ProjectListProps {
  readonly organizationName: string
  readonly projects: readonly ProjectDto[]
  readonly canWrite: boolean
  readonly status: 'active' | 'archived'
  readonly loading?: boolean
  readonly error?: string | null
  readonly onCreate: (fields: ProjectFields) => Promise<void>
  readonly onStatusChange: (status: 'active' | 'archived') => void
  readonly onRetry: () => void
}
/** 현재 조직의 실제 프로젝트와 저장·조회 권한을 표시한다. */
export function ProjectList(props: ProjectListProps) {
  const [creating, setCreating] = useState(false)
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1>프로젝트</h1>
          <p>{props.organizationName}</p>
        </div>
        {props.canWrite ? (
          <button type="button" onClick={() => setCreating(true)}>
            새 프로젝트
          </button>
        ) : (
          <p>새 프로젝트를 만들려면, 편집자 역할이 필요하다.</p>
        )}
      </header>
      <PlatformTabs
        panelId="project-list-panel"
        label="프로젝트 상태"
        selected={props.status}
        items={[
          { id: 'active', label: '진행 중' },
          { id: 'archived', label: '보관' },
        ]}
        onSelect={props.onStatusChange}
      />
      {props.error ? (
        <div role="alert">
          <p>{props.error}</p>
          <button type="button" onClick={props.onRetry}>
            다시 시도
          </button>
        </div>
      ) : null}
      <section
        className={styles.panel}
        role="tabpanel"
        id="project-list-panel"
        aria-labelledby={`project-list-panel-${props.status}`}
      >
        {props.loading ? (
          <>
            <p role="status">프로젝트를 불러오는 중이다.</p>
            <PlatformTable label="프로젝트">
              <tbody>
                {Array.from({ length: 5 }, (_, index) => (
                  <tr className={styles.skeleton} key={index}>
                    <td aria-hidden="true">&nbsp;</td>
                  </tr>
                ))}
              </tbody>
            </PlatformTable>
          </>
        ) : props.projects.length === 0 ? (
          <>
            <p>
              {props.status === 'archived'
                ? '보관한 프로젝트가 없다.'
                : '첫 프로젝트를 만든다. 조회 화면에서 만든 시나리오를 프로젝트에 저장하거나, 브라우저에 저장한 시나리오를 가져올 수 있다.'}
            </p>
            <Link href="/">의사결정 요약으로 이동</Link>
          </>
        ) : (
          <PlatformTable label="프로젝트">
            <thead>
              <tr>
                {[
                  '프로젝트와 고객·부서',
                  '목적',
                  '시나리오 수',
                  '승인 예산',
                  '최근 변경',
                  '만든 사람',
                ].map((label) => (
                  <th key={label} scope="col">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {props.projects.map((project) => (
                <tr key={project.id}>
                  <th scope="row">
                    <Link href={`/projects/${project.id}`}>{project.name}</Link>
                    {project.client ? <p>{project.client}</p> : null}
                  </th>
                  <td>{project.purpose || '목적 없음'}</td>
                  <td>
                    진행 중 {project.scenarioCount.active}개 · 보관 {project.scenarioCount.archived}
                    개
                  </td>
                  <td>
                    {project.currentBaseline === null
                      ? '없음'
                      : formatMoneyFull({
                          amount: project.currentBaseline.cumulative,
                          currency: project.currentBaseline.currency,
                        })}
                  </td>
                  <td>{formatLocalDateTime(project.updatedAt)}</td>
                  <td>{userDisplayName(project.createdBy)}</td>
                </tr>
              ))}
            </tbody>
          </PlatformTable>
        )}
      </section>
      {creating ? (
        <SideDrawer title="새 프로젝트" onClose={() => setCreating(false)}>
          <ProjectForm
            onSubmit={async (fields) => {
              await props.onCreate(fields)
              setCreating(false)
            }}
          />
        </SideDrawer>
      ) : null}
    </div>
  )
}
