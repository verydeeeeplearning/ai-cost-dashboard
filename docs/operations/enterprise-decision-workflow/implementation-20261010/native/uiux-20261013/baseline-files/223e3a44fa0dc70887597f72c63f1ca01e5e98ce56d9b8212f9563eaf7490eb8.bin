'use client'
import Link from 'next/link'
import { useRef, useState, type ReactNode } from 'react'
import type {
  ProjectDto,
  ScenarioDto,
  RevisionSummaryDto,
  RevisionDetailDto,
} from '@/application/platform/dtos/projects'
import type { CalculationRunDto } from '@/application/platform/dtos/calculations'
import { SideDrawer } from '../side-drawer'
import { formatLocalDateTime } from '@/presentation/view-models/format'
import { storedCostText } from '@/presentation/view-models/stored-report-view'
import { platformScreenError } from '@/presentation/platform/platform-error'
import { userDisplayName } from '@/presentation/view-models/user-label'
import { changedInputLabel } from '@/presentation/view-models/project-input-label'
import { PlatformTable } from './platform-table'
import { PlatformTabs } from './platform-tabs'
import { ForkDialog, type ForkFields } from './fork-dialog'
import { RunStatus } from './run-status'
import styles from './platform-projects.module.css'

type DetailTab = 'changes' | 'assumptions' | 'calculation' | 'links'
const TABS = [
  { id: 'changes', label: '입력 변경' },
  { id: 'assumptions', label: '가정' },
  { id: 'calculation', label: '계산 기록' },
  { id: 'links', label: '공개 링크' },
] as const
export interface ScenarioPageProps {
  readonly project: ProjectDto
  readonly scenario: ScenarioDto
  readonly revisions: readonly RevisionSummaryDto[]
  readonly revision: RevisionDetailDto
  readonly calculation: CalculationRunDto | null
  readonly targetProjects?: readonly ProjectDto[]
  readonly canWrite: boolean
  readonly canApprove: boolean
  readonly publicLinks?: ReactNode
  readonly onSelectRevision: (id: string) => void
  readonly onRename: (name: string) => Promise<void>
  readonly onFork: (fields: ForkFields) => Promise<void>
  readonly onArchive: () => Promise<void>
  readonly onRestore: () => Promise<void>
  readonly onRecalculate: () => Promise<void>
  readonly onApprove?: (runId: string) => void
}
/** 개정 선택과 계산 기록의 표시를 담당하며, 주소 변경과 API 요청은 호출자에게 전달한다. */
export function ScenarioPage(props: ScenarioPageProps) {
  const [tab, setTab] = useState<DetailTab>('changes'),
    [renaming, setRenaming] = useState(false),
    [forking, setForking] = useState(false),
    [name, setName] = useState(props.scenario.name),
    [pending, setPending] = useState(false),
    [error, setError] = useState<string | null>(null),
    [notice, setNotice] = useState<string | null>(null)
  const rows = useRef<(HTMLButtonElement | null)[]>([])
  const run = props.calculation
  const archived = props.scenario.status === 'archived'
  const writable = props.canWrite && !archived && props.project.status === 'active'
  async function action(work: () => Promise<void>) {
    setError(null)
    setPending(true)
    try {
      await work()
    } catch (cause) {
      setError(platformScreenError(cause).message)
    } finally {
      setPending(false)
    }
  }
  const copy = (value: string) =>
    void navigator.clipboard.writeText(value).then(
      () => setNotice('전체 값을 복사했다.'),
      () => setError('전체 값을 복사하지 못했다.'),
    )
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <Link href={`/projects/${props.project.id}`}>{props.project.name}</Link>
          <h1>{props.scenario.name}</h1>
          <p>
            {archived ? '보관' : '진행 중'} · 개정 {props.revision.number}
          </p>
          {props.scenario.forkedFrom ? (
            <Link
              href={`/projects/${props.project.id}/scenarios/${props.scenario.forkedFrom.scenarioId}?revision=${props.scenario.forkedFrom.revisionId}`}
            >
              복제 원본 개정 보기
            </Link>
          ) : null}
        </div>
        <div className={styles.actions}>
          <Link href={`/?rev=${props.revision.id}`}>대시보드에서 열기</Link>
          {props.canWrite ? (
            <>
              <button
                type="button"
                disabled={!writable || pending}
                onClick={() => setRenaming(true)}
              >
                이름 변경
              </button>
              <button type="button" disabled={pending} onClick={() => setForking(true)}>
                복제
              </button>
              <button
                type="button"
                disabled={pending || props.project.status === 'archived'}
                onClick={() => void action(archived ? props.onRestore : props.onArchive)}
              >
                {archived ? '보관 해제' : '보관'}
              </button>
            </>
          ) : null}
        </div>
      </header>
      {archived || props.project.status === 'archived' ? (
        <p>보관 상태에서는 조회할 수 있으며, 새 개정본을 저장할 수 없다.</p>
      ) : null}
      {error ? <p role="alert">{error}</p> : null}
      <p role="status" aria-live="polite">
        {notice}
      </p>
      <div className={styles.columns}>
        <section className={styles.panel}>
          <h2>개정 이력</h2>
          <PlatformTable label="개정 이력">
            <thead>
              <tr>
                {[
                  '개정',
                  '저장자',
                  '저장 시각',
                  '메모',
                  '출처',
                  '계산 실행 키',
                  '결과 상태',
                  '누적 금액',
                ].map((label) => (
                  <th scope="col" key={label}>
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {props.revisions.map((revision, index) => (
                <tr
                  key={revision.id}
                  className={revision.id === props.revision.id ? styles.selected : undefined}
                >
                  <th scope="row">
                    <button
                      type="button"
                      aria-label={`개정 ${revision.number} 선택`}
                      aria-pressed={revision.id === props.revision.id}
                      ref={(element) => {
                        rows.current[index] = element
                      }}
                      onClick={() => props.onSelectRevision(revision.id)}
                      onKeyDown={(event) => {
                        const next =
                          event.key === 'ArrowDown'
                            ? Math.min(index + 1, props.revisions.length - 1)
                            : event.key === 'ArrowUp'
                              ? Math.max(index - 1, 0)
                              : event.key === 'Home'
                                ? 0
                                : event.key === 'End'
                                  ? props.revisions.length - 1
                                  : null
                        if (next !== null) {
                          event.preventDefault()
                          rows.current[next]?.focus()
                        }
                      }}
                    >
                      개정 {revision.number}
                    </button>
                  </th>
                  <td>{userDisplayName(revision.createdBy)}</td>
                  <td>{formatLocalDateTime(revision.createdAt)}</td>
                  <td>{revision.note || '없음'}</td>
                  <td>{SOURCE_LABELS[revision.source]}</td>
                  <td className={styles.mono}>{revision.run?.calculationKey ?? '없음'}</td>
                  <td>
                    <RunStatus run={revision.run} />
                  </td>
                  <td>
                    {revision.run?.summary
                      ? storedCostText(revision.run.summary.cumulative)
                      : '결과 없음'}
                    {revision.run?.status === 'completed' ? (
                      <Link href={`/calculations/${revision.run.id}/report`}>이 실행 검토</Link>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </PlatformTable>
        </section>
        <section className={styles.panel}>
          <h2>개정 {props.revision.number} 상세</h2>
          <PlatformTabs
            panelId="scenario-detail-panel"
            label="개정 상세"
            items={TABS}
            selected={tab}
            onSelect={setTab}
          />
          <div
            role="tabpanel"
            id="scenario-detail-panel"
            aria-labelledby={`scenario-detail-panel-${tab}`}
          >
            {tab === 'changes' ? (
              props.revision.changes.length === 0 ? (
                <p>직전 개정본과 비교할 입력 변경이 없다.</p>
              ) : (
                <PlatformTable label="입력 변경">
                  <thead>
                    <tr>
                      <th scope="col">항목</th>
                      <th scope="col">이전 값</th>
                      <th scope="col">새 값</th>
                    </tr>
                  </thead>
                  <tbody>
                    {props.revision.changes.map((change) => (
                      <tr key={change.path}>
                        <th scope="row">{changedInputLabel(change.path)}</th>
                        <td>{valueText(change.before)}</td>
                        <td>{valueText(change.after)}</td>
                      </tr>
                    ))}
                  </tbody>
                </PlatformTable>
              )
            ) : null}
            {tab === 'assumptions' ? (
              <dl className={styles.metadata}>
                <div>
                  <dt>담당자</dt>
                  <dd>{props.revision.assumptions.owner || '없음'}</dd>
                </div>
                <div>
                  <dt>메모</dt>
                  <dd>{props.revision.assumptions.memo || '없음'}</dd>
                </div>
                <div>
                  <dt>미확정 항목</dt>
                  <dd>
                    {props.revision.assumptions.openItems.length ? (
                      <ul>
                        {props.revision.assumptions.openItems.map((item, index) => (
                          <li key={index}>{item}</li>
                        ))}
                      </ul>
                    ) : (
                      '없음'
                    )}
                  </dd>
                </div>
              </dl>
            ) : null}
            {tab === 'calculation' && props.revision.runs.length > 1 ? (
              <ul aria-label="개정의 저장 실행">
                {props.revision.runs.map((savedRun) => (
                  <li key={savedRun.id}>
                    {savedRun.status === 'completed' ? (
                      <Link href={`/calculations/${savedRun.id}/report`}>
                        {savedRun.calculationKey ?? savedRun.id} ·{' '}
                        {formatLocalDateTime(savedRun.createdAt)}
                      </Link>
                    ) : (
                      <RunStatus run={savedRun} />
                    )}
                  </li>
                ))}
              </ul>
            ) : null}
            {tab === 'calculation' ? (
              run === null ? (
                <p>계산 기록이 없다.</p>
              ) : (
                <>
                  <p>
                    <RunStatus run={run} />
                  </p>
                  <dl className={styles.metadata}>
                    {[
                      ['기준정보 릴리스', run.catalogReleaseId],
                      [
                        '내용 해시',
                        run.manifest.resolvedReferenceRevisionIds[0]?.split('@')[1]?.slice(0, 12) ??
                          '없음',
                      ],
                      ['계산 엔진 버전', run.engineVersion],
                      ['엔진 산출물', run.manifest.engineArtifactHash.slice(0, 7)],
                      ['환율 기록', run.manifest.exchangeRateRevisionId ?? '없음'],
                      ['가격 기준', run.manifest.valuationDate],
                      ['계산 시각', formatLocalDateTime(run.createdAt)],
                      ['소요 시간', `${run.durationMs}ms`],
                      [
                        '실패 사유',
                        run.failureCode === null
                          ? '없음'
                          : (FAILURE_TEXT[run.failureCode] ?? '계산을 완료하지 못했다.'),
                      ],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                      </div>
                    ))}
                    <div>
                      <dt>계산 입력 해시</dt>
                      <dd>
                        {run.manifest.inputHash?.slice(0, 12) ?? '없음'}
                        {run.manifest.inputHash ? (
                          <button type="button" onClick={() => copy(run.manifest.inputHash!)}>
                            계산 입력 해시 전체 복사
                          </button>
                        ) : null}
                      </dd>
                    </div>
                    <div>
                      <dt>결과 해시</dt>
                      <dd>
                        {run.resultHash?.slice(0, 12) ?? '없음'}
                        {run.resultHash ? (
                          <button type="button" onClick={() => copy(run.resultHash!)}>
                            결과 해시 전체 복사
                          </button>
                        ) : null}
                      </dd>
                    </div>
                  </dl>
                  <div className={styles.actions}>
                    {run.status === 'completed' ? (
                      <>
                        <Link href={`/calculations/${run.id}/report`}>저장한 보고서 보기</Link>
                        <Link href={`/api/calculations/${run.id}/export?format=json`}>
                          JSON 내려받기
                        </Link>
                        <Link href={`/api/calculations/${run.id}/export?format=csv`}>
                          CSV 내려받기
                        </Link>
                      </>
                    ) : null}
                    {props.canWrite ? (
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => void action(props.onRecalculate)}
                      >
                        다시 계산
                      </button>
                    ) : null}
                    {props.canApprove ? (
                      <button
                        type="button"
                        disabled={
                          run.status !== 'completed' ||
                          run.completeness !== 'complete' ||
                          props.onApprove === undefined
                        }
                        onClick={() => props.onApprove?.(run.id)}
                      >
                        승인 예산으로 승인
                      </button>
                    ) : (
                      <p>승인하려면, 예산 승인자 역할이 필요하다.</p>
                    )}
                  </div>
                  {props.canApprove && run.completeness !== 'complete' ? (
                    <p>미산정 비용이 있어 승인할 수 없다. 대시보드에서 미산정 사유를 확인한다.</p>
                  ) : null}
                </>
              )
            ) : null}
            {tab === 'links' ? (props.publicLinks ?? <p>공개 링크가 없다.</p>) : null}
          </div>
        </section>
      </div>
      {renaming ? (
        <SideDrawer title="시나리오 이름 변경" onClose={() => setRenaming(false)}>
          <form
            className={styles.form}
            onSubmit={(event) => {
              event.preventDefault()
              void action(async () => {
                await props.onRename(name)
                setRenaming(false)
              })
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
            {error ? <p role="alert">{error}</p> : null}
            <button type="submit" disabled={pending}>
              이름 저장
            </button>
          </form>
        </SideDrawer>
      ) : null}
      {forking ? (
        <ForkDialog
          defaultName={props.scenario.name}
          projects={props.targetProjects ?? [props.project]}
          onClose={() => setForking(false)}
          onFork={props.onFork}
        />
      ) : null}
    </div>
  )
}

const SOURCE_LABELS: Readonly<Record<RevisionSummaryDto['source'], string>> = {
  editor: '편집',
  share_link: '공유 링크',
  public_link_copy: '공개 링크 복사',
  fork: '복제',
  experiment: '실험',
  import: '가져오기',
}
export const FAILURE_TEXT: Readonly<Record<string, string>> = {
  PREPARE_ERROR: '계산 입력과 기준정보를 준비하지 못했다.',
  CALCULATION_ERROR: '계산 중 오류가 발생했다.',
}
function valueText(value: unknown): string {
  return value === null ? '없음' : typeof value === 'string' ? value : JSON.stringify(value)
}
