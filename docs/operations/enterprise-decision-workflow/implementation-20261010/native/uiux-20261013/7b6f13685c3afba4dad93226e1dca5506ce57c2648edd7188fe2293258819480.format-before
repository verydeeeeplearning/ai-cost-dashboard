'use client'
import { useId, useState } from 'react'
import type { CashPlanScreenDto } from '@/application/enterprise/dtos/demo-screens'
import type {
  DemoActualsKind,
  DemoActualsPreview,
  DemoWorkspaceFeedback,
} from '@/application/enterprise/dtos/demo-workspace'
import { DEMO_SCREEN_PATHS as paths } from '@/application/enterprise/dtos/screen-context'
import {
  ScreenPanel,
  ScreenNotice,
  ScreenTable,
  ScreenLink,
  ScreenAction,
  formatScreenAmount as amount,
} from './screen-primitives'
import { ScreenDialog } from './screen-dialog'
import { WorkspaceFeedback } from './workspace-feedback'
import { PlatformTabs } from '@/presentation/components/platform/platform-tabs'
import styles from './screens.module.css'
const names = { billing: '청구', labor: '공수', quality: '품질' } as const
export function ActualsScreen({
  dto,
  store,
  onPreview,
  onLoadFixture,
}: {
  readonly dto: CashPlanScreenDto
  readonly store?: DemoWorkspaceFeedback
  readonly onPreview?: (kind: DemoActualsKind, text: string) => DemoActualsPreview
  readonly onLoadFixture?: (kind: 'billing' | 'labor' | 'quality') => string
}) {
  const tabPanelId = useId()
  const tabLabels = ['청구', '공수', '품질', '가치', '후속 확인']
  const [tab, setTab] = useState('청구'),
    [kind, setKind] = useState<'billing' | 'labor' | 'quality'>('billing'),
    [text, setText] = useState(''),
    [preview, setPreview] = useState<DemoActualsPreview | null>(null),
    [confirming, setConfirming] = useState(false),
    [reason, setReason] = useState(''),
    [correction, setCorrection] = useState<string | null>(null),
    [firstCheck, setFirstCheck] = useState(''),
    [ownerRole, setOwnerRole] = useState(''),
    [inputError, setInputError] = useState('')
  if (dto.context.dataMode !== 'demo')
    return (
      <ScreenNotice title="고객 실적 자료 연결 필요">
        실제 고객 자료 연결은 보류 중입니다.
      </ScreenNotice>
    )
  const documents = store?.state?.documents ?? [],
    actuals = documents.filter((item) => item.command.kind === 'actuals'),
    head = actuals
      .filter(
        (item) => item.command.kind === 'actuals' && item.command.data.measurementKind === kind,
      )
      .at(-1),
    plan = documents.filter((item) => item.command.kind === 'measurement-plan').at(-1),
    followups = documents.filter((item) => item.command.kind === 'follow-up'),
    unavailable = !store || store.loading || store.saving || !store.state
  const storeReason = store?.saving
    ? '자료를 저장하고 있습니다.'
    : store?.loading
      ? '저장 자료를 조회하고 있습니다.'
      : !store
        ? '브라우저 저장 기능이 연결되지 않았습니다.'
        : '저장 자료를 먼저 다시 조회하세요.'
  function invalidate() {
    setPreview(null)
    setConfirming(false)
    setInputError('')
  }
  return (
    <div className={styles.stack}>
      <ScreenNotice title="실적 자료의 확인 범위">
        B-CASH의 2026년 10월 부분 자료입니다. 전체 TCA·Q4 전체 절감·실현 ROI를 확정하지 않습니다.
      </ScreenNotice>
      {store && <WorkspaceFeedback store={store} />}
      <PlatformTabs
        label="실적 자료"
        items={tabLabels.map((label, index) => ({ id: String(index), label }))}
        selected={String(tabLabels.indexOf(tab))}
        onSelect={(index) => setTab(tabLabels[Number(index)]!)}
        panelId={tabPanelId}
      />
      <div
        id={tabPanelId}
        role="tabpanel"
        aria-labelledby={`${tabPanelId}-${tabLabels.indexOf(tab)}`}
        className={styles.stack}
      >
        <div className={styles.equalColumns}>
          <ScreenPanel title={`주요 실적 지표 (${tab})`}>
            <ScreenTable
              label="계획과 등록 자료의 범위"
              headings={['구분', '계획 범위', '등록 자료', '판단']}
            >
              {(['billing', 'labor', 'quality'] as const).map((key) => {
                const doc = actuals
                  .filter(
                    (item) =>
                      item.command.kind === 'actuals' && item.command.data.measurementKind === key,
                  )
                  .at(-1)
                const data = doc?.command.kind === 'actuals' ? doc.command.data : null
                return (
                  <tr key={key}>
                    <th scope="row">{names[key]}</th>
                    <td>
                      {key === 'billing'
                        ? `${amount(dto.directCash.amount)}원 · Q4 직접 현금`
                        : key === 'labor'
                          ? `${dto.humanHours}시간 · Q4 계획`
                          : '품질 정의 필요'}
                    </td>
                    <td>
                      {data ? `${amount(data.total)}${data.unit} · 10월 부분 자료` : '미입수'}
                    </td>
                    <td>
                      {data ? '기간·원가 범위 다름 · 전체 차이 미산정' : '자료 미입수 · 미산정'}
                    </td>
                  </tr>
                )
              })}
            </ScreenTable>
            {tab === '가치' && (
              <ScreenNotice title="재무 확인 전 · 실현 가치 미산정">
                자료 확정과 실제 재무 도착점 확인은 별도 동작입니다.
              </ScreenNotice>
            )}
            {tab === '품질' && (
              <ScreenNotice title="품질 가정 · 고객 실측 아님">
                같은 모집단의 완료·공동 품질·SLO 자료를 확인해야 합니다.
              </ScreenNotice>
            )}
          </ScreenPanel>
          <ScreenPanel title="실적 측정 계획">
            <div className={styles.form}>
              <label>
                첫 확인일
                <input
                  type="date"
                  disabled={unavailable}
                  value={firstCheck}
                  onChange={(event) => setFirstCheck(event.target.value)}
                />
              </label>
              <label>
                자료 담당 역할
                <input
                  value={ownerRole}
                  disabled={unavailable}
                  maxLength={200}
                  onChange={(event) => setOwnerRole(event.target.value)}
                />
              </label>
              <ScreenAction
                unavailable={unavailable || !firstCheck || !ownerRole.trim()}
                unavailableReason={
                  unavailable
                    ? storeReason
                    : !firstCheck
                      ? '첫 확인 시점을 입력하세요.'
                      : '확인 담당 역할을 입력하세요.'
                }
                onClick={() =>
                  void store?.save({ kind: 'measurement-plan', data: { firstCheck, ownerRole } })
                }
              >
                측정 계획 저장
              </ScreenAction>
              {plan?.command.kind === 'measurement-plan' && (
                <p>
                  저장된 측정 계획: {plan.command.data.firstCheck} · {plan.command.data.ownerRole}
                </p>
              )}
            </div>
          </ScreenPanel>
        </div>
        <ScreenPanel title="자료 미리보기·확정·정정">
          <div className={styles.form}>
            <label>
              자료 종류
              <select
                value={kind}
                onChange={(event) => {
                  setKind(event.target.value as typeof kind)
                  setCorrection(null)
                  invalidate()
                }}
              >
                <option value="billing">청구 · 부분 API 비용</option>
                <option value="labor">공수 · 시간</option>
                <option value="quality">품질 비율</option>
              </select>
            </label>
            <ScreenAction
              onClick={() => {
                setText(onLoadFixture?.(kind) ?? '')
                invalidate()
              }}
            >
              {names[kind]} 예시 불러오기
            </ScreenAction>
            <label>
              CSV 입력
              <textarea
                value={text}
                maxLength={100000}
                onChange={(event) => {
                  setText(event.target.value)
                  invalidate()
                }}
                placeholder="sourceRecordKey,value"
              />
            </label>
            <label>
              확정·정정 이유
              <textarea
                value={reason}
                maxLength={1000}
                onChange={(event) => setReason(event.target.value)}
              />
            </label>
            {head && (
              <ScreenAction
                onClick={() => {
                  setCorrection(head.id)
                  setText(head.command.kind === 'actuals' ? head.command.data.sourceText : '')
                  invalidate()
                }}
              >
                현재 자료 정정 시작
              </ScreenAction>
            )}
            {correction && <p>정정 대상: {correction} · 이전 고정 개정은 유지합니다.</p>}
            <div className={styles.actions}>
              <ScreenAction
                unavailable={!text.trim() || !onPreview}
                unavailableReason={
                  !onPreview
                    ? '자료 미리보기 기능이 연결되지 않았습니다.'
                    : '미리보기할 자료를 입력하세요.'
                }
                onClick={() => {
                  try {
                    setPreview(onPreview!(kind, text))
                    setConfirming(false)
                    setInputError('')
                  } catch {
                    setInputError('입력 내용을 확인해 주세요. 현재 입력은 유지됩니다.')
                  }
                }}
              >
                자료 미리보기
              </ScreenAction>
              <ScreenAction
                onClick={() => {
                  setCorrection(null)
                  invalidate()
                }}
              >
                미리보기 취소 · 입력 유지
              </ScreenAction>
            </div>
            {inputError && <p role="alert">{inputError}</p>}
          </div>
          {preview && (
            <section aria-label="자료 미리보기">
              <h3>
                {preview.fixtureId} · {preview.period} · {amount(preview.total)}
                {preview.unit}
              </h3>
              <p>미리보기는 저장·확정되지 않았습니다.</p>
              {preview.errors.length > 0 ? (
                <ul role="alert">
                  {preview.errors.map((error, index) => (
                    <li key={index}>
                      {error.row}행: {error.message}
                    </li>
                  ))}
                </ul>
              ) : (
                <ScreenTable label="입력 검증 행" headings={['원천 키', '값', '자료 근거']}>
                  {preview.rows.map((row) => (
                    <tr key={row.sourceRecordKey}>
                      <th scope="row">{row.sourceRecordKey}</th>
                      <td>
                        {amount(row.value)}
                        {preview.unit}
                      </td>
                      <td>예시 입력 · 10월 부분 범위</td>
                    </tr>
                  ))}
                </ScreenTable>
              )}
              <ScreenAction
                unavailable={
                  unavailable ||
                  preview.errors.length > 0 ||
                  !reason.trim() ||
                  (!!head && !correction)
                }
                unavailableReason={
                  unavailable
                    ? storeReason
                    : preview.errors.length > 0
                      ? '자료의 입력 오류를 먼저 수정하세요.'
                      : !reason.trim()
                        ? '확정 또는 정정 이유를 입력하세요.'
                        : '현재 자료 정정 시작을 선택하세요.'
                }
                onClick={() => setConfirming(true)}
              >
                자료 {correction ? '정정' : '확정'} 확인
              </ScreenAction>
              {head && !correction && (
                <p>기존 자료가 있습니다. 현재 자료 정정 시작을 선택해 주세요.</p>
              )}
            </section>
          )}
          {confirming && preview && (
            <ScreenDialog
              open={confirming}
              title="자료 저장 확인"
              onCancel={() => setConfirming(false)}
            >
              <div>
                <strong>
                  이 브라우저에 자료를 {correction ? '새 정정 개정으로' : '확정 기록으로'}{' '}
                  저장합니다.
                </strong>
                <p>서버 확정·실측·투자 승인·재무 확인이 아닙니다.</p>
                <div className={styles.actions}>
                  <ScreenAction
                    unavailable={unavailable}
                    unavailableReason={storeReason}
                    onClick={() =>
                      void (async () => {
                        if (
                          await store?.save({
                            kind: 'actuals',
                            data: preview,
                            supersedesId: correction,
                            reason,
                          })
                        ) {
                          setConfirming(false)
                          setPreview(null)
                          setCorrection(null)
                        }
                      })()
                    }
                  >
                    자료 {correction ? '정정' : '확정'} 저장
                  </ScreenAction>
                  <ScreenAction onClick={() => setConfirming(false)}>저장 취소</ScreenAction>
                </div>
              </div>
            </ScreenDialog>
          )}
        </ScreenPanel>
        <ScreenPanel title="등록된 실적 자료">
          {actuals.length === 0 ? (
            <p>아직 확정한 자료가 없습니다. 미입수는 0이 아닙니다.</p>
          ) : (
            <ScreenTable label="자료 개정 이력" headings={['개정', '종류·기간', '값', '정정 관계']}>
              {actuals.map(
                (doc, index) =>
                  doc.command.kind === 'actuals' && (
                    <tr key={doc.id}>
                      <th scope="row">
                        {index + 1} · {doc.id}
                      </th>
                      <td>
                        {doc.command.data.measurementKind} · {doc.command.data.period}
                      </td>
                      <td>
                        {amount(doc.command.data.total)}
                        {doc.command.data.unit}
                      </td>
                      <td>
                        {doc.command.supersedesId
                          ? `정정: ${doc.command.supersedesId}`
                          : '최초 확정'}{' '}
                        · {doc.command.reason}
                      </td>
                    </tr>
                  ),
              )}
            </ScreenTable>
          )}
        </ScreenPanel>
        <ScreenPanel title="후속 검토">
          <ScreenNotice title="후속 기록과 새 평가를 구분합니다">
            정정 뒤에도 이전 고정 투자안과 선택 기록을 덮어쓰지 않습니다.
          </ScreenNotice>
          <div className={styles.actions}>
            <ScreenAction
              unavailable={unavailable || !head || !reason.trim()}
              unavailableReason={
                unavailable
                  ? storeReason
                  : !head
                    ? '정정할 현재 자료를 먼저 확인하세요.'
                    : '정정 이유를 입력하세요.'
              }
              onClick={() => {
                if (head)
                  void store?.save({
                    kind: 'follow-up',
                    data: { sourceDocumentId: head.id, reason },
                  })
              }}
            >
              후속 검토 기록
            </ScreenAction>
            <ScreenLink href={paths.portfolio}>새 편집 평가 열기</ScreenLink>
            <ScreenLink href={paths.review}>이전 고정 검토 보기</ScreenLink>
          </div>
          <p>후속 기록 {followups.length}건 · 실제 실행·성과 확인 아님</p>
        </ScreenPanel>
      </div>
    </div>
  )
}
