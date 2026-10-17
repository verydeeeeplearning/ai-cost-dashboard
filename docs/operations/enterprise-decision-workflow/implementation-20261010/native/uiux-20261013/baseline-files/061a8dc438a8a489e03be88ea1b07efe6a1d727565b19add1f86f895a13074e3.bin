'use client'
import Link from 'next/link'
import { useState } from 'react'
import type { ProjectDto, ScenarioDto } from '@/application/platform/dtos/projects'
import { SideDrawer } from '../side-drawer'
import { platformScreenError } from '@/presentation/platform/platform-error'
import { formatLocalDateTime, formatMoneyFull } from '@/presentation/view-models/format'
import { storedCostText } from '@/presentation/view-models/stored-report-view'
import { userDisplayName } from '@/presentation/view-models/user-label'
import { PlatformTable } from './platform-table'
import { ProjectForm, type ProjectFields } from './project-form'
import { ForkDialog, type ForkFields } from './fork-dialog'
import { ConfirmDialog } from './confirm-dialog'
import { RunStatus } from './run-status'
import { PriceUpdatesPanel, type PriceUpdatesPanelProps } from './comparisons'
import styles from './platform-projects.module.css'

export interface ProjectDetailProps {
  readonly project: ProjectDto
  readonly scenarios: readonly ScenarioDto[]
  readonly targetProjects?: readonly ProjectDto[]
  readonly canWrite: boolean
  readonly onCreateScenario: (name: string, quoteMode: 'enterprise' | 'workload') => Promise<void>
  readonly onUpdate: (fields: ProjectFields) => Promise<void>
  readonly onArchive: () => Promise<void>
  readonly onRestore: () => Promise<void>
  readonly onFork: (scenario: ScenarioDto, fields: ForkFields) => Promise<void>
  readonly onArchiveScenario: (id: string) => Promise<void>
  readonly onImport?: () => void
  /** 가격 변경 알림(J4)이다. 조회 전이거나 조회하지 않는 화면에서는 표시하지 않는다. */
  readonly priceUpdates?: PriceUpdatesPanelProps
}
/** 프로젝트의 저장 상태와 실제 시나리오·실행 요약을 표시한다. */
export function ProjectDetail(props: ProjectDetailProps) {
  const [creating, setCreating] = useState(false),
    [editing, setEditing] = useState(false),
    [forking, setForking] = useState<ScenarioDto | null>(null),
    [archiving, setArchiving] = useState(false),
    [pending, setPending] = useState(false),
    [error, setError] = useState<string | null>(null)
  const archived = props.project.status === 'archived'
  const latest = [...props.scenarios].sort((a, b) =>
    b.latestRevision.createdAt.localeCompare(a.latestRevision.createdAt),
  )[0]
  const writable = props.canWrite && !archived
  async function action(work: () => Promise<void>) {
    setPending(true)
    setError(null)
    try {
      await work()
    } catch (cause) {
      setError(platformScreenError(cause).message)
    } finally {
      setPending(false)
    }
  }
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <Link href="/projects">프로젝트 목록</Link>
          <h1>{props.project.name}</h1>
          <p>
            {props.project.client || '고객·부서 없음'} · {props.project.defaultCurrency} ·{' '}
            {archived ? '보관' : '진행 중'}
          </p>
          <p>{props.project.purpose || '목적 없음'}</p>
        </div>
        {props.canWrite ? (
          <div className={styles.actions}>
            <button type="button" disabled={!writable || pending} onClick={() => setCreating(true)}>
              새 시나리오
            </button>
            {props.onImport ? (
              <button type="button" disabled={!writable || pending} onClick={props.onImport}>
                브라우저 시나리오 가져오기
              </button>
            ) : null}
            <button type="button" disabled={!writable || pending} onClick={() => setEditing(true)}>
              정보 변경
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => (archived ? void action(props.onRestore) : setArchiving(true))}
            >
              {archived ? '보관 해제' : '보관'}
            </button>
          </div>
        ) : (
          <p>프로젝트를 변경하려면, 편집자 역할이 필요하다.</p>
        )}
      </header>
      {archived ? <p>보관한 프로젝트다. 조회는 할 수 있지만, 저장할 수 없다.</p> : null}
      {error ? <p role="alert">{error}</p> : null}
      <div className={styles.cards}>
        <section className={styles.panel}>
          <h2>승인 예산</h2>
          {props.project.currentBaseline === null ? (
            <>
              <p>승인 예산이 없다.</p>
              <Link href={`/projects/${props.project.id}/budget`}>승인 예산과 이력 보기</Link>
            </>
          ) : (
            <>
              <Link href={`/projects/${props.project.id}/budget`}>
                {formatMoneyFull({
                  amount: props.project.currentBaseline.cumulative,
                  currency: props.project.currentBaseline.currency,
                })}
              </Link>
              <Link href={`/projects/${props.project.id}/actuals`}>예산 대비 실적 보기</Link>
            </>
          )}
        </section>
        <section className={styles.panel}>
          <h2>시나리오</h2>
          <p>
            진행 중 {props.project.scenarioCount.active}개 · 보관{' '}
            {props.project.scenarioCount.archived}개
          </p>
          <Link href={`/projects/${props.project.id}/comparisons`}>저장 비교 보기</Link>
        </section>
        <section className={styles.panel}>
          <h2>최근 저장</h2>
          <p>
            {latest
              ? `${latest.name} · 개정 ${latest.latestRevision.number} · ${formatLocalDateTime(latest.latestRevision.createdAt)}`
              : '저장 기록 없음'}
          </p>
        </section>
      </div>
      {props.priceUpdates ? <PriceUpdatesPanel {...props.priceUpdates} /> : null}
      <section className={styles.panel}>
        <h2>시나리오</h2>
        {props.scenarios.length === 0 ? (
          <p>시나리오가 없다. 새 시나리오를 만들거나 조회 화면의 시나리오를 저장한다.</p>
        ) : (
          <PlatformTable label="시나리오">
            <thead>
              <tr>
                {[
                  '시나리오',
                  '목적',
                  '최신 개정',
                  '저장자와 시각',
                  '계산 실행 키',
                  '결과 상태',
                  '누적 금액',
                  '동작',
                ].map((label) => (
                  <th scope="col" key={label}>
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {props.scenarios.map((scenario) => (
                <tr key={scenario.id}>
                  <th scope="row">
                    <Link href={`/projects/${props.project.id}/scenarios/${scenario.id}`}>
                      {scenario.name}
                    </Link>
                    {scenario.isBaselineScenario ? <p>승인 예산</p> : null}
                    {scenario.status === 'archived' ? <p>보관</p> : null}
                  </th>
                  <td>
                    {scenario.forkedFrom?.purpose === 'experiment'
                      ? '실험'
                      : scenario.forkedFrom?.purpose === 'price_refresh'
                        ? '가격 갱신'
                        : scenario.forkedFrom
                          ? '복제'
                          : '기본'}
                  </td>
                  <td>개정 {scenario.latestRevision.number}</td>
                  <td>
                    {userDisplayName(scenario.latestRevision.createdBy)}
                    <br />
                    {formatLocalDateTime(scenario.latestRevision.createdAt)}
                  </td>
                  <td className={styles.mono}>
                    {scenario.latestRevision.run?.calculationKey ?? '없음'}
                  </td>
                  <td>
                    <RunStatus run={scenario.latestRevision.run} />
                  </td>
                  <td>
                    {scenario.latestRevision.run?.summary
                      ? storedCostText(scenario.latestRevision.run.summary.cumulative)
                      : '결과 없음'}
                  </td>
                  <td>
                    <div className={styles.actions}>
                      <Link href={`/?rev=${scenario.latestRevision.id}`}>대시보드에서 열기</Link>
                      <Link href={`/models?rev=${scenario.latestRevision.id}`}>
                        이 안의 모델 변경
                      </Link>
                      <Link href={`/projects/${props.project.id}/scenarios/${scenario.id}`}>
                        개정 이력
                      </Link>
                      {props.canWrite ? (
                        <>
                          <button
                            type="button"
                            disabled={!writable || pending}
                            onClick={() => setForking(scenario)}
                          >
                            복제
                          </button>
                          <button
                            type="button"
                            disabled={!writable || scenario.status === 'archived' || pending}
                            onClick={() => void action(() => props.onArchiveScenario(scenario.id))}
                          >
                            보관
                          </button>
                        </>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </PlatformTable>
        )}
      </section>
      {creating ? (
        <SideDrawer title="새 시나리오" onClose={() => setCreating(false)}>
          <NewScenario onCreate={props.onCreateScenario} />
        </SideDrawer>
      ) : null}
      {editing ? (
        <SideDrawer title="프로젝트 정보 변경" onClose={() => setEditing(false)}>
          <ProjectForm
            initial={props.project}
            submitLabel="정보 저장"
            onSubmit={async (fields) => {
              await props.onUpdate(fields)
              setEditing(false)
            }}
          />
        </SideDrawer>
      ) : null}
      {forking ? (
        <ForkDialog
          defaultName={forking.name}
          projects={props.targetProjects ?? [props.project]}
          {...(props.priceUpdates
            ? { currentReleaseId: props.priceUpdates.updates.currentReleaseId }
            : {})}
          onClose={() => setForking(null)}
          onFork={(fields) => props.onFork(forking, fields)}
        />
      ) : null}
      {archiving ? (
        <ConfirmDialog
          title="프로젝트 보관"
          message="프로젝트를 보관하면, 조회할 수 있으며 새 시나리오와 개정본을 저장할 수 없다."
          confirmLabel="보관"
          pending={pending}
          onCancel={() => setArchiving(false)}
          onConfirm={() =>
            void action(async () => {
              await props.onArchive()
              setArchiving(false)
            })
          }
        />
      ) : null}
    </div>
  )
}

function NewScenario({ onCreate }: { readonly onCreate: ProjectDetailProps['onCreateScenario'] }) {
  const [name, setName] = useState('새 시나리오'),
    [mode, setMode] = useState<'enterprise' | 'workload'>('enterprise'),
    [pending, setPending] = useState(false),
    [error, setError] = useState<string | null>(null)
  return (
    <form
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault()
        setPending(true)
        setError(null)
        void onCreate(name, mode)
          .catch((cause: unknown) => setError(platformScreenError(cause).message))
          .finally(() => setPending(false))
      }}
    >
      <label>
        시나리오 이름
        <input
          required
          maxLength={100}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <label>
        견적 방식
        <select
          value={mode}
          onChange={(event) => setMode(event.target.value as 'enterprise' | 'workload')}
        >
          <option value="enterprise">전사 기본 견적</option>
          <option value="workload">업무 단위 견적</option>
        </select>
      </label>
      {error ? <p role="alert">{error}</p> : null}
      <button type="submit" disabled={pending}>
        시나리오 만들기
      </button>
    </form>
  )
}
