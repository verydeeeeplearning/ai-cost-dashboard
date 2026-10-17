'use client'
import { useState } from 'react'
import type {
  DemoRedeploymentEvent,
  DemoRedeploymentPreview,
  DemoRedeploymentStage,
} from '@/application/enterprise/dtos/demo-planning'
import type { DemoWorkspaceFeedback } from '@/application/enterprise/dtos/demo-workspace'
import {
  ScreenPanel,
  ScreenNotice,
  ScreenAction,
  ScreenTable,
  formatScreenAmount as amount,
} from './screen-primitives'
import { WorkspaceFeedback } from './workspace-feedback'
import { ScreenDialog } from './screen-dialog'
import styles from './screens.module.css'
const stages: readonly DemoRedeploymentStage[] = [
  'planned',
  'assignment_confirmed',
  'executed',
  'observed',
]
const labels = {
  planned: '예정',
  assignment_confirmed: '배정 확인',
  executed: '실행',
  observed: '관측 가정',
}
export function RedeploymentPlanEditor({
  store,
  onPreview,
}: {
  readonly store: DemoWorkspaceFeedback
  readonly onPreview: (events: readonly DemoRedeploymentEvent[]) => DemoRedeploymentPreview
}) {
  const events =
    store.state?.documents.flatMap((d) =>
      d.command.kind === 'redeployment-event' ? [d.command.data] : [],
    ) ?? []
  const [values, setValues] = useState({
      sourceService: '문의 처리',
      targetService: '후속 지원',
      roleId: 'operator',
      ownerRole: '운영 담당',
      completionRule: '지원 업무 완료',
      minutes: '4800',
    }),
    [candidate, setCandidate] = useState<DemoRedeploymentEvent | null>(null),
    [error, setError] = useState(''),
    [next, setNext] = useState<DemoRedeploymentEvent | null>(null),
    [proof, setProof] = useState(''),
    [observation, setObservation] = useState(false)
  const result = onPreview(events)
  const preview = (event: DemoRedeploymentEvent) => {
    try {
      onPreview([...events, event])
      setCandidate(event)
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : '재투입 입력 오류')
    }
  }
  return (
    <ScreenPanel title="재투입 계획과 별도 단계 기록">
      <ScreenNotice title="재투입 계획 · 원천 100시간">
        2026년 10월 · 문의 처리 · 운영 역할 · 6,000분 원천의 독립 사례입니다. 위 월간 계산의
        86.7시간과 합산하지 않습니다. 예정·배정·실행·관측은 같은 시간의 다른 상태입니다.
      </ScreenNotice>
      <WorkspaceFeedback store={store} />
      <div className={`${styles.form} ${styles.threeColumns}`}>
        <label>
          출발 업무
          <input readOnly value={values.sourceService} />
        </label>
        <label>
          재투입 대상 업무
          <input
            value={values.targetService}
            onChange={(e) => {
              setValues({ ...values, targetService: e.target.value })
              setCandidate(null)
            }}
          />
        </label>
        <label>
          재투입 역할
          <select
            value={values.roleId}
            onChange={(e) => {
              setValues({ ...values, roleId: e.target.value })
              setCandidate(null)
            }}
          >
            <option value="operator">운영 역할</option>
            <option value="engineer">엔지니어 역할 (원천 불일치)</option>
          </select>
        </label>
        <label>
          재투입 책임 역할
          <input
            value={values.ownerRole}
            onChange={(e) => {
              setValues({ ...values, ownerRole: e.target.value })
              setCandidate(null)
            }}
          />
        </label>
        <label>
          재투입 완료 기준
          <input
            value={values.completionRule}
            onChange={(e) => {
              setValues({ ...values, completionRule: e.target.value })
              setCandidate(null)
            }}
          />
        </label>
        <label>
          재투입 예정량 (분)
          <input
            inputMode="decimal"
            value={values.minutes}
            onChange={(e) => {
              setValues({ ...values, minutes: e.target.value })
              setCandidate(null)
            }}
          />
        </label>
      </div>
      <div className={styles.actions}>
        <ScreenAction
          onClick={() =>
            preview({
              ...values,
              id: crypto.randomUUID(),
              stage: 'planned',
              previousEventId: null,
              evidenceRevisionId: null,
              syntheticObservation: false,
            })
          }
        >
          재투입 계획 미리보기
        </ScreenAction>
        <ScreenAction
          unavailable={!candidate || store.loading || store.saving || !store.state}
          unavailableReason="유효한 재투입 계획 미리보기가 필요합니다."
          onClick={() => {
            if (candidate)
              void store.save({ kind: 'redeployment-event', data: candidate }).then((ok) => {
                if (ok) setCandidate(null)
              })
          }}
        >
          재투입 계획 저장 · 브라우저
        </ScreenAction>
      </div>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {candidate && (
        <p role="status">
          예정량 {amount(candidate.minutes)}분 · {candidate.targetService} · 실행 미확인
        </p>
      )}
      <ScreenTable
        label="재투입 단계별 합계"
        headings={['예정 (분)', '배정 확인 (분)', '실행 (분)', '관측 가정 (분)']}
      >
        <tr>
          {stages.map((s) => (
            <td key={s}>{amount(result.totals[s])}</td>
          ))}
        </tr>
      </ScreenTable>
      <ScreenTable
        label="재투입 사건 이력"
        headings={[
          '출발 → 대상',
          '역할 · 책임',
          '기간 · 완료 기준',
          '단계 · 투입량',
          '근거 · 다음 행동',
        ]}
      >
        {events.map((e) => (
          <tr key={e.id}>
            <th scope="row">
              {e.sourceService} → {e.targetService}
            </th>
            <td>운영 · {e.ownerRole}</td>
            <td>2026년 10월 · {e.completionRule}</td>
            <td>
              {labels[e.stage]} · {amount(e.minutes)}분
            </td>
            <td>
              {e.evidenceRevisionId ?? '실행 미확인'}
              {e.stage !== 'observed' && !events.some((x) => x.previousEventId === e.id) && (
                <ScreenAction
                  onClick={() => {
                    setNext(e)
                    setProof('')
                    setObservation(false)
                    setError('')
                  }}
                >
                  {labels[stages[stages.indexOf(e.stage) + 1]!]} 기록
                </ScreenAction>
              )}
            </td>
          </tr>
        ))}
      </ScreenTable>
      <ScreenNotice title="계획 저장은 실제 배정·성과가 아닙니다">
        관측 가정은 실행 사건 이후 별도 근거로 기록합니다. 실제 관측 권한·고객 증빙은 확인되지
        않았습니다. 현금·실현 가치 합계는 만들지 않습니다.
      </ScreenNotice>
      <ScreenDialog open={!!next} title="재투입 다음 단계 기록" onCancel={() => setNext(null)}>
        {next && (
          <>
            <p>
              {next.targetService} · {amount(next.minutes)}분 ·{' '}
              {labels[stages[stages.indexOf(next.stage) + 1]!]}의 근거를 확인합니다.
            </p>
            <ScreenAction onClick={() => setProof(crypto.randomUUID())}>
              단계 근거 예시 불러오기
            </ScreenAction>
            <p>근거 개정 {proof || '미입수'}</p>
            {next.stage === 'executed' && (
              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={observation}
                  onChange={(e) => setObservation(e.target.checked)}
                />
                실제 고객 실측이 아닌 관측 가정임을 확인했습니다.
              </label>
            )}
            {error && (
              <p role="alert" className={styles.error}>
                {error}
              </p>
            )}
            <ScreenAction
              unavailable={!proof || store.saving || (next.stage === 'executed' && !observation)}
              unavailableReason="해당 단계의 근거와 관측 확인이 필요합니다."
              onClick={() => {
                const event = {
                  ...next,
                  id: crypto.randomUUID(),
                  stage: stages[stages.indexOf(next.stage) + 1]!,
                  previousEventId: next.id,
                  evidenceRevisionId: proof,
                  syntheticObservation: observation,
                }
                try {
                  onPreview([...events, event])
                  void store.save({ kind: 'redeployment-event', data: event }).then((ok) => {
                    if (ok) setNext(null)
                  })
                } catch (e) {
                  setError(e instanceof Error ? e.message : '단계 기록 오류')
                }
              }}
            >
              단계 기록 저장
            </ScreenAction>
            <ScreenAction
              onClick={() => setNext(null)}
              unavailable={store.saving}
              unavailableReason={'브라우저 자료를 저장하고 있습니다.'}
            >
              취소
            </ScreenAction>
          </>
        )}
      </ScreenDialog>
    </ScreenPanel>
  )
}
