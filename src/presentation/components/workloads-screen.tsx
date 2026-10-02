'use client'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import type { Result } from '@/application/errors'
import type { DecisionDraft } from '@/application/scenario/decision-draft'
import type { DecisionWorkloadsDto } from '@/application/use-cases/read-decision-workloads'
import { ConditionTable } from './condition-table'
import { ConfirmDialog } from './platform/confirm-dialog'
import { encodeModelsState } from '@/presentation/view-models/models-screen-state'
import { COPY } from '@/presentation/copy'
import styles from './workloads-screen.module.css'

export interface WorkloadServices {
  read(draft: DecisionDraft): Promise<Result<DecisionWorkloadsDto>>
}
export function WorkloadsScreen({
  draft,
  services,
  onChange,
}: {
  readonly draft: DecisionDraft
  readonly services: WorkloadServices
  readonly onChange: (draft: DecisionDraft) => void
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
  const root = useRef<HTMLDivElement>(null)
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
  const candidateReady =
    checkedDraft === draft && selected !== undefined && selected.demand.length > 0
  const changeMode = async (id: string) => {
    setPending(true)
    setError(null)
    try {
      const result = await services.read({ ...draft, workloadSetId: id })
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      onChange(result.value.emptyDraft)
      setChoice('')
      setShowErrors(false)
      setMode(null)
    } catch {
      setError('견적 방식의 기준자료를 불러오지 못했다.')
    } finally {
      setPending(false)
    }
  }
  const check = () => {
    setShowErrors(true)
    requestAnimationFrame(() =>
      root.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
    )
  }
  const compare =
    selected === undefined
      ? ''
      : `/models?${new URLSearchParams({ mp: encodeModelsState({ settings: { workloadId: selected.workloadId }, view: 'table', sort: 'score' }) })}`
  return (
    <div className={styles.page} ref={root}>
      <header>
        <h1>{COPY.workloads.title}</h1>
        <p>{COPY.workloads.intro}</p>
        <p>
          신규 부분 입력은 이 탭의 화면 이동 중 유지된다. 새로고침하거나 탭을 닫으면 잃을 수 있으며
          재진입은 빈 입력으로 시작한다.
        </p>
      </header>
      {error !== null ? (
        <div role="alert">
          <p>{error}</p>
          <button onClick={() => setVersion((value) => value + 1)}>자료 조회 재시도</button>
        </div>
      ) : null}
      {current === null ? (
        <p role="status">업무 기준자료를 불러오는 중이다.</p>
      ) : (
        <>
          <p>
            기준자료: {current.title} · {current.releaseId}. 기간의 이름과 개월 수를 그대로
            사용한다.
          </p>
          <label>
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
              <div className={styles.actions}>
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
                <label>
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
                issues={showErrors ? current.issues : []}
                onChange={onChange}
              />
              <p role="status">
                {candidateReady
                  ? `${selected.name}의 입력 수요를 확인했다. 후보의 참고 비용을 비교할 수 있다.`
                  : '월 수요: 계산 조건 입력 필요'}
              </p>
              <div className={styles.actions}>
                <Link href="/">검토 홈</Link>
                {candidateReady ? (
                  <Link href={compare}>조건으로 후보 비교</Link>
                ) : (
                  <button type="button" onClick={check}>
                    필수 입력 확인
                  </button>
                )}
              </div>
            </>
          )}
        </>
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
    </div>
  )
}
