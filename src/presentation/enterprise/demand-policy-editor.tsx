'use client'
import { useState } from 'react'
import type {
  DemoDemandFields,
  DemoDemandPreview,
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
export function DemandPolicyEditor({
  store,
  initial,
  onPreview,
}: {
  readonly store: DemoWorkspaceFeedback
  readonly initial: DemoDemandFields
  readonly onPreview: (f: DemoDemandFields) => DemoDemandPreview
}) {
  const doc = store.state?.documents.filter((d) => d.command.kind === 'demand-policy').at(-1),
    saved = doc?.command.kind === 'demand-policy' ? doc.command.data : null
  const [fields, setFields] = useState(saved?.fields ?? initial),
    [preview, setPreview] = useState<DemoDemandPreview | null>(saved),
    [error, setError] = useState(''),
    [confirm, setConfirm] = useState(false)
  const edit = (change: Partial<DemoDemandFields>) => {
    setFields({ ...fields, ...change })
    setPreview(null)
    setError('')
  }
  return (
    <ScreenPanel title="월간 수요 정책">
      <ScreenNotice title="수요 정책 · 2026년 10월">
        동일 문의 모집단·요청 단위입니다. 정책 고정은 브라우저 저장이며 실제 서비스 한도를 변경하지
        않습니다.
      </ScreenNotice>
      <WorkspaceFeedback store={store} />
      <div className={`${styles.form} ${styles.threeColumns}`}>
        <label>
          정책 요청 수
          <input
            inputMode="numeric"
            value={fields.requested}
            onChange={(e) => edit({ requested: e.target.value })}
          />
        </label>
        <label>
          정책 처리 한도
          <input
            inputMode="numeric"
            value={fields.limit}
            onChange={(e) => edit({ limit: e.target.value })}
          />
        </label>
        <label>
          초과 처리 경로
          <select
            value={fields.disposition}
            onChange={(e) =>
              edit({
                disposition: e.target.value as DemoDemandFields['disposition'],
                alternativeQuality: e.target.value === 'alternative' ? 'unknown' : null,
              })
            }
          >
            <option value="rejected">거부</option>
            <option value="queued">대기</option>
            <option value="alternative">대체</option>
          </select>
        </label>
        {fields.disposition === 'alternative' && (
          <label>
            대체 품질 가정
            <select
              value={fields.alternativeQuality ?? 'unknown'}
              onChange={(e) =>
                edit({
                  alternativeQuality: e.target.value as DemoDemandFields['alternativeQuality'],
                })
              }
            >
              <option value="unknown">미확인</option>
              <option value="equivalent">동등 가정</option>
              <option value="different">다른 품질</option>
            </select>
          </label>
        )}
      </div>
      <div className={styles.actions}>
        <ScreenAction
          onClick={() => {
            try {
              setPreview(onPreview(fields))
              setError('')
            } catch (e) {
              setError(e instanceof Error ? e.message : '수요 입력 오류')
            }
          }}
        >
          수요 미리보기
        </ScreenAction>
        <ScreenAction
          unavailable={!preview || store.loading || store.saving || !store.state}
          unavailableReason="유효한 현재 수요 미리보기가 필요합니다."
          onClick={() => setConfirm(true)}
        >
          수요 정책 고정 · 브라우저
        </ScreenAction>
      </div>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {preview && (
        <div aria-live="polite">
          <ScreenTable
            label="수요 보존 결과"
            headings={['요청', '한도 내 처리', '거부', '대기', '대체']}
          >
            <tr>
              {[
                preview.requested,
                preview.served,
                preview.rejected,
                preview.queued,
                preview.alternative,
              ].map((v, i) => (
                <td key={i}>{amount(v)}건</td>
              ))}
            </tr>
          </ScreenTable>
          <p>
            요청 = 한도 내 처리 + 거부 + 대기 + 대체. 처리 분기 기준 공수{' '}
            {amount(preview.servedBaselineMinutes)}분 (8분/건 가정). 초과 분기의 공수·용량·미처리
            영향은 미확인입니다.
          </p>
          <ScreenNotice
            title={`대체 품질 영향 · ${preview.qualityImpact === 'unchanged' ? '변화 없음 (가정)' : preview.qualityImpact === 'different' ? '품질 차이' : '미확인'}`}
          >
            한도를 낮춰 미처리된 요청을 비용 절감이나 동일 처리량의 성과로 집계하지 않습니다.
          </ScreenNotice>
        </div>
      )}
      {saved && (
        <p>
          저장된 수요 정책 · 한도 {amount(saved.fields.limit)}건 · 실제 운영 적용 없음 · 기록{' '}
          {doc?.id}
        </p>
      )}
      <ScreenDialog open={confirm} title="수요 정책 고정 확인" onCancel={() => setConfirm(false)}>
        <p>처리·거부·대기·대체량을 함께 저장합니다. 실제 운영 정책은 적용하지 않습니다.</p>
        <ScreenAction
          onClick={() => {
            if (preview)
              void store.save({ kind: 'demand-policy', data: preview }).then((ok) => {
                if (ok) setConfirm(false)
              })
          }}
          unavailable={store.saving}
          unavailableReason={'브라우저 자료를 저장하고 있습니다.'}
        >
          수요 정책 저장
        </ScreenAction>
        <ScreenAction
          onClick={() => setConfirm(false)}
          unavailable={store.saving}
          unavailableReason={'브라우저 자료를 저장하고 있습니다.'}
        >
          취소
        </ScreenAction>
      </ScreenDialog>
    </ScreenPanel>
  )
}
