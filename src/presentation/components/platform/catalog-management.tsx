'use client'
import Link from 'next/link'
import { useEffect, useId, useState } from 'react'
import type { ChangeInput } from '@/application/platform/dtos/change-sets'
import type { ModelSourceHealthDto } from '@/application/platform/use-cases/catalog/model-source-health'
import {
  ModelRegistrationForm,
  PerformanceReviewPanel,
  SourceHealthPanel,
  type PerformanceManagement,
} from './model-data-review'
import type {
  ChangeSetSummaryDto,
  IngestionCandidateDto,
  IngestionRunDetailDto,
  IngestionSourceDto,
} from '@/application/platform/dtos/catalog-management'
import type { BenchmarkGroupPageDto } from '@/application/platform/dtos/benchmarks'
import type { IngestionRunDto } from '@/application/platform/dtos/ingestion-run'
import { platformScreenError } from '@/presentation/platform/platform-error'
import {
  changeSetStateLabel,
  dateTimeLabel,
  groupDigits,
  isThroughputChange,
  issueLabel,
  priceLabel,
  runErrorLabel,
  runResultLabel,
  sortChangeSets,
  SOURCE_KIND_LABELS,
  sourceLabel,
  validationLabel,
} from '@/presentation/view-models/catalog-management'
import { SideDrawer } from '../side-drawer'
import { PlatformTable } from './platform-table'
import { PlatformTabs } from './platform-tabs'
import projectStyles from './platform-projects.module.css'
import styles from './catalog-management.module.css'

export interface CatalogReleaseSummary {
  readonly releaseId: string
  readonly title: string
  /** 발행 시각이다. 조직 계약처럼 버전 정보를 읽지 않은 경우 null이다. */
  readonly publishedAt: string | null
}

export interface CatalogImportInput {
  readonly sourceId: string
  readonly format: 'csv' | 'json'
  readonly fileName: string
  readonly content: string
}

export interface CatalogManagementProps {
  /** 관리할 수 있는 범위다. id는 'public' 또는 조직 ID다. */
  readonly scopes: readonly { readonly id: string; readonly label: string }[]
  readonly scopeId: string
  readonly onScopeChange: (scopeId: string) => void
  readonly canPublish: boolean
  readonly current: CatalogReleaseSummary | null
  /** 발행한 버전 목록이다. 조직 계약처럼 조회 API가 없으면 null이다. */
  readonly releases: readonly CatalogReleaseSummary[] | null
  readonly changeSets: readonly ChangeSetSummaryDto[]
  readonly sources: readonly IngestionSourceDto[]
  /** 공개 현재 버전의 발행 성능 곡선이다(K1). 조직 계약 범위는 성능 곡선이 없으므로 null이다. */
  readonly benchmarks: BenchmarkGroupPageDto | null
  readonly evidenceHref: (evidenceId: string) => string
  readonly changeSetHref: (changeSetId: string) => string
  readonly onImport: (input: CatalogImportInput) => Promise<IngestionRunDetailDto>
  readonly onLoadRun: (runId: string) => Promise<IngestionRunDetailDto>
  /** 출처의 수집 실행(I2)이다. 결과를 받은 뒤 호출한 쪽이 출처 목록을 다시 읽는다. */
  readonly onStartRun: (sourceId: string) => Promise<IngestionRunDto>
  /** 일부 완료·대기·재시도 가능한 실패 실행의 재개(I5)다. 마지막으로 저장한 페이지 다음부터 수집한다. */
  readonly onResumeRun: (runId: string) => Promise<IngestionRunDto>
  readonly onCreateChangeSet: (input: {
    readonly candidateIds: readonly string[]
    readonly note: string
    readonly changes?: readonly ChangeInput[]
  }) => Promise<void>
  readonly onLoadSourceHealth?: (sourceId: string) => Promise<ModelSourceHealthDto>
  readonly performance?: PerformanceManagement
  readonly onWithdraw: (input: {
    readonly releaseId: string
    readonly replacementReleaseId: string
    readonly reason: string
  }) => Promise<void>
}

type Tab = 'change-sets' | 'candidates' | 'sources' | 'benchmarks' | 'versions'
const TABS: readonly { readonly id: Tab; readonly label: string }[] = [
  { id: 'change-sets', label: '변경 세트' },
  { id: 'candidates', label: '변경 후보' },
  { id: 'sources', label: '출처·수집' },
  { id: 'benchmarks', label: '성능' },
  { id: 'versions', label: '버전' },
]

const RUN_STATUS_LABELS: Readonly<Record<IngestionRunDetailDto['status'], string>> = {
  pending: '대기',
  running: '실행 중',
  completed: '완료',
  partial: '일부 완료',
  failed: '실패',
}

/** 공개 가격과 조직 계약 단가의 변경 세트·후보·출처·버전을 관리한다. */
export function CatalogManagement(props: CatalogManagementProps) {
  const panelId = useId()
  const [tab, setTab] = useState<Tab>('change-sets')
  const [run, setRun] = useState<IngestionRunDetailDto | null>(null)
  const inReview = props.changeSets.filter((item) => item.status === 'in_review').length
  const held = props.changeSets.filter(
    (item) => item.status === 'draft' && (item.blockingCount ?? 0) > 0,
  ).length
  const failed = props.sources.filter((source) => source.lastRun?.status === 'failed').length
  return (
    <div className={projectStyles.page}>
      <header className={projectStyles.header}>
        <div>
          <h1>가격 관리</h1>
          <p>가격 파일을 입력하고, 변경 세트를 검증·검토·승인한 뒤 새 가격 버전으로 발행한다.</p>
        </div>
        {props.scopes.length > 1 ? (
          <label className={styles.scope}>
            관리 대상
            <select
              value={props.scopeId}
              onChange={(event) => {
                setRun(null)
                props.onScopeChange(event.target.value)
              }}
            >
              {props.scopes.map((scope) => (
                <option key={scope.id} value={scope.id}>
                  {scope.label}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </header>
      <dl className={styles.summary} aria-label="가격 관리 현황">
        <div>
          <dt>현재 버전</dt>
          <dd>{props.current === null ? '발행한 버전 없음' : props.current.title}</dd>
          <dd className={styles.subtle}>{props.current?.releaseId ?? ''}</dd>
        </div>
        <div>
          <dt>마지막 발행 시각</dt>
          <dd>{dateTimeLabel(props.current?.publishedAt ?? null)}</dd>
        </div>
        <div>
          <dt>검토 대기</dt>
          <dd>{inReview}개</dd>
        </div>
        <div>
          <dt>보류</dt>
          <dd>{held}개</dd>
        </div>
        <div>
          <dt>수집 실패</dt>
          <dd>{failed}개</dd>
        </div>
      </dl>
      <PlatformTabs
        label="가격 관리"
        items={props.benchmarks === null ? TABS.filter((item) => item.id !== 'benchmarks') : TABS}
        selected={tab}
        onSelect={setTab}
        panelId={panelId}
      />
      <div
        id={panelId}
        role="tabpanel"
        aria-labelledby={`${panelId}-${tab}`}
        className={styles.panel}
      >
        {tab === 'change-sets' ? (
          <ChangeSetList changeSets={props.changeSets} href={props.changeSetHref} />
        ) : null}
        {tab === 'candidates' ? (
          <>
            <CandidatePanel
              sources={props.sources}
              run={run}
              onRun={setRun}
              onImport={props.onImport}
              onCreateChangeSet={props.onCreateChangeSet}
              canCreate={props.current !== null}
            />
            {run !== null &&
            props.onLoadSourceHealth !== undefined &&
            props.performance !== undefined &&
            props.sources.some(
              (source) => source.id === run.sourceId && source.kind === 'model_performance',
            ) ? (
              <ModelRunReview
                key={run.id}
                run={run}
                load={props.onLoadSourceHealth}
                service={props.performance}
                canPublish={props.canPublish}
              />
            ) : null}
          </>
        ) : null}
        {tab === 'sources' ? (
          <SourceList
            sources={props.sources}
            onStartRun={props.onStartRun}
            onResumeRun={props.onResumeRun}
            onLoadHealth={props.onLoadSourceHealth}
            onOpenRun={async (runId) => {
              setRun(await props.onLoadRun(runId))
              setTab('candidates')
            }}
          />
        ) : null}
        {tab === 'benchmarks' && props.benchmarks !== null ? (
          <BenchmarkList page={props.benchmarks} evidenceHref={props.evidenceHref} />
        ) : null}
        {tab === 'versions' ? (
          <VersionList
            releases={props.releases}
            currentReleaseId={props.current?.releaseId ?? null}
            canPublish={props.canPublish}
            onWithdraw={props.onWithdraw}
          />
        ) : null}
      </div>
    </div>
  )
}

function ModelRunReview({
  run,
  load,
  service,
  canPublish,
}: {
  readonly run: IngestionRunDetailDto
  readonly load: NonNullable<CatalogManagementProps['onLoadSourceHealth']>
  readonly service: PerformanceManagement
  readonly canPublish: boolean
}) {
  const [health, setHealth] = useState<ModelSourceHealthDto | null>(null),
    [error, setError] = useState<string | null>(null),
    [version, setVersion] = useState(0)
  useEffect(() => {
    let active = true
    void load(run.sourceId).then(
      (value) => {
        if (active) {
          setError(null)
          setHealth(value)
        }
      },
      (cause) => {
        if (active) setError(platformScreenError(cause).message)
      },
    )
    return () => {
      active = false
    }
  }, [load, run.sourceId, version])
  if (error !== null)
    return (
      <div role="alert">
        <p>{error}</p>
        <button
          type="button"
          onClick={() => {
            setError(null)
            setVersion((value) => value + 1)
          }}
        >
          모델 자료 조회 재시도
        </button>
      </div>
    )
  if (health === null) return <p role="status">모델 자료 확인 상태를 조회한다.</p>
  return (
    <>
      <SourceHealthPanel health={health} />
      <PerformanceReviewPanel run={run} health={health} service={service} canPublish={canPublish} />
    </>
  )
}

function ChangeSetList({
  changeSets,
  href,
}: {
  readonly changeSets: readonly ChangeSetSummaryDto[]
  readonly href: (id: string) => string
}) {
  if (changeSets.length === 0)
    return (
      <p>
        변경 세트가 없다. 변경 후보 탭에서 가격 파일을 입력하고, 후보를 선택해 변경 세트를 만든다.
      </p>
    )
  return (
    <PlatformTable label="변경 세트">
      <thead>
        <tr>
          <th>상태</th>
          <th>메모</th>
          <th>기반 버전</th>
          <th>개정</th>
          <th>변경 수</th>
          <th>검증</th>
          <th>갱신 시각</th>
        </tr>
      </thead>
      <tbody>
        {sortChangeSets(changeSets).map((item) => (
          <tr key={item.id}>
            <td>
              <Link href={href(item.id)}>{changeSetStateLabel(item)}</Link>
            </td>
            <td>{item.note ?? '-'}</td>
            <td>
              <code>{item.baseReleaseId}</code>
            </td>
            <td>{item.revisionNumber}번째</td>
            <td>{item.changeCount}개</td>
            <td>{validationLabel(item.blockingCount, item.warningCount)}</td>
            <td>{dateTimeLabel(item.updatedAt)}</td>
          </tr>
        ))}
      </tbody>
    </PlatformTable>
  )
}

function CandidatePanel({
  sources,
  run,
  onRun,
  onImport,
  onCreateChangeSet,
  canCreate,
}: {
  readonly sources: readonly IngestionSourceDto[]
  readonly run: IngestionRunDetailDto | null
  readonly onRun: (run: IngestionRunDetailDto) => void
  readonly onImport: CatalogManagementProps['onImport']
  readonly onCreateChangeSet: CatalogManagementProps['onCreateChangeSet']
  readonly canCreate: boolean
}) {
  const sourceId = useId()
  const fileId = useId()
  const noteId = useId()
  const uploadSources = sources.filter(
    (source) => source.enabled && source.connectorType === 'manual_upload',
  )
  const [selectedSource, setSelectedSource] = useState(uploadSources[0]?.id ?? '')
  const [file, setFile] = useState<File | null>(null)
  // 실행이 바뀌면 선택 가능한 후보 전체를 기본 선택으로 사용한다.
  const [selection, setSelection] = useState<{
    readonly runId: string
    readonly ids: ReadonlySet<string>
  } | null>(null)
  const selected =
    run === null
      ? new Set<string>()
      : selection?.runId === run.id
        ? selection.ids
        : new Set(run.candidates.filter(isSelectable).map((candidate) => candidate.id))
  const setSelected = (ids: ReadonlySet<string>) => {
    if (run !== null) setSelection({ runId: run.id, ids })
  }
  const [note, setNote] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [definition, setDefinition] = useState<IngestionCandidateDto | null>(null)

  async function importFile() {
    if (file === null || selectedSource === '' || pending) return
    setPending(true)
    setError(null)
    try {
      const format = file.name.toLowerCase().endsWith('.json') ? 'json' : 'csv'
      const result = await onImport({
        sourceId: selectedSource,
        format,
        fileName: file.name,
        content: await file.text(),
      })
      onRun(result)
    } catch (cause) {
      setError(platformScreenError(cause).message)
    } finally {
      setPending(false)
    }
  }
  async function create() {
    if (selected.size === 0 || pending) return
    setPending(true)
    setError(null)
    try {
      await onCreateChangeSet({ candidateIds: [...selected], note: note.trim() })
    } catch (cause) {
      setError(platformScreenError(cause).message)
    } finally {
      setPending(false)
    }
  }

  return (
    <div className={styles.stack}>
      <section className={projectStyles.panel} aria-labelledby="catalog-import">
        <h2 id="catalog-import">가격 파일 입력</h2>
        {uploadSources.length === 0 ? (
          <p>
            파일 입력용 출처가 등록되어 있지 않다. 운영 담당자가 파일 입력 출처를 등록한 뒤 사용할
            수 있다.
          </p>
        ) : (
          <form
            className={projectStyles.form}
            onSubmit={(event) => {
              event.preventDefault()
              void importFile()
            }}
          >
            <label htmlFor={sourceId}>출처</label>
            <select
              id={sourceId}
              value={selectedSource}
              disabled={pending}
              onChange={(event) => setSelectedSource(event.target.value)}
            >
              {uploadSources.map((source) => (
                <option key={source.id} value={source.id}>
                  {source.parserVersion}
                </option>
              ))}
            </select>
            <label htmlFor={fileId}>가격 파일(CSV 또는 JSON, 2MiB·5,000행 이하)</label>
            <input
              id={fileId}
              type="file"
              accept=".csv,.json,text/csv,application/json"
              disabled={pending}
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
            <button type="submit" disabled={file === null || pending}>
              {pending ? '처리 중' : '파일 입력'}
            </button>
          </form>
        )}
      </section>
      {error !== null ? <p role="alert">{error}</p> : null}
      {run === null ? (
        <p>입력한 파일 또는 수집 실행을 선택하면 가격 후보를 표시한다.</p>
      ) : (
        <section className={styles.tableSection} aria-labelledby="catalog-candidates">
          <h2 id="catalog-candidates">
            {run.candidates.some((row) => row.kind === 'model' || row.kind === 'model_performance')
              ? '모델·가격·성능 후보'
              : '가격 후보'}{' '}
            {run.candidates.length}개 ({RUN_STATUS_LABELS[run.status]}, {run.pageCount}
            페이지, 보류 {run.candidates.filter(isHeld).length}개)
          </h2>
          {run.lastErrorCode !== null ? <p>중단 사유: {runErrorLabel(run.lastErrorCode)}</p> : null}
          <p>
            차단 문제가 있는 후보는 보류로 표시하며 선택할 수 없다. 경고가 있는 후보는 변경 세트의
            검토 과정에서 확인한다.
          </p>
          <PlatformTable label="가격 후보">
            <thead>
              <tr>
                <th>선택</th>
                <th>행</th>
                <th>가격 항목</th>
                <th>새 가격</th>
                <th>적용일</th>
                <th>문제</th>
              </tr>
            </thead>
            <tbody>
              {run.candidates.map((candidate) => {
                const selectable = isSelectable(candidate)
                return (
                  <tr key={candidate.id}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`${candidate.logicalKey} 선택`}
                        checked={selected.has(candidate.id)}
                        disabled={!selectable || pending}
                        onChange={(event) => {
                          const next = new Set(selected)
                          if (event.target.checked) next.add(candidate.id)
                          else next.delete(candidate.id)
                          setSelected(next)
                        }}
                      />
                    </td>
                    <td>{candidate.rowLocation}</td>
                    <td>
                      <code>{candidate.logicalKey}</code>
                    </td>
                    <td>
                      {candidatePrice(candidate)}
                      {candidate.kind === 'model' ? (
                        <button type="button" onClick={() => setDefinition(candidate)}>
                          모델 등록 검토
                        </button>
                      ) : null}
                    </td>
                    <td>
                      {text(
                        isThroughputChange({ action: '', logicalKey: candidate.logicalKey })
                          ? candidate.payload.date
                          : candidate.payload.effectiveFrom,
                      ) ?? '미확인'}
                    </td>
                    <td>{candidateIssues(candidate)}</td>
                  </tr>
                )
              })}
            </tbody>
          </PlatformTable>
          {definition !== null && run.candidates.some((row) => row.id === definition.id) ? (
            <ModelRegistrationForm
              key={definition.id}
              candidate={definition}
              enabled={canCreate}
              onCreate={(change) =>
                onCreateChangeSet({ candidateIds: [], note: note.trim(), changes: [change] })
              }
            />
          ) : null}
          <div className={projectStyles.form}>
            <label htmlFor={noteId}>변경 세트 메모(선택)</label>
            <input
              id={noteId}
              value={note}
              maxLength={500}
              disabled={pending}
              onChange={(event) => setNote(event.target.value)}
            />
            <button
              type="button"
              disabled={selected.size === 0 || pending || !canCreate}
              onClick={() => void create()}
            >
              선택한 후보 {selected.size}개로 변경 세트 만들기
            </button>
            {!canCreate ? <small>발행한 가격 버전이 있어야 변경 세트를 만들 수 있다.</small> : null}
          </div>
        </section>
      )}
    </div>
  )
}

function isHeld(candidate: IngestionCandidateDto): boolean {
  return candidate.issues.some((issue) => issue.severity === 'blocking')
}

function isSelectable(candidate: IngestionCandidateDto): boolean {
  return (
    candidate.state === 'pending' &&
    !isHeld(candidate) &&
    (candidate.kind === undefined || candidate.kind === 'price' || candidate.kind === 'throughput')
  )
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null
}

/** 가격 후보는 가격, 성능 곡선 후보는 측정점 수와 측정한 최대 응답 속도를 표시한다. */
function candidatePrice(candidate: IngestionCandidateDto): string {
  const payload = candidate.payload
  if (candidate.kind === 'model')
    return `${text(payload.name) ?? text(payload.providerModelId) ?? '이름 미확인'} · ${text(payload.modelId) === null ? '등록·대응 검토 대기' : '대응 확인'}`
  if (candidate.kind === 'model_performance')
    return `모델 성능 · 지표 ${Array.isArray(payload.scores) ? payload.scores.length : 0}개`
  if (isThroughputChange({ action: '', logicalKey: candidate.logicalKey })) {
    const points = Array.isArray(payload.points) ? (payload.points as readonly unknown[]) : []
    const last = points.at(-1) as { readonly interactivity?: unknown } | undefined
    return `측정점 ${points.length}개, 최대 응답 속도 ${text(last?.interactivity) ?? '-'}`
  }
  const rate = text(payload.rate)
  const currency = text(payload.currency)
  const unitQuantity = text(payload.unitQuantity)
  const dimension = text(payload.dimension)
  if (rate === null || currency === null || unitQuantity === null || dimension === null) return '-'
  return priceLabel({ rate, currency, unitQuantity, dimension })
}

function candidateIssues(candidate: IngestionCandidateDto): string {
  if (candidate.state === 'included') return '발행에 포함됨'
  if (candidate.state === 'rejected') return '제외됨'
  if (candidate.issues.length === 0) return '문제 없음'
  const blocking = candidate.issues.filter((issue) => issue.severity === 'blocking')
  const warnings = candidate.issues.filter((issue) => issue.severity === 'warning')
  return [
    ...(blocking.length > 0
      ? [`보류: ${blocking.map((issue) => issueLabel(issue.code)).join(', ')}`]
      : []),
    ...(warnings.length > 0
      ? [`확인 필요: ${warnings.map((issue) => issueLabel(issue.code)).join(', ')}`]
      : []),
  ].join(' / ')
}

function SourceList({
  sources,
  onOpenRun,
  onStartRun,
  onResumeRun,
  onLoadHealth,
}: {
  readonly sources: readonly IngestionSourceDto[]
  readonly onOpenRun: (runId: string) => Promise<void>
  readonly onStartRun: CatalogManagementProps['onStartRun']
  readonly onResumeRun: CatalogManagementProps['onResumeRun']
  readonly onLoadHealth: CatalogManagementProps['onLoadSourceHealth']
}) {
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [health, setHealth] = useState<ModelSourceHealthDto | null>(null)
  if (sources.length === 0)
    return <p>등록한 출처가 없다. 운영 담당자가 출처를 등록하면 수집 상태를 표시한다.</p>
  const act = (
    source: IngestionSourceDto,
    action: '수집' | '재개',
    request: () => Promise<IngestionRunDto>,
  ) => {
    setError(null)
    setNotice(null)
    setBusy(true)
    void request()
      .then((result) =>
        setNotice(
          [
            `${sourceLabel(source.connectorType)} ${'duplicate' in result && result.duplicate === true ? '기존 실행 재사용' : action + ' 결과'}: ${RUN_STATUS_LABELS[result.status]}`,
            `${result.pageCount}페이지`,
            `${result.recordCount}행`,
            ...(result.lastErrorCode === null ? [] : [runErrorLabel(result.lastErrorCode)]),
          ].join(', '),
        ),
      )
      .catch((cause: unknown) => setError(platformScreenError(cause).message))
      .finally(() => setBusy(false))
  }
  return (
    <>
      <p>
        수집은 모델·가격·성능 후보를 만든다. 모델과 성능은 검토 후 발행한다. 일부 완료한 실행은
        마지막으로 저장한 페이지 다음부터 재개한다.
      </p>
      {error !== null ? <p role="alert">{error}</p> : null}
      {notice !== null ? <p role="status">{notice}</p> : null}
      {health !== null ? <SourceHealthPanel health={health} /> : null}
      <PlatformTable label="출처와 수집 실행">
        <thead>
          <tr>
            <th>출처</th>
            <th>자료 종류</th>
            <th>상태</th>
            <th>마지막 실행</th>
            <th>결과</th>
            <th>실제 완료 시각</th>
            <th>수집 행</th>
            <th>작업</th>
          </tr>
        </thead>
        <tbody>
          {sources.map((source) => {
            const run = source.lastRun
            return (
              <tr key={source.id}>
                <td>{sourceLabel(source.connectorType)}</td>
                <td>{SOURCE_KIND_LABELS[source.kind] ?? source.kind}</td>
                <td>{source.enabled ? '사용' : '중지'}</td>
                <td>{run === null ? '실행 없음' : RUN_STATUS_LABELS[run.status]}</td>
                <td>{run === null ? '-' : runResultLabel(run)}</td>
                <td>{dateTimeLabel(run?.finishedAt ?? null)}</td>
                <td>{run === null ? '-' : `${run.recordCount}행`}</td>
                <td>
                  <div className={styles.rowActions}>
                    {onLoadHealth !== undefined &&
                    (source.kind === 'model' ||
                      source.kind === 'model_performance' ||
                      (source.kind === 'price' && source.collectable)) ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setBusy(true)
                          setError(null)
                          void onLoadHealth(source.id)
                            .then(setHealth)
                            .catch((cause) => setError(platformScreenError(cause).message))
                            .finally(() => setBusy(false))
                        }}
                      >
                        자료 확인 상태
                      </button>
                    ) : null}
                    {run === null ? null : (
                      <button
                        type="button"
                        onClick={() => {
                          setError(null)
                          void onOpenRun(run.id).catch((cause: unknown) =>
                            setError(platformScreenError(cause).message),
                          )
                        }}
                      >
                        후보 보기
                      </button>
                    )}
                    {run !== null && run.resumable ? (
                      <button
                        type="button"
                        disabled={busy}
                        aria-busy={busy}
                        onClick={() => act(source, '재개', () => onResumeRun(run.id))}
                      >
                        재개
                      </button>
                    ) : null}
                    {source.collectable ? (
                      <button
                        type="button"
                        disabled={busy}
                        aria-busy={busy}
                        onClick={() => act(source, '수집', () => onStartRun(source.id))}
                      >
                        수집 실행
                      </button>
                    ) : null}
                    {run === null && !source.collectable ? '-' : null}
                  </div>
                </td>
              </tr>
            )
          })}
        </tbody>
      </PlatformTable>
    </>
  )
}

/** 발행한 공개 성능 곡선이다(2C 5-6). 원본 초당 측정값의 조건과 측정 범위, 실행 기록과 원문 근거를 표시한다. */
function BenchmarkList({
  page,
  evidenceHref,
}: {
  readonly page: BenchmarkGroupPageDto
  readonly evidenceHref: (evidenceId: string) => string
}) {
  // 곡선은 수백 개이므로, 모델 1개(기본값은 첫 모델)와 GPU로 걸러 표시한다.
  const models = [...new Set(page.items.map(({ model }) => model))].sort()
  const [chosenModel, setModel] = useState<string | null>(null)
  const [hardware, setHardware] = useState('')
  const model = chosenModel !== null && models.includes(chosenModel) ? chosenModel : models[0]
  const ofModel = page.items.filter((curve) => curve.model === model)
  const hardwareIds = [...new Set(ofModel.map(({ hardwareId }) => hardwareId))].sort()
  const shown = ofModel.filter((curve) => hardware === '' || curve.hardwareId === hardware)
  return (
    <section className={styles.tableSection} aria-labelledby="catalog-benchmarks">
      <h2 id="catalog-benchmarks">발행한 성능 곡선({page.releaseId})</h2>
      <p>
        처리량은 GPU 1개의 초당 토큰(입력·출력 합계)이고, 응답 속도는 평균 사용자당 초당 토큰이다.
        측정 범위 밖의 응답 속도는 추정하지 않는다.
      </p>
      {page.items.length === 0 ? (
        <p>
          발행한 성능 곡선이 없다. 성능 출처를 수집한 뒤 곡선 후보를 변경 세트로 발행하면 표시한다.
        </p>
      ) : (
        <>
          <div className={styles.filters}>
            <label>
              모델
              <select
                value={model}
                onChange={(event) => {
                  setModel(event.target.value)
                  setHardware('')
                }}
              >
                {models.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
            <label>
              GPU
              <select value={hardware} onChange={(event) => setHardware(event.target.value)}>
                <option value="">전체</option>
                {hardwareIds.map((item) => (
                  <option key={item} value={item}>
                    {item.toUpperCase()}
                  </option>
                ))}
              </select>
            </label>
            <p role="status">{`곡선 ${page.items.length}개 중 ${shown.length}개를 표시한다.`}</p>
          </div>
          <PlatformTable label="발행한 성능 곡선">
            <thead>
              <tr>
                <th>모델</th>
                <th>GPU</th>
                <th>구성</th>
                <th>입력 / 출력 길이</th>
                <th>측정일</th>
                <th>측정점</th>
                <th>최대 응답 속도(토큰/초)</th>
                <th>근거</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((curve) => (
                <tr key={curve.revisionId}>
                  <td>{curve.model}</td>
                  <td>{curve.hardwareId.toUpperCase()}</td>
                  <td>
                    {[
                      curve.framework,
                      curve.precision,
                      curve.specDecoding,
                      ...(curve.disaggregated ? ['분리 구성'] : []),
                    ].join(', ')}
                  </td>
                  <td>
                    {curve.isl === null || curve.osl === null
                      ? '-'
                      : `${groupDigits(String(curve.isl))} / ${groupDigits(String(curve.osl))}`}
                  </td>
                  <td>{curve.measuredAt}</td>
                  <td>{`측정점 ${curve.points.length}개(원문 ${curve.sourceRowCount}행)`}</td>
                  <td>
                    {curve.points.length === 0
                      ? '-'
                      : Number(curve.points.at(-1)!.interactivity).toLocaleString('ko-KR', {
                          maximumFractionDigits: 1,
                        })}
                  </td>
                  <td>
                    <div className={styles.rowActions}>
                      {curve.runUrl === null ? null : (
                        <a href={curve.runUrl} target="_blank" rel="noreferrer">
                          실행 기록
                        </a>
                      )}
                      {curve.evidenceIds.map((id, index) => (
                        <a key={id} href={evidenceHref(id)} download>
                          원문 {index + 1}
                        </a>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </PlatformTable>
        </>
      )}
    </section>
  )
}

function VersionList({
  releases,
  currentReleaseId,
  canPublish,
  onWithdraw,
}: {
  readonly releases: readonly CatalogReleaseSummary[] | null
  readonly currentReleaseId: string | null
  readonly canPublish: boolean
  readonly onWithdraw: CatalogManagementProps['onWithdraw']
}) {
  const [target, setTarget] = useState<CatalogReleaseSummary | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  if (releases === null)
    return <p>조직 계약 단가의 버전 목록은 변경 세트의 발행 결과에서 확인한다.</p>
  if (releases.length === 0) return <p>발행한 가격 버전이 없다.</p>
  return (
    <>
      {notice !== null ? <p role="status">{notice}</p> : null}
      <PlatformTable label="발행한 가격 버전">
        <thead>
          <tr>
            <th>버전</th>
            <th>발행 시각</th>
            <th>상태</th>
            <th>철회</th>
          </tr>
        </thead>
        <tbody>
          {releases.map((release) => (
            <tr key={release.releaseId}>
              <td>
                {release.title}
                <br />
                <code>{release.releaseId}</code>
              </td>
              <td>{dateTimeLabel(release.publishedAt)}</td>
              <td>{release.releaseId === currentReleaseId ? '현재 버전' : '발행'}</td>
              <td>
                {canPublish && releases.length > 1 ? (
                  <button type="button" onClick={() => setTarget(release)}>
                    철회
                  </button>
                ) : (
                  '-'
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </PlatformTable>
      {target !== null ? (
        <WithdrawDrawer
          target={target}
          candidates={releases.filter((release) => release.releaseId !== target.releaseId)}
          onClose={() => setTarget(null)}
          onWithdraw={async (replacementReleaseId, reason) => {
            await onWithdraw({ releaseId: target.releaseId, replacementReleaseId, reason })
            setNotice(`${target.title} 버전을 철회했다.`)
            setTarget(null)
          }}
        />
      ) : null}
    </>
  )
}

function WithdrawDrawer({
  target,
  candidates,
  onClose,
  onWithdraw,
}: {
  readonly target: CatalogReleaseSummary
  readonly candidates: readonly CatalogReleaseSummary[]
  readonly onClose: () => void
  readonly onWithdraw: (replacementReleaseId: string, reason: string) => Promise<void>
}) {
  const replacementId = useId()
  const reasonId = useId()
  const [replacement, setReplacement] = useState(candidates[0]?.releaseId ?? '')
  const [reason, setReason] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return (
    <SideDrawer
      title="가격 버전 철회"
      onClose={() => {
        if (!pending) onClose()
      }}
    >
      <form
        className={projectStyles.form}
        onSubmit={(event) => {
          event.preventDefault()
          if (pending || reason.trim() === '' || replacement === '') return
          setPending(true)
          setError(null)
          void onWithdraw(replacement, reason.trim())
            .catch((cause: unknown) => setError(platformScreenError(cause).message))
            .finally(() => setPending(false))
        }}
      >
        <p>
          {target.title} 버전을 철회한다. 철회한 버전의 가격과 이력은 남고, 현재 버전이면 대체
          버전으로 전환한다.
        </p>
        <label htmlFor={replacementId}>대체 버전</label>
        <select
          id={replacementId}
          value={replacement}
          disabled={pending}
          onChange={(event) => setReplacement(event.target.value)}
        >
          {candidates.map((release) => (
            <option key={release.releaseId} value={release.releaseId}>
              {release.title} ({release.releaseId})
            </option>
          ))}
        </select>
        <label htmlFor={reasonId}>철회 사유</label>
        <textarea
          id={reasonId}
          required
          maxLength={500}
          rows={4}
          value={reason}
          disabled={pending}
          onChange={(event) => setReason(event.target.value)}
        />
        {error !== null ? <p role="alert">{error}</p> : null}
        <button type="submit" disabled={pending || reason.trim() === '' || replacement === ''}>
          {pending ? '처리 중' : '철회하기'}
        </button>
      </form>
    </SideDrawer>
  )
}
