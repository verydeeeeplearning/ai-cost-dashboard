'use client'

import { useState } from 'react'
import type { PortfolioScreenDto } from '@/application/enterprise/dtos/portfolio-screen'
import type {
  DemoReviewDocument,
  DemoSelectionRecord,
} from '@/application/enterprise/dtos/demo-review'
import { DEMO_SCREEN_PATHS as paths } from '@/application/enterprise/dtos/screen-context'
import {
  ScreenPanel,
  ScreenNotice,
  ScreenTable,
  ScreenLink,
  ScreenAction,
  formatScreenAmount as amount,
} from './screen-primitives'
import styles from './screens.module.css'

export function ReviewScreen({
  dto,
  review,
  selections = [],
  onRecord,
  saving = false,
  requireStoredReview = false,
}: {
  readonly dto: PortfolioScreenDto
  readonly review?: DemoReviewDocument
  readonly selections?: readonly DemoSelectionRecord[]
  readonly onRecord?: (reason: string, conditions: readonly string[]) => void
  readonly saving?: boolean
  readonly requireStoredReview?: boolean
}) {
  const [reason, setReason] = useState(''),
    [reasonPreview, setReasonPreview] = useState(false),
    [printPreview, setPrintPreview] = useState(false)
  const [conditions, setConditions] = useState('')
  const fixed = review?.screen.current ?? dto.comparison,
    rows = (review?.screen.rows ?? dto.rows).filter((row) => fixed.codes.includes(row.code))
  const name = fixed.codes.join(' + ')
  const records = selections.filter((record) => record.reviewId === review?.id)
  return (
    <div className={styles.stack}>
      <div className={styles.reviewSteps}>
        <span>1 초안 작성 · 대안 선택 및 검토</span>
        <strong>
          2 {review ? '시연 저장본' : '고정 검토 예시'} ·{' '}
          {records.length ? '시연 선택 기록 있음' : '선택 이유 미기록'} · 승인 전
        </strong>
        <span>3 한도 승인 · 승인 대기</span>
        <span>4 실행 준비 · 별도 배정</span>
      </div>
      <div className={styles.twoColumns}>
        <div className={styles.stack}>
          <ScreenPanel title="조합 개요">
            <div className={styles.threeColumns}>
              <dl className={styles.definition}>
                <div>
                  <dt>조합명</dt>
                  <dd>
                    <strong>{name}</strong>
                  </dd>
                </div>
                <div>
                  <dt>검토 분기</dt>
                  <dd>2026년 4분기</dd>
                </div>
                <div>
                  <dt>상태</dt>
                  <dd>{records.length ? '시연 선택 기록 있음' : '선택 이유 미기록'} · 승인 전</dd>
                </div>
              </dl>
              <div className={styles.statRow}>
                <div>
                  <span>예상 비용 (Cash)</span>
                  <strong>{amount(fixed.cash.amount)}원</strong>
                  <span>예상 엔지니어 시간</span>
                  <strong>{fixed.humanHours}시간</strong>
                </div>
              </div>
              <dl className={styles.definition}>
                <div>
                  <dt>참고 예산 한도</dt>
                  <dd>{amount(dto.budgetLimit.amount)}원</dd>
                </div>
                <div>
                  <dt>참고 인력 한도</dt>
                  <dd>{dto.humanHoursLimit}시간</dd>
                </div>
              </dl>
            </div>
            <ScreenNotice title="품질 미확인 · 프로젝트 예산 미연결" warning>
              {name}의 고정 입력·결과를 표시하는 합성 시연입니다. 현재 편집 입력을 바꾸거나 실제
              승인·실행을 만들지 않습니다.
            </ScreenNotice>
          </ScreenPanel>
          <ScreenPanel title={`선택한 항목 (${name})`}>
            <ScreenTable
              label="고정 검토 예시의 선택 과제"
              headings={['구분', '과제명', '설명', '예상 비용', '엔지니어 시간']}
            >
              {rows.map((row) => (
                <tr key={row.code}>
                  <th scope="row">{row.code}</th>
                  <td>{row.name}</td>
                  <td>{row.description}</td>
                  <td className={styles.number}>{amount(row.cash.amount)}원</td>
                  <td className={styles.number}>{row.humanHours}시간</td>
                </tr>
              ))}
              <tr className={styles.total}>
                <th scope="row">합계</th>
                <td colSpan={2}>초기 현금 계획 · 공통 원천 {fixed.sharedSourceCount}회 포함</td>
                <td className={styles.number}>{amount(fixed.cash.amount)}원</td>
                <td className={styles.number}>{fixed.humanHours}시간</td>
              </tr>
            </ScreenTable>
            <h3>선택 조합 이유</h3>
            <label className={styles.form}>
              {fixed.codes.join('+')}의 선택 이유 초안
              <textarea
                value={reason}
                maxLength={1000}
                onChange={(event) => {
                  setReason(event.target.value)
                  setReasonPreview(false)
                }}
                placeholder="아직 기록되지 않았습니다."
              />
            </label>
            <p>{reason.length} / 1,000 · 서버에 기록되지 않은 화면 초안입니다.</p>
            <label className={styles.form}>
              재검토 조건 (한 줄에 하나)
              <textarea
                value={conditions}
                onChange={(event) => setConditions(event.target.value)}
                placeholder="자료 보완·기준 변경 등 다시 확인할 조건을 입력하세요"
              />
            </label>
            {records.length > 0 && (
              <section aria-label="저장된 시연 선택 기록">
                <h3>시연 선택 기록 {records.length}건</h3>
                {records.map((record) => (
                  <div key={record.id}>
                    <strong>{record.reason}</strong>
                    <ul>
                      {record.reconsiderConditions.map((condition, index) => (
                        <li key={`${record.id}-${index}`}>{condition}</li>
                      ))}
                    </ul>
                    <p>브라우저 기록 · 실제 투자 승인 아님</p>
                  </div>
                ))}
              </section>
            )}
            {reasonPreview && (
              <ScreenNotice title="선택 이유 초안 확인">
                {reason} · 선택 사건·투자 승인으로 기록되지 않았습니다.
              </ScreenNotice>
            )}
          </ScreenPanel>
        </div>
        <div className={styles.stack}>
          <ScreenPanel title="주요 작업">
            <ScreenAction
              unavailable={!reason.trim() || saving || (requireStoredReview && !review)}
              unavailableReason={
                saving
                  ? '시연 기록을 저장하는 중입니다.'
                  : requireStoredReview && !review
                    ? 'S08에서 시연 검토안을 먼저 저장해 주세요.'
                    : '선택 이유를 입력해 주세요.'
              }
              onClick={() => {
                if (onRecord && review)
                  onRecord(
                    reason,
                    conditions
                      .split('\n')
                      .map((item) => item.trim())
                      .filter(Boolean),
                  )
                else setReasonPreview(true)
              }}
            >
              {onRecord ? '시연 선택 기록 저장' : '조합 선택 이유 기록'}
            </ScreenAction>
            <p>
              {onRecord
                ? '이 브라우저에 이유·재검토 조건을 시연 기록으로 보관합니다. 서버 저장·투자 승인이 아닙니다.'
                : '현재 화면에서 이유 초안을 확인합니다. 서버 기록은 미연결입니다.'}
            </p>
            <ScreenAction unavailable>투자 한도 승인 · 조건 확인 필요</ScreenAction>
            <p>품질·자료·현재 권한을 확인한 별도 승인 사건이 필요합니다.</p>
            <ScreenAction unavailable>프로젝트 예산 연결 · 미연결</ScreenAction>
            <p>선택 사건과 예산 기준안 연결은 다른 행동입니다.</p>
            <ScreenAction unavailable>가치 확인 · 실행 후</ScreenAction>
            <p>계약 집행·자원 배정·실제 성과는 별도 자료가 필요합니다.</p>
          </ScreenPanel>
          <ScreenPanel title="기타">
            <div className={styles.actions}>
              <ScreenLink href={paths.portfolio}>편집 조합과 차이 보기</ScreenLink>
              <ScreenAction onClick={() => setPrintPreview(!printPreview)}>
                출력 미리보기
              </ScreenAction>
            </div>
          </ScreenPanel>
        </div>
      </div>
      {printPreview && (
        <ScreenPanel title="AI 투자 검토서">
          <p>
            합성 시연 데이터 · 고정 검토 예시 · 2026년 4분기 · {fixed.codes.join('+')} · 초기 현금
            기준 · KRW
          </p>
          <dl className={styles.definition}>
            <div>
              <dt>추가 현금 계획</dt>
              <dd>{amount(fixed.cash.amount)}원</dd>
            </div>
            <div>
              <dt>엔지니어 시간</dt>
              <dd>{fixed.humanHours}시간</dd>
            </div>
            <div>
              <dt>승인 범위</dt>
              <dd>투자 한도 승인 전 · 프로젝트 예산 미연결</dd>
            </div>
            <div>
              <dt>이유</dt>
              <dd>{reason || '선택 이유 미기록'}</dd>
            </div>
          </dl>
          <ScreenNotice title="전체 TCA·실현 성과가 아닙니다">
            서명·승인·지급 완료를 나타내지 않습니다. 서버 보고서 저장과 내보내기는 연결되지
            않았습니다.
          </ScreenNotice>
        </ScreenPanel>
      )}
    </div>
  )
}
