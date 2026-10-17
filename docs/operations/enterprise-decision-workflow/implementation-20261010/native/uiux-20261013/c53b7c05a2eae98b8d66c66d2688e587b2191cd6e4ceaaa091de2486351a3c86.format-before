'use client'
import { useState } from 'react'
import type {
  DemoActualsPreview,
  DemoWorkspaceFeedback,
} from '@/application/enterprise/dtos/demo-workspace'
import {
  ScreenPanel,
  ScreenNotice,
  ScreenAction,
  ScreenTable,
  formatScreenAmount as amount,
} from './screen-primitives'
import { ScreenDialog } from './screen-dialog'
import styles from './screens.module.css'
export function ProductRevenuePanel({
  store,
  onPreview,
  fixture,
}: {
  readonly store: DemoWorkspaceFeedback
  readonly onPreview: (text: string) => DemoActualsPreview
  readonly fixture: string
}) {
  const [text, setText] = useState(''),
    [reason, setReason] = useState(''),
    [preview, setPreview] = useState<DemoActualsPreview | null>(null),
    [confirming, setConfirming] = useState(false),
    [replace, setReplace] = useState<string | null>(null)
  const revisions =
      store.state?.documents.filter(
        (doc) => doc.command.kind === 'actuals' && doc.command.data.measurementKind === 'revenue',
      ) ?? [],
    head = revisions.at(-1)
  const unavailable = store.loading || store.saving || !store.state
  return (
    <ScreenPanel title="별도 매출 자료">
      <ScreenNotice title="매출 가정은 청구 원천과 분리합니다">
        P-PRODUCT · 2026년 10월 매출 가정입니다. 등록·확정·정정은 실제 매출 인식·재무 확인이
        아닙니다.
      </ScreenNotice>
      <div className={styles.form}>
        <ScreenAction
          onClick={() => {
            setText(fixture)
            setPreview(null)
          }}
        >
          매출 예시 불러오기
        </ScreenAction>
        <label>
          매출 CSV
          <textarea
            value={text}
            maxLength={100000}
            onChange={(event) => {
              setText(event.target.value)
              setPreview(null)
            }}
          />
        </label>
        <label>
          매출 확정·정정 이유
          <input
            value={reason}
            maxLength={1000}
            onChange={(event) => setReason(event.target.value)}
          />
        </label>
        {head && (
          <ScreenAction
            onClick={() => {
              setReplace(head.id)
              setText(head.command.kind === 'actuals' ? head.command.data.sourceText : '')
              setPreview(null)
            }}
          >
            현재 매출 자료 정정 시작
          </ScreenAction>
        )}
        <ScreenAction
          unavailable={!text.trim()}
          unavailableReason={'자료 본문를 먼저 확인하세요.'}
          onClick={() => setPreview(onPreview(text))}
        >
          매출 자료 미리보기
        </ScreenAction>
        {preview && (
          <section aria-label="매출 자료 미리보기">
            <p>{amount(preview.total)}원 · 미확정</p>
            {preview.errors.length > 0 ? (
              <ul role="alert">
                {preview.errors.map((error, index) => (
                  <li key={index}>
                    {error.row}행: {error.message}
                  </li>
                ))}
              </ul>
            ) : (
              <ScreenAction
                unavailable={unavailable || !reason.trim() || Boolean(head && !replace)}
                unavailableReason={
                  store?.saving
                    ? '브라우저 자료를 저장하고 있습니다.'
                    : store?.loading
                      ? '브라우저 저장 자료를 조회하고 있습니다.'
                      : !store.state
                        ? '브라우저 저장 자료를 먼저 조회하세요.'
                        : !reason.trim()
                          ? '변경 이유를 먼저 확인하세요.'
                          : '기존 자료를 정정할지 먼저 선택하세요.'
                }
                onClick={() => setConfirming(true)}
              >
                매출 자료 저장 확인
              </ScreenAction>
            )}
          </section>
        )}
        <ScreenAction
          onClick={() => {
            setPreview(null)
            setReplace(null)
            setConfirming(false)
          }}
        >
          매출 미리보기 취소 · 입력 유지
        </ScreenAction>
        {preview && (
          <ScreenDialog
            open={confirming}
            title="매출 자료 확정·정정 확인"
            onCancel={() => setConfirming(false)}
          >
            <p>
              별도 브라우저 매출 가정 개정으로 저장합니다. 고객 과금·재무 확인을 실행하지 않습니다.
            </p>
            <div className={styles.actions}>
              <ScreenAction
                unavailable={unavailable}
                unavailableReason={
                  store?.saving
                    ? '브라우저 자료를 저장하고 있습니다.'
                    : store?.loading
                      ? '브라우저 저장 자료를 조회하고 있습니다.'
                      : '브라우저 저장 자료를 먼저 조회하세요.'
                }
                onClick={() =>
                  void (async () => {
                    if (
                      await store.save({
                        kind: 'actuals',
                        data: preview,
                        supersedesId: replace,
                        reason,
                      })
                    ) {
                      setConfirming(false)
                      setPreview(null)
                      setReplace(null)
                    }
                  })()
                }
              >
                매출 자료 저장
              </ScreenAction>
              <ScreenAction onClick={() => setConfirming(false)}>매출 저장 취소</ScreenAction>
            </div>
          </ScreenDialog>
        )}
      </div>
      {revisions.length > 0 && (
        <ScreenTable label="매출 자료 개정 이력" headings={['개정', '매출 가정', '정정 관계']}>
          {revisions.map(
            (doc, index) =>
              doc.command.kind === 'actuals' && (
                <tr key={doc.id}>
                  <th scope="row">{index + 1}</th>
                  <td>{amount(doc.command.data.total)}원</td>
                  <td>
                    {doc.command.supersedesId ? '정정 개정' : '최초 확정'} · {doc.command.reason}
                  </td>
                </tr>
              ),
          )}
        </ScreenTable>
      )}
    </ScreenPanel>
  )
}
