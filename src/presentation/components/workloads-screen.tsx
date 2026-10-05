'use client'
import Link from 'next/link'
import { useEffect, useId, useRef, useState } from 'react'
import type { FieldIssue, Result } from '@/application/errors'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { DecisionDraft } from '@/application/scenario/decision-draft'
import type { DecisionWorkloadsDto } from '@/application/use-cases/read-decision-workloads'
import { ConditionTable } from './condition-table'
import { ConfirmDialog } from './platform/confirm-dialog'
import { encodeModelsState } from '@/presentation/view-models/models-screen-state'
import { COPY } from '@/presentation/copy'
import styles from './workloads-screen.module.css'

export interface WorkloadServices {
  read(draft: DecisionDraft): Promise<Result<DecisionWorkloadsDto>>
  setBaseline?(draft: DecisionDraft): Promise<Result<ScenarioInput>>
}
export function WorkloadsScreen({
  draft,
  services,
  onChange,
  onReady,
}: {
  readonly draft: DecisionDraft
  readonly services: WorkloadServices
  readonly onChange: (draft: DecisionDraft) => void
  readonly onReady?: (input: ScenarioInput) => void
}) {
  const [data, setData] = useState<DecisionWorkloadsDto | null>(null),
    [checkedDraft, setCheckedDraft] = useState<DecisionDraft | null>(null),
    [error, setError] = useState<string | null>(null),
    [view, setView] = useState<'workload' | 'table'>('workload'),
    [choice, setChoice] = useState(''),
    [showErrors, setShowErrors] = useState(false),
    [mode, setMode] = useState<string | null>(null),
    [pending, setPending] = useState(false),
    [version, setVersion] = useState(0)
  const [baselineConfirm, setBaselineConfirm] = useState(false)
  const [baselineIssues, setBaselineIssues] = useState<readonly FieldIssue[]>([])
  const root = useRef<HTMLDivElement>(null)
  const choiceErrorId = useId()
  const operation = useRef(0)
  useEffect(
    () => () => {
      operation.current += 1
    },
    [],
  )
  useEffect(() => {
    let active = true
    void services.read(draft).then(
      (result) => {
        if (!active) return
        if (result.ok) {
          setData(result.value)
          setCheckedDraft(draft)
          setError(null)
        } else setError(result.error.message)
      },
      () => {
        if (active) setError('업무 기준자료를 불러오지 못했다.')
      },
    )
    return () => {
      active = false
    }
  }, [draft, services, version])
  const current =
    data?.releaseId === draft.releaseId && data.workloadSetId === draft.workloadSetId ? data : null
  const selected =
    current?.workloads.find((row) => row.workloadId === choice) ?? current?.workloads[0]
  const choiceIssue = baselineIssues.find(
    (issue) => issue.path === `selection.${selected?.workloadId}`,
  )
  const candidateReady =
    checkedDraft === draft && selected !== undefined && selected.demand.length > 0
  const changeMode = async (id: string) => {
    const requestId = ++operation.current
    setPending(true)
    setError(null)
    try {
      const result = await services.read({ ...draft, workloadSetId: id })
      if (requestId !== operation.current) return
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      onChange(result.value.emptyDraft)
      setChoice('')
      setShowErrors(false)
      setMode(null)
    } catch {
      if (requestId === operation.current) setError('견적 방식의 기준자료를 불러오지 못했다.')
    } finally {
      if (requestId === operation.current) setPending(false)
    }
  }
  const check = () => {
    setShowErrors(true)
    requestAnimationFrame(() =>
      root.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
    )
  }
  const setBaseline = async () => {
    if (services.setBaseline === undefined || onReady === undefined) return
    const requestId = ++operation.current
    setPending(true)
    setError(null)
    try {
      const result = await services.setBaseline(draft)
      if (requestId !== operation.current) return
      if (result.ok) onReady(result.value)
      else {
        setError(result.error.message)
        setBaselineIssues(result.error.issues)
        setShowErrors(true)
        requestAnimationFrame(() =>
          root.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
        )
      }
    } catch {
      if (requestId === operation.current)
        setError('기준 조합을 설정하지 못했다. 현재 초안을 유지한다.')
    } finally {
      if (requestId === operation.current) {
        setPending(false)
        setBaselineConfirm(false)
      }
    }
  }
  const compare =
    selected === undefined
      ? ''
      : `/models?${new URLSearchParams({ mp: encodeModelsState({ settings: { workloadId: selected.workloadId }, view: 'table', sort: 'score' }) })}`
  return (
    <div className={styles.page} ref={root}>
      <header className={styles.header}>
        <h1 className={styles.title}>{COPY.workloads.title}</h1>
        <p className={styles.lead}>{COPY.workloads.intro}</p>
        <p className={styles.note}>
          신규 부분 입력은 이 탭의 화면 이동 중 유지된다. 새로고침하거나 탭을 닫으면 잃을 수 있으며
          재진입은 빈 입력으로 시작한다.
        </p>
      </header>
      {error !== null ? (
        <div role="alert" className={styles.alert}>
          <p>{error}</p>
          <button onClick={() => setVersion((value) => value + 1)}>자료 조회 재시도</button>
        </div>
      ) : null}
      {current === null ? (
        <p role="status">업무 기준자료를 불러오는 중이다.</p>
      ) : (
        <section className={styles.panel} data-testid="workload-table" aria-label="업무 입력">
          <p className={styles.note}>
            기준자료: {current.title} · {current.releaseId}. 기간의 이름과 개월 수를 그대로
            사용한다.
          </p>
          <label className={styles.field}>
            견적 방식
            <select
              value={draft.workloadSetId ?? ''}
              disabled={pending}
              onChange={(event) => {
                const id = event.target.value
                if (id === '') return
                if (draft.workloadSetId !== null && id !== draft.workloadSetId) setMode(id)
                else void changeMode(id)
              }}
            >
              <option value="">방식 선택</option>
              {current.workloadSets.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name}
                </option>
              ))}
            </select>
          </label>
          {draft.workloadSetId === null ? (
            <p>전사 도입 계획 또는 업무 단위의 견적 방식을 명시적으로 선택한다.</p>
          ) : (
            <>
              <div className={styles.segmented}>
                <button
                  type="button"
                  aria-pressed={view === 'workload'}
                  onClick={() => setView('workload')}
                >
                  업무 보기
                </button>
                <button
                  type="button"
                  aria-pressed={view === 'table'}
                  onClick={() => setView('table')}
                >
                  표 보기
                </button>
              </div>
              {view === 'workload' ? (
                <label className={styles.field}>
                  대상 업무
                  <select
                    value={selected?.workloadId ?? ''}
                    onChange={(event) => setChoice(event.target.value)}
                  >
                    {current.workloads.map((row) => (
                      <option key={row.workloadId} value={row.workloadId}>
                        {row.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <ConditionTable
                key={draft.workloadSetId}
                draft
                layout={view}
                scenario={draft}
                overview={{
                  periods: current.periods,
                  workloads:
                    view === 'workload' && selected !== undefined ? [selected] : current.workloads,
                }}
                issues={showErrors ? [...current.issues, ...baselineIssues] : []}
                onChange={onChange}
              />
              {selected === undefined ? null : (
                <label className={styles.field}>
                  {selected.name} 기준자료 대안 선택
                  <select
                    value={draft.selection[selected.workloadId] ?? ''}
                    disabled={pending}
                    aria-invalid={choiceIssue !== undefined}
                    aria-describedby={choiceIssue === undefined ? undefined : choiceErrorId}
                    onChange={(event) => {
                      setBaselineIssues([])
                      const selection = { ...draft.selection }
                      if (event.target.value === '') delete selection[selected.workloadId]
                      else selection[selected.workloadId] = event.target.value
                      onChange({ ...draft, selection })
                    }}
                  >
                    <option value="">대안 미선택</option>
                    {current.options.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {choiceIssue === undefined ? null : (
                <p id={choiceErrorId} role="alert">
                  {choiceIssue.message}
                </p>
              )}
              <p className={styles.note}>
                기준 조합: {draft.baselineSelection === null ? '미설정' : '설정됨'}. 최초 기준 설정
                전에는 기준 대비 차액·절감률을 표시하지 않는다. 고정된 과거 실행과 승인 예산은
                별도로 검토한다.
              </p>
              {!current.canSetBaseline ? (
                <p className={styles.note}>
                  모든 업무의 수요·단가 조건·기준자료 대안을 선택하면 최초 기준 설정을 요청할 수
                  있다.
                </p>
              ) : null}
              {services.setBaseline === undefined || onReady === undefined ? null : (
                <button
                  type="button"
                  className={styles.secondary}
                  disabled={pending || checkedDraft !== draft || !current.canSetBaseline}
                  onClick={() => setBaselineConfirm(true)}
                >
                  최초 기준 조합 설정
                </button>
              )}
              <p role="status" className={styles.status}>
                {candidateReady
                  ? `${selected.name}의 입력 수요를 확인했다. 후보의 참고 비용을 비교할 수 있다.`
                  : '월 수요: 계산 조건 입력 필요'}
              </p>
              <div className={styles.footer}>
                <Link href="/">검토 홈</Link>
                {candidateReady ? (
                  <Link className={styles.next} href={compare}>
                    조건으로 후보 비교
                  </Link>
                ) : (
                  <button type="button" className={styles.next} onClick={check}>
                    필수 입력 확인
                  </button>
                )}
              </div>
            </>
          )}
        </section>
      )}
      {mode !== null ? (
        <ConfirmDialog
          title="견적 방식 변경"
          message="기간·업무 입력을 새 방식의 빈칸으로 준비하고 현재 선택과 기준 조합을 비운다. 취소하면 기존 초안을 유지한다."
          confirmLabel="방식 변경"
          pending={pending}
          onCancel={() => setMode(null)}
          onConfirm={() => void changeMode(mode)}
        />
      ) : null}
      {baselineConfirm ? (
        <ConfirmDialog
          title="최초 기준 조합 설정"
          message="모든 업무의 현재 선택을 기준 조합으로 복사하고 수요·가격 조건·대안 적격성을 확인한다. 기준 조합은 현재 수요와 조건으로 다시 계산하며 고정된 과거 실행이나 승인 예산을 복사하지 않는다."
          confirmLabel="현재 선택을 기준으로 설정"
          pending={pending}
          onCancel={() => setBaselineConfirm(false)}
          onConfirm={() => void setBaseline()}
        />
      ) : null}
    </div>
  )
}
