'use client'
import Link from 'next/link'
import { useId, useState } from 'react'
import type { ChangeSetDetailDto } from '@/application/platform/dtos/catalog-management'
import { tierLabel } from '@/presentation/view-models/format'
import { platformScreenError } from '@/presentation/platform/platform-error'
import {
  changeRateLabel,
  changeSetStateLabel,
  isThroughputChange,
  dateTimeLabel,
  groupDigits,
  issueLabel,
  priceLabel,
  validationLabel,
  warningKey,
} from '@/presentation/view-models/catalog-management'
import { SideDrawer } from '../side-drawer'
import { ConfirmDialog } from './confirm-dialog'
import { PlatformTable } from './platform-table'
import projectStyles from './platform-projects.module.css'
import styles from './catalog-management.module.css'

export interface ChangeSetDetailProps {
  readonly changeSet: ChangeSetDetailDto
  readonly canEdit: boolean
  readonly canPublish: boolean
  readonly evidenceHref: (evidenceId: string) => string
  readonly onValidate: () => Promise<void>
  readonly onSubmit: () => Promise<void>
  readonly onApprove: (input: {
    readonly acknowledgedWarnings: readonly string[]
    readonly comment: string
  }) => Promise<void>
  readonly onReject: (reason: string) => Promise<void>
  readonly onPublish: () => Promise<{ readonly releaseId: string }>
  readonly onReload: () => void
  /** 목록 화면으로 돌아가는 주소다. */
  readonly backHref?: string
}

type Action = 'validate' | 'submit' | 'approve' | 'reject' | 'publish'

const ACTION_LABELS: Readonly<Record<Action, string>> = {
  validate: '검증 실행',
  submit: '검토 요청',
  approve: '승인',
  reject: '반려',
  publish: '발행',
}

/** 다른 요청이 먼저 변경 세트나 현재 버전을 바꾸었을 때의 오류 코드와 안내다. */
const CONFLICT_MESSAGES: Readonly<Record<string, string>> = {
  REVISION_CONFLICT:
    '다른 사용자가 변경 세트를 먼저 수정했다. 최신 내용을 불러와 변경 내용과 검증 결과를 다시 확인한다.',
  VALIDATION_STALE:
    '작성 내용이 바뀌어 이전 검증 결과를 사용할 수 없다. 최신 내용을 불러와 다시 검증한다.',
  BASE_RELEASE_CHANGED:
    '다른 가격 버전이 먼저 발행되었다. 현재 버전을 기반으로 변경 세트를 다시 만들어야 발행할 수 있다.',
  APPROVAL_REVOKED:
    '승인자의 가격 게시 역할이 회수되어 이 승인으로 발행할 수 없다. 다시 검토를 요청하고 승인을 받는다.',
  INVALID_CHANGE_SET_TRANSITION:
    '변경 세트의 상태가 이미 바뀌었다. 최신 내용을 불러와 현재 상태를 확인한다.',
}

/** 변경 세트의 전후 가격·검증·영향과 검증·검토 요청·승인·반려·발행 동작을 제공한다. */
export function ChangeSetDetail({
  changeSet,
  canEdit,
  canPublish,
  evidenceHref,
  onValidate,
  onSubmit,
  onApprove,
  onReject,
  onPublish,
  onReload,
  backHref,
}: ChangeSetDetailProps) {
  const [pending, setPending] = useState<Action | null>(null)
  const [error, setError] = useState<{ code: string; message: string } | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [dialog, setDialog] = useState<'approve' | 'reject' | 'publish' | null>(null)
  const revision = changeSet.revision
  // 변경 세트 범위의 현재 발행 버전이 기반 버전과 다르면, 발행 충돌을 미리 알린다.
  const currentReleaseId = changeSet.currentReleaseId
  const validation = revision.validation
  const blocking = validation?.issues.filter((issue) => issue.severity === 'blocking') ?? []
  const warnings = validation?.issues.filter((issue) => issue.severity === 'warning') ?? []
  const stale = validation === null && revision.revisionNumber > 1
  const baseChanged = currentReleaseId !== null && changeSet.baseReleaseId !== currentReleaseId

  async function run(action: Action, task: () => Promise<string | null>) {
    if (pending !== null) return
    setPending(action)
    setError(null)
    setNotice(null)
    try {
      const message = await task()
      setNotice(message)
      setDialog(null)
    } catch (cause) {
      const failure = platformScreenError(cause)
      setError(failure)
      // 충돌은 창 안에서 해결할 수 없으므로, 창을 닫고 최신 내용 불러오기를 안내한다.
      if (action === 'publish' || failure.code in CONFLICT_MESSAGES) setDialog(null)
    } finally {
      setPending(null)
    }
  }

  const submitBlocker =
    changeSet.status !== 'draft'
      ? null
      : validation === null
        ? '검증을 먼저 실행해야 검토를 요청할 수 있다.'
        : validation.blockingCount > 0
          ? `차단 문제 ${validation.blockingCount}개를 해결한 뒤 검토를 요청할 수 있다.`
          : null
  const conflict = error === null ? null : (CONFLICT_MESSAGES[error.code] ?? null)

  return (
    <div className={projectStyles.page}>
      <header className={projectStyles.header}>
        <div>
          {backHref === undefined ? null : <Link href={backHref}>가격 관리로 돌아가기</Link>}
          <h1>가격 변경 세트</h1>
          <p>{changeSet.note ?? '변경 전후 가격과 검증 결과를 확인하고, 검토·승인·발행한다.'}</p>
        </div>
      </header>
      <div className={styles.detail}>
        <aside className={styles.aside} aria-label="변경 세트 정보">
          <dl className={styles.facts}>
            <dt>대상</dt>
            <dd>{changeSet.scope.kind === 'public' ? '공개 가격' : '조직 계약 단가'}</dd>
            <dt>상태</dt>
            <dd>
              {changeSetStateLabel({
                id: changeSet.id,
                status: changeSet.status,
                blockingCount: validation?.blockingCount ?? null,
                updatedAt: changeSet.updatedAt,
              })}
            </dd>
            <dt>기반 버전</dt>
            <dd>
              <code>{changeSet.baseReleaseId}</code>
            </dd>
            <dt>개정</dt>
            <dd>{revision.revisionNumber}번째 개정</dd>
            <dt>변경 수</dt>
            <dd>{revision.changeCount}개</dd>
            <dt>검증</dt>
            <dd>
              {validationLabel(validation?.blockingCount ?? null, validation?.warningCount ?? null)}
            </dd>
            <dt>갱신 시각</dt>
            <dd>{dateTimeLabel(changeSet.updatedAt)}</dd>
          </dl>
          <section aria-labelledby="change-set-actions" className={styles.actions}>
            <h2 id="change-set-actions">검토 작업</h2>
            {stale ? (
              <p role="status">
                작성 내용이 바뀌어 이전 검증·승인을 사용할 수 없다. 검증을 다시 실행한다.
              </p>
            ) : null}
            {changeSet.status === 'draft' && canEdit ? (
              <>
                <button
                  type="button"
                  disabled={pending !== null}
                  onClick={() =>
                    void run('validate', async () => {
                      await onValidate()
                      return '검증을 완료했다.'
                    })
                  }
                >
                  {pending === 'validate' ? '검증하는 중' : ACTION_LABELS.validate}
                </button>
                <button
                  type="button"
                  disabled={pending !== null || submitBlocker !== null}
                  aria-describedby={submitBlocker === null ? undefined : 'submit-blocker'}
                  onClick={() =>
                    void run('submit', async () => {
                      await onSubmit()
                      return '검토를 요청했다.'
                    })
                  }
                >
                  {ACTION_LABELS.submit}
                </button>
                {submitBlocker !== null ? <p id="submit-blocker">{submitBlocker}</p> : null}
              </>
            ) : null}
            {changeSet.status === 'in_review' ? (
              canPublish ? (
                <>
                  <button
                    type="button"
                    disabled={pending !== null}
                    onClick={() => setDialog('approve')}
                  >
                    {ACTION_LABELS.approve}
                  </button>
                  <button
                    type="button"
                    disabled={pending !== null}
                    onClick={() => setDialog('reject')}
                  >
                    {ACTION_LABELS.reject}
                  </button>
                </>
              ) : (
                <p>승인과 반려는 가격 게시 역할이 있는 사용자가 수행한다.</p>
              )
            ) : null}
            {changeSet.status === 'approved' ? (
              canPublish ? (
                <>
                  <button
                    type="button"
                    disabled={pending !== null}
                    onClick={() => setDialog('publish')}
                  >
                    {ACTION_LABELS.publish}
                  </button>
                  {baseChanged ? (
                    <p>
                      기반 버전 이후 다른 버전이 발행되었다. 발행하면 현재 버전 충돌로 거부될 수
                      있다.
                    </p>
                  ) : null}
                </>
              ) : (
                <p>발행은 가격 게시 역할이 있는 사용자가 수행한다.</p>
              )
            ) : null}
            {changeSet.status === 'rejected' ? (
              <p>반려된 변경 세트다. 내용을 고쳐 새 변경 세트를 만든다.</p>
            ) : null}
            {changeSet.status === 'published' ? <p>발행을 완료한 변경 세트다.</p> : null}
            {pending !== null && pending !== 'validate' ? (
              <p role="status">요청을 처리하는 중이다.</p>
            ) : null}
            {notice !== null ? <p role="status">{notice}</p> : null}
            {error !== null ? <p role="alert">{conflict ?? error.message}</p> : null}
            {conflict !== null ? (
              <button type="button" onClick={onReload}>
                최신 내용 불러오기
              </button>
            ) : null}
          </section>
        </aside>
        <div className={styles.body}>
          <ChangesTable changeSet={changeSet} evidenceHref={evidenceHref} />
          <ThroughputChangesTable changeSet={changeSet} evidenceHref={evidenceHref} />
          <section className={projectStyles.panel} aria-labelledby="change-set-validation">
            <h2 id="change-set-validation">검증 결과</h2>
            {validation === null ? (
              <p>아직 검증하지 않았다. 검증을 실행하면 차단 문제와 경고를 표시한다.</p>
            ) : (
              <>
                <IssueList title="차단 문제" issues={blocking} empty="차단 문제가 없다." />
                <IssueList title="경고" issues={warnings} empty="확인할 경고가 없다." />
              </>
            )}
          </section>
          <ImpactPanel impact={validation?.impact ?? null} validated={validation !== null} />
        </div>
      </div>
      {dialog === 'approve' && validation !== null ? (
        <ApproveDrawer
          revisionNumber={revision.revisionNumber}
          warnings={warnings}
          pending={pending === 'approve'}
          error={error?.message ?? null}
          onClose={() => setDialog(null)}
          onApprove={(input) =>
            void run('approve', async () => {
              await onApprove(input)
              return '변경 세트를 승인했다.'
            })
          }
        />
      ) : null}
      {dialog === 'reject' ? (
        <RejectDrawer
          pending={pending === 'reject'}
          error={error?.message ?? null}
          onClose={() => setDialog(null)}
          onReject={(reason) =>
            void run('reject', async () => {
              await onReject(reason)
              return '변경 세트를 반려했다.'
            })
          }
        />
      ) : null}
      {dialog === 'publish' ? (
        <ConfirmDialog
          title="가격 버전 발행"
          message={`${revision.revisionNumber}번째 개정의 변경 ${revision.changeCount}개를 새 가격 버전으로 발행한다. 기반 버전은 ${changeSet.baseReleaseId}이고, 현재 버전은 ${currentReleaseId ?? '없음'}이다. ${baseChanged ? '두 버전이 달라 발행이 거부될 수 있다.' : '발행하면 이 범위의 현재 버전이 새 버전으로 바뀐다.'}`}
          confirmLabel="발행"
          pending={pending === 'publish'}
          onCancel={() => setDialog(null)}
          onConfirm={() =>
            void run('publish', async () => {
              const result = await onPublish()
              return `새 가격 버전 ${result.releaseId}을 발행했다.`
            })
          }
        />
      ) : null}
    </div>
  )
}

function ChangesTable({
  changeSet,
  evidenceHref,
}: {
  readonly changeSet: ChangeSetDetailDto
  readonly evidenceHref: (evidenceId: string) => string
}) {
  const items = changeSet.revision.validation?.items ?? null
  const priceChanges = changeSet.changes
    .filter((change) => change.action === 'upsert' || change.action === 'remove')
    .filter((change) => !isThroughputChange(change))
  const definitions = changeSet.changes.filter(
    (change) => change.action === 'upsert_model' || change.action === 'upsert_api_option',
  )
  const byKey = new Map(priceChanges.map((change) => [change.logicalKey, change]))
  const rows =
    items ??
    priceChanges.map((change) => ({
      logicalKey: change.logicalKey,
      action: change.action === 'remove' ? ('removed' as const) : ('changed' as const),
      before: null,
      after:
        change.action === 'remove'
          ? null
          : {
              rate: change.price.rate,
              unitQuantity: change.price.unitQuantity,
              currency: change.price.currency,
              dimension: change.price.dimension,
            },
      changeRate: null,
    }))
  const visible = rows.filter((row) => row.action !== 'unchanged')
  return (
    <section className={styles.tableSection} aria-labelledby="change-set-changes">
      <h2 id="change-set-changes">변경 전후 가격</h2>
      {definitions.length === 0 ? null : (
        <div>
          <h3>모델·공급 경로 변경</h3>
          <ul>
            {definitions.map((change) => (
              <li key={change.logicalKey}>
                {change.action === 'upsert_model'
                  ? `${change.model.name} · ${change.model.company} · ${tierLabel(change.model.qualityTier)}`
                  : `${change.option.name} · ${change.option.provider} · ${change.option.modelId}`}
                {' · '}
                {change.evidenceIds.map((id, index) => (
                  <a key={id} href={evidenceHref(id)} download>
                    원문 {index + 1}
                  </a>
                ))}
                {change.action === 'upsert_model' && change.providerMappings !== undefined ? (
                  <ul aria-label={`${change.model.name}의 외부 대응`}>
                    {change.providerMappings.map((mapping) => (
                      <li
                        key={JSON.stringify([
                          mapping.sourceId,
                          mapping.providerModelId,
                          mapping.channel,
                          mapping.region,
                        ])}
                      >
                        {`${mapping.providerModelId} · ${mapping.channel} · ${mapping.region ?? '지역 구분 없음'}`}
                        {' · '}
                        {mapping.evidenceIds.map((id, index) => (
                          <a key={id} href={evidenceHref(id)} download>
                            원문 {index + 1}
                          </a>
                        ))}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      )}
      {items === null ? <p>검증 전이므로 변경 전 가격과 변경률은 검증 뒤 표시한다.</p> : null}
      <PlatformTable label="변경 전후 가격">
        <thead>
          <tr>
            <th>가격 항목</th>
            <th>변경</th>
            <th>변경 전</th>
            <th>변경 후</th>
            <th>변경률</th>
            <th>채널·리전·적용일</th>
            <th>원문 근거</th>
          </tr>
        </thead>
        <tbody>
          {visible.map((row) => {
            const change = byKey.get(row.logicalKey)
            const price = change?.action === 'upsert' ? change.price : null
            return (
              <tr key={row.logicalKey}>
                <td>
                  <code>{row.logicalKey}</code>
                </td>
                <td>{ACTION_TEXT[row.action]}</td>
                <td>{priceLabel(row.before)}</td>
                <td>{priceLabel(row.after)}</td>
                <td>{changeRateLabel(row.changeRate)}</td>
                <td>
                  {price === null
                    ? change?.action === 'remove'
                      ? `제외 사유: ${change.reason}`
                      : '-'
                    : [
                        price.channel,
                        price.region ?? '리전 구분 없음',
                        price.effectiveFrom === null || price.effectiveDateStatus === 'unknown'
                          ? '적용일 미확인'
                          : `${price.effectiveFrom}부터`,
                      ].join(', ')}
                </td>
                <td>
                  {price === null || price.evidenceIds.length === 0
                    ? '-'
                    : price.evidenceIds.map((id, index) => (
                        <a key={id} href={evidenceHref(id)} download>
                          원문 {index + 1}
                        </a>
                      ))}
                </td>
              </tr>
            )
          })}
        </tbody>
      </PlatformTable>
    </section>
  )
}

/** 성능 곡선 변경이다(2C 5-5). 곡선 ID, 측정점 수, 측정한 최대 응답 속도, 원문 근거를 표시한다. */
function ThroughputChangesTable({
  changeSet,
  evidenceHref,
}: {
  readonly changeSet: ChangeSetDetailDto
  readonly evidenceHref: (evidenceId: string) => string
}) {
  const changes = changeSet.changes.filter(isThroughputChange)
  if (changes.length === 0) return null
  const items = new Map(
    (changeSet.revision.validation?.throughputItems ?? []).map((item) => [item.logicalKey, item]),
  )
  const summary = (value: { readonly points: number; readonly maxInteractivity: string } | null) =>
    value === null ? '-' : `측정점 ${value.points}개, 최대 응답 속도 ${value.maxInteractivity}`
  return (
    <section className={styles.tableSection} aria-labelledby="change-set-throughput">
      <h2 id="change-set-throughput">성능 곡선 변경</h2>
      <p>처리량은 GPU 1개의 초당 토큰(입력·출력 합계), 응답 속도는 평균 사용자당 초당 토큰이다.</p>
      <PlatformTable label="성능 곡선 변경">
        <thead>
          <tr>
            <th>성능 곡선</th>
            <th>변경</th>
            <th>변경 전</th>
            <th>변경 후</th>
            <th>원문 근거</th>
          </tr>
        </thead>
        <tbody>
          {changes.map((change) => {
            const item = items.get(change.logicalKey)
            const curve = change.action === 'upsert_throughput' ? change.curve : null
            return (
              <tr key={change.logicalKey}>
                <td>
                  <code>{change.logicalKey}</code>
                </td>
                <td>
                  {item === undefined
                    ? change.action === 'remove'
                      ? ACTION_TEXT.removed
                      : '검증 전'
                    : ACTION_TEXT[item.action]}
                </td>
                <td>{summary(item?.before ?? null)}</td>
                <td>
                  {item === undefined
                    ? curve === null
                      ? `제외 사유: ${change.action === 'remove' ? change.reason : ''}`
                      : summary({
                          points: curve.points.length,
                          maxInteractivity: curve.points.at(-1)?.interactivity ?? '0',
                        })
                    : summary(item.after)}
                </td>
                <td>
                  {curve === null
                    ? '-'
                    : curve.evidenceIds.map((id, index) => (
                        <a key={id} href={evidenceHref(id)} download>
                          원문 {index + 1}
                        </a>
                      ))}
                </td>
              </tr>
            )
          })}
        </tbody>
      </PlatformTable>
    </section>
  )
}

/** 미산정 금액은 0으로 바꾸지 않고, '미산정'으로 표시한다. */
function amountText(currency: string, value: string | null): string {
  return value === null ? '미산정' : `${currency} ${groupDigits(value)}`
}

const ACTION_TEXT = {
  added: '추가',
  changed: '변경',
  removed: '제외',
  unchanged: '유지',
} as const

function IssueList({
  title,
  issues,
  empty,
}: {
  readonly title: string
  readonly issues: readonly { code: string; logicalKey: string | null; detail?: string }[]
  readonly empty: string
}) {
  return (
    <div>
      <h3>
        {title} {issues.length}개
      </h3>
      {issues.length === 0 ? (
        <p>{empty}</p>
      ) : (
        <ul className={styles.issues}>
          {issues.map((issue) => (
            <li key={warningKey(issue)}>
              {issueLabel(issue.code)}
              {issue.logicalKey === null ? ' (전체 변경)' : ` (${issue.logicalKey})`}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function ImpactPanel({
  impact,
  validated,
}: {
  readonly impact: NonNullable<ChangeSetDetailDto['revision']['validation']>['impact']
  readonly validated: boolean
}) {
  return (
    <section className={projectStyles.panel} aria-labelledby="change-set-impact">
      <h2 id="change-set-impact">대표 시나리오 영향</h2>
      {!validated ? (
        <p>검증을 실행하면 대표 시나리오의 변경 전후 누적 비용을 표시한다.</p>
      ) : impact === null ? (
        <p>영향을 계산하지 못했다. 검증 결과의 차단 문제를 확인한다.</p>
      ) : (
        <>
          {!impact.complete ? (
            <p>
              변경 {impact.uncoveredLogicalKeys.length}개는 대표 시나리오 금액에 반영되지 않는다.
              가격 목록에는 발행된다.
            </p>
          ) : null}
          <PlatformTable label="대표 시나리오 영향">
            <thead>
              <tr>
                <th>시나리오</th>
                <th>변경 전</th>
                <th>변경 후</th>
              </tr>
            </thead>
            <tbody>
              {impact.scenarios.map((scenario) => (
                <tr key={scenario.id}>
                  <td>{scenario.label}</td>
                  <td>{amountText(scenario.currency, scenario.before)}</td>
                  <td>{amountText(scenario.currency, scenario.after)}</td>
                </tr>
              ))}
            </tbody>
          </PlatformTable>
        </>
      )}
    </section>
  )
}

function ApproveDrawer({
  revisionNumber,
  warnings,
  pending,
  error,
  onClose,
  onApprove,
}: {
  readonly revisionNumber: number
  readonly warnings: readonly { code: string; logicalKey: string | null }[]
  readonly pending: boolean
  readonly error: string | null
  readonly onClose: () => void
  readonly onApprove: (input: {
    readonly acknowledgedWarnings: readonly string[]
    readonly comment: string
  }) => void
}) {
  const commentId = useId()
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set())
  const [comment, setComment] = useState('')
  const keys = warnings.map(warningKey)
  const complete = keys.every((key) => checked.has(key))
  return (
    <SideDrawer
      title="변경 세트 승인"
      onClose={() => {
        if (!pending) onClose()
      }}
    >
      <form
        className={projectStyles.form}
        onSubmit={(event) => {
          event.preventDefault()
          if (!complete || pending) return
          onApprove({ acknowledgedWarnings: keys, comment: comment.trim() })
        }}
      >
        <p>{revisionNumber}번째 개정을 승인한다. 승인 뒤 내용이 바뀌면 다시 승인해야 한다.</p>
        {warnings.length === 0 ? (
          <p>확인할 경고가 없다.</p>
        ) : (
          <fieldset>
            <legend>경고 {warnings.length}개를 모두 확인해야 승인할 수 있다.</legend>
            {warnings.map((warning) => {
              const key = warningKey(warning)
              return (
                <label key={key}>
                  <input
                    type="checkbox"
                    checked={checked.has(key)}
                    disabled={pending}
                    onChange={(event) => {
                      const next = new Set(checked)
                      if (event.target.checked) next.add(key)
                      else next.delete(key)
                      setChecked(next)
                    }}
                  />
                  {issueLabel(warning.code)}
                  {warning.logicalKey === null ? ' (전체 변경)' : ` (${warning.logicalKey})`}
                </label>
              )
            })}
          </fieldset>
        )}
        <label htmlFor={commentId}>승인 의견(선택)</label>
        <textarea
          id={commentId}
          maxLength={500}
          rows={3}
          value={comment}
          disabled={pending}
          onChange={(event) => setComment(event.target.value)}
        />
        {error !== null ? <p role="alert">{error}</p> : null}
        <button type="submit" disabled={!complete || pending}>
          {pending ? '처리 중' : '승인하기'}
        </button>
      </form>
    </SideDrawer>
  )
}

function RejectDrawer({
  pending,
  error,
  onClose,
  onReject,
}: {
  readonly pending: boolean
  readonly error: string | null
  readonly onClose: () => void
  readonly onReject: (reason: string) => void
}) {
  const reasonId = useId()
  const [reason, setReason] = useState('')
  return (
    <SideDrawer
      title="변경 세트 반려"
      onClose={() => {
        if (!pending) onClose()
      }}
    >
      <form
        className={projectStyles.form}
        onSubmit={(event) => {
          event.preventDefault()
          if (reason.trim() === '' || pending) return
          onReject(reason.trim())
        }}
      >
        <p>반려하면 이 변경 세트는 발행할 수 없다. 반려 사유는 감사 기록에 남는다.</p>
        <label htmlFor={reasonId}>반려 사유</label>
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
        <button type="submit" disabled={reason.trim() === '' || pending}>
          {pending ? '처리 중' : '반려하기'}
        </button>
      </form>
    </SideDrawer>
  )
}
