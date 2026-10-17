'use client'
import { useState } from 'react'
import type {
  DemoTransitionFields,
  DemoTransitionPreview,
} from '@/application/enterprise/dtos/demo-planning'
import type { DemoWorkspaceFeedback } from '@/application/enterprise/dtos/demo-workspace'
import {
  ScreenPanel,
  ScreenNotice,
  ScreenTable,
  ScreenAction,
  formatScreenAmount as amount,
} from './screen-primitives'
import { WorkspaceFeedback } from './workspace-feedback'
import { ScreenDialog } from './screen-dialog'
import styles from './screens.module.css'
export function ContractTransitionPanel({
  store,
  initial,
  onPreview,
}: {
  readonly store: DemoWorkspaceFeedback
  readonly initial: DemoTransitionFields
  readonly onPreview: (f: DemoTransitionFields) => DemoTransitionPreview
}) {
  const saved = store.state?.documents
    .filter((d) => d.command.kind === 'contract-transition')
    .at(-1)
  const fixed = saved?.command.kind === 'contract-transition' ? saved.command.data : null
  const [fields, setFields] = useState(fixed?.fields ?? initial),
    [preview, setPreview] = useState<DemoTransitionPreview | null>(fixed),
    [error, setError] = useState(''),
    [confirm, setConfirm] = useState(false)
  const edit = (change: Partial<DemoTransitionFields>) => {
    setFields({ ...fields, ...change })
    setPreview(null)
    setError('')
  }
  return (
    <ScreenPanel title="별도 계약 전환 계획">
      <ScreenNotice title="계약 전환 가정 · B 계획과 별도">
        2026년 10~12월 · 기존 월 1,000,000원, 신규 월 700,000원, 전환 일회성 1,000,000원. 분기 전액
        인식 정책의 예시입니다. 계약 집행·해지·구매를 수행하지 않습니다.
      </ScreenNotice>
      <WorkspaceFeedback store={store} />
      <div className={`${styles.form} ${styles.threeColumns}`}>
        <label>
          전환 월
          <select
            value={fields.transitionMonth}
            onChange={(e) => edit({ transitionMonth: e.target.value })}
          >
            {['2026-10', '2026-11', '2026-12'].map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
        <label>
          해지 조건
          <select
            value={fields.termination}
            onChange={(e) =>
              edit({ termination: e.target.value as DemoTransitionFields['termination'] })
            }
          >
            <option value="non_cancellable">중도 해지 불가</option>
            <option value="cancellable">중도 해지 가능</option>
            <option value="unknown">미확인</option>
          </select>
        </label>
        <label>
          갱신 조건
          <select
            value={fields.renewal}
            onChange={(e) => edit({ renewal: e.target.value as DemoTransitionFields['renewal'] })}
          >
            <option value="no_auto_renewal">분기 말 종료 · 자동 갱신 없음</option>
            <option value="unknown">미확인</option>
          </select>
        </label>
        <label>
          해지 가능 시 벌금 (원)
          <input
            inputMode="decimal"
            value={fields.cancellationFee}
            onChange={(e) => edit({ cancellationFee: e.target.value })}
          />
        </label>
        <label>
          해지 가능 시 중복 운영
          <select
            value={fields.overlap}
            onChange={(e) => edit({ overlap: e.target.value as '0' | '1' })}
          >
            <option value="0">중복 없음</option>
            <option value="1">전환 월 1개월</option>
          </select>
        </label>
      </div>
      <div className={styles.actions}>
        <ScreenAction
          onClick={() => {
            try {
              setPreview(onPreview(fields))
              setError('')
            } catch (e) {
              setError(e instanceof Error ? e.message : '전환 입력 오류')
            }
          }}
        >
          전환 미리보기
        </ScreenAction>
        <ScreenAction
          unavailable={
            !preview || preview.status !== 'ready' || store.loading || store.saving || !store.state
          }
          unavailableReason={
            store.saving
              ? '전환 조건을 저장하고 있습니다.'
              : store.loading
                ? '저장 자료를 조회하고 있습니다.'
                : !store.state
                  ? '브라우저 저장 자료를 먼저 조회하세요.'
                  : '조건을 확인한 현재 미리보기가 필요합니다.'
          }
          onClick={() => setConfirm(true)}
        >
          전환 조건 고정 · 브라우저
        </ScreenAction>
      </div>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {preview && <TransitionResult preview={preview} />}
      {fixed && (
        <p>
          저장된 전환 월 {fixed.fields.transitionMonth} · 기록 {saved?.id} · 고정 결과{' '}
          {saved?.fingerprint}
        </p>
      )}
      <ScreenDialog open={confirm} title="전환 조건 고정 확인" onCancel={() => setConfirm(false)}>
        <p>
          현재 전환 미리보기를 이 브라우저에 불변 기록으로 저장합니다. 실제 계약 확정이 아닙니다.
        </p>
        <ScreenAction
          onClick={() => {
            if (preview)
              void store.save({ kind: 'contract-transition', data: preview }).then((ok) => {
                if (ok) setConfirm(false)
              })
          }}
          unavailable={store.saving}
          unavailableReason="전환 조건을 저장하고 있습니다."
        >
          전환 조건 저장
        </ScreenAction>
        <ScreenAction
          onClick={() => setConfirm(false)}
          unavailable={store.saving}
          unavailableReason="전환 조건을 저장하고 있습니다."
        >
          취소
        </ScreenAction>
      </ScreenDialog>
    </ScreenPanel>
  )
}
function TransitionResult({ preview: p }: { readonly preview: DemoTransitionPreview }) {
  if (p.status === 'unknown')
    return (
      <ScreenNotice title="전환 결과 미산정 · 조건 확인 필요" warning>
        {p.missing.join('·')} 미확인으로 현금·기간 원가·잔여 의무·중복 운영을 확정하지 않습니다.
      </ScreenNotice>
    )
  return (
    <div aria-live="polite">
      <dl className={styles.definition}>
        {[
          ['유지 현금', p.keepCash],
          ['전환 현금', p.switchCash],
          ['증분 현금 지출', p.incrementalCash],
          ['전환 기간 원가', p.periodCost],
          ['전환 시점 이후 기존 의무 (가정)', p.remainingObligation],
        ].map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{amount(v!)}원</dd>
          </div>
        ))}
        <div>
          <dt>동시 운영</dt>
          <dd>{p.overlapMonths}개월</dd>
        </div>
      </dl>
      <ScreenTable
        label="별도 계약 전환 현금 비교"
        headings={['월', '유지 현금 (원)', '전환 현금 (원)']}
      >
        {p.rows.map((r) => (
          <tr key={r.month}>
            <th scope="row">{r.month}</th>
            <td>{amount(r.keep)}</td>
            <td>{amount(r.change)}</td>
          </tr>
        ))}
      </ScreenTable>
      <p>
        기존 잔여 지급을 전환 현금에 한 번 포함했습니다. 미사용 권리를 환급·회피액으로 승격하지
        않습니다. 원가와 현금은 이 인식 정책 가정에서만 같은 값입니다.
      </p>
    </div>
  )
}
