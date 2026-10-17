'use client'
import { usePresentationNavigation } from '@/presentation/enterprise/presentation-navigation-context'

import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import type { StoredSupplyChainEvaluation } from '@/application/enterprise/dtos/supply-chain-evaluation'
import type { FixedDecisionReviewBasis } from '@/application/enterprise/dtos/fixed-decision-review-basis'
import type {
  CreateDecisionReviewInput,
  TransitionDecisionReviewInput,
  AssignDecisionReviewInput,
  DecisionReviewRequestDto,
  DecisionReviewRequestList,
  DecisionReviewRequestView,
} from '@/application/enterprise/dtos/decision-review-request'
import { DecisionReviewApiClient } from '@/infrastructure/api-client/decision-review-api-client'
import {
  PlatformApiClient,
  PlatformApiError,
} from '@/infrastructure/api-client/platform-api-client'
import { platformScreenError } from '@/presentation/platform/platform-error'
import {
  ScreenAction,
  ScreenNotice,
  ScreenPanel,
} from '@/presentation/enterprise/screen-primitives'
import editor from '@/presentation/enterprise/enterprise-editor.module.css'
import styles from '@/presentation/enterprise/screens.module.css'

interface Props {
  readonly api: PlatformApiClient
  readonly view: FixedDecisionReviewBasis | StoredSupplyChainEvaluation
  readonly identityKey: string
  readonly onDenied: (error: unknown) => void
}
type Command =
  | { kind: 'create'; input: CreateDecisionReviewInput; key: string }
  | { kind: 'transition'; input: TransitionDecisionReviewInput; key: string }
  | { kind: 'assign'; input: AssignDecisionReviewInput; key: string }
const labels = {
  draft: '초안',
  submitted: '검토 제출',
  changes_requested: '수정 요청',
  reviewed: '검토 완료',
  rejected: '검토 기각',
  withdrawn: '철회',
  superseded: '새 요청으로 대체',
} as const
const reviewContext = (view: Props['view']) =>
  'document' in view
    ? {
        organizationId: view.organizationId,
        dataMode: view.dataMode,
        caseId: view.document.result.context.caseId,
        caseRevisionId: view.caseRevisionId,
        evaluationRunId: view.id,
      }
    : view.context
const reviewFingerprint = (view: Props['view']) =>
  'document' in view ? view.document.fingerprint : view.basis.fingerprint
export function DecisionWorkspaceReviewRequests(props: Props) {
  const c = reviewContext(props.view)
  return (
    <ReviewPanel
      key={`${'document' in props.view ? 'token-supply-chain/1' : 'legacy'}:${props.identityKey}:${c.organizationId}:${c.dataMode}:${c.caseId}:${c.evaluationRunId}:${reviewFingerprint(props.view)}`}
      {...props}
    />
  )
}
function ReviewPanel({ api, view, onDenied }: Props) {
  const presentation = usePresentationNavigation()
  const client = useMemo(() => new DecisionReviewApiClient(api), [api])
  const c = reviewContext(view)
  const contractVersion = 'document' in view ? ('token-supply-chain/1' as const) : undefined
  const namespace = contractVersion ? { contractVersion } : {}
  const [list, setList] = useState<DecisionReviewRequestList | null>(null)
  const [detail, setDetail] = useState<DecisionReviewRequestView | null>(null)
  const [reason, setReason] = useState('')
  const [assignee, setAssignee] = useState('')
  const [role, setRole] = useState<'editor' | 'admin'>('editor')
  const [previous, setPrevious] = useState('')
  const [busy, setBusy] = useState(false)
  const [blocked, setBlocked] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const [message, setMessage] = useState('')
  const pending = useRef<Command | null>(null)
  const request = useRef<AbortController | null>(null)
  const alive = useRef(true)
  const checkItem = (item: DecisionReviewRequestDto, expected?: DecisionReviewRequestDto) => {
    if (
      item.organizationId !== c.organizationId ||
      item.dataMode !== c.dataMode ||
      item.caseId !== c.caseId ||
      item.reviewedMeans !== 'review_only' ||
      (item.evaluationRunId === c.evaluationRunId &&
        (item.evaluationContractVersion !== contractVersion ||
          item.evaluationFingerprint !== reviewFingerprint(view) ||
          item.caseRevisionId !== c.caseRevisionId)) ||
      (expected &&
        (item.requestId !== expected.requestId ||
          item.evaluationRunId !== expected.evaluationRunId ||
          item.evaluationContractVersion !== expected.evaluationContractVersion ||
          item.evaluationFingerprint !== expected.evaluationFingerprint ||
          item.caseRevisionId !== expected.caseRevisionId))
    )
      throw new Error('검토 요청의 고정 근거가 변경되었습니다.')
  }
  const redact = (error: unknown) => {
    setList(null)
    setDetail(null)
    setReason('')
    setAssignee('')
    setPrevious('')
    pending.current = null
    setUncertain(false)
    setBlocked(true)
    onDenied(error)
  }
  const fail = (error: unknown, writing: boolean) => {
    if (
      !writing ||
      (error instanceof PlatformApiError &&
        ([401, 403, 404].includes(error.status) ||
          (contractVersion === 'token-supply-chain/1' &&
            error.code === 'UNSUPPORTED_SCHEMA_VERSION')))
    ) {
      redact(error)
      setMessage('검토 자료와 초안을 지웠습니다. 현재 권한과 고정 근거를 다시 확인하세요.')
    } else if (!(error instanceof PlatformApiError) || error.status >= 500) {
      setUncertain(true)
      setMessage('저장 결과가 미확정입니다. 같은 요청을 다시 보내 결과를 확인하세요.')
    } else {
      pending.current = null
      setUncertain(false)
      setBlocked(true)
      setMessage(
        error.status === 409
          ? '검토 요청이 변경되었습니다. 초안을 보존했습니다. 목록과 상세를 다시 조회한 뒤 진행하세요.'
          : platformScreenError(error).message,
      )
    }
  }
  const load = async (
    controller: AbortController,
    selected: DecisionReviewRequestDto | null = detail?.item ?? null,
  ) => {
    const value = await client.list(
      c,
      c.caseId,
      c.evaluationRunId,
      controller.signal,
      contractVersion,
    )
    controller.signal.throwIfAborted()
    if (
      value.organizationId !== c.organizationId ||
      value.dataMode !== c.dataMode ||
      value.caseId !== c.caseId ||
      value.evaluationRunId !== c.evaluationRunId ||
      value.evaluationFingerprint !== reviewFingerprint(view) ||
      value.caseRevisionId !== c.caseRevisionId ||
      value.evaluationContractVersion !== contractVersion ||
      value.reviewedMeans !== 'review_only'
    )
      throw new Error('검토 목록의 고정 근거가 변경되었습니다.')
    value.items.forEach((item) => checkItem(item))
    let opened: DecisionReviewRequestView | null = null
    if (selected) {
      opened = await client.read(
        c,
        c.caseId,
        selected.requestId,
        controller.signal,
        selected.evaluationContractVersion,
      )
      controller.signal.throwIfAborted()
      checkItem(opened.item, selected)
    }
    if (!alive.current) return
    const changed = !!(opened && selected && opened.item.revisionId !== selected.revisionId)
    setList(value)
    setDetail(opened)
    setBlocked(changed)
    if (changed)
      setMessage(
        '저장 직후 검토 요청이 다시 변경되었습니다. 초안을 보존했습니다. 최신 상태를 다시 조회하세요.',
      )
    return changed
  }
  const reload = async () => {
    if (request.current || pending.current) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    try {
      await load(controller)
      if (!controller.signal.aborted && alive.current) setBlocked(false)
    } catch (error) {
      if (!controller.signal.aborted && alive.current) fail(error, false)
    } finally {
      if (!controller.signal.aborted && alive.current) setBusy(false)
      if (request.current === controller) request.current = null
    }
  }
  const initialRead = useEffectEvent(() => void reload())
  useEffect(() => {
    alive.current = true
    let mounted = true
    queueMicrotask(() => {
      if (mounted) initialRead()
    })
    return () => {
      mounted = false
      alive.current = false
      request.current?.abort()
      request.current = null
    }
  }, [])
  const open = async (item: DecisionReviewRequestDto) => {
    if (request.current || pending.current) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setDetail(null)
    try {
      const opened = await client.read(
        c,
        c.caseId,
        item.requestId,
        controller.signal,
        item.evaluationContractVersion,
      )
      controller.signal.throwIfAborted()
      checkItem(opened.item, item)
      if (alive.current) {
        setDetail(opened)
        setAssignee(opened.item.assigneeUserId ?? '')
        setRole(opened.item.ownerRole === 'admin' ? 'admin' : 'editor')
        setBlocked(false)
        setMessage('')
      }
    } catch (error) {
      if (!controller.signal.aborted && alive.current) fail(error, false)
    } finally {
      if (!controller.signal.aborted && alive.current) setBusy(false)
      if (request.current === controller) request.current = null
    }
  }
  const send = async (command: Command) => {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    pending.current = command
    setBusy(true)
    try {
      const result =
        command.kind === 'create'
          ? await client.create(command.input, command.key, controller.signal)
          : command.kind === 'transition'
            ? await client.transition(command.input, command.key, controller.signal)
            : await client.assign(command.input, command.key, controller.signal)
      controller.signal.throwIfAborted()
      if (!alive.current) return
      const saved = result.item
      try {
        checkItem(saved, command.kind === 'create' ? undefined : detail?.item)
        if (
          command.kind === 'create'
            ? saved.evaluationRunId !== command.input.evaluationRunId ||
              saved.evaluationFingerprint !== command.input.evaluationFingerprint ||
              saved.caseRevisionId !== c.caseRevisionId
            : !detail || saved.requestId !== command.input.requestId
        )
          throw new Error('저장 응답의 고정 검토 대상이 다릅니다.')
      } catch (error) {
        fail(error, false)
        return
      }
      pending.current = null
      setUncertain(false)
      try {
        const changed = await load(controller, saved)
        if (!alive.current || controller.signal.aborted || changed) return
        setReason('')
        setPrevious('')
        setMessage('검토 요청을 저장하고 최신 상태를 조회했습니다.')
      } catch (error) {
        if (!controller.signal.aborted && alive.current) fail(error, false)
      }
    } catch (error) {
      if (!controller.signal.aborted && alive.current) fail(error, true)
    } finally {
      if (!controller.signal.aborted && alive.current) setBusy(false)
      if (request.current === controller) request.current = null
    }
  }
  const options = detail?.assigneeOptions ?? list?.reviewerOptions
  const validReason = reason.trim().length > 0 && reason.trim().length <= 2000
  const selectedUser = options?.users.find((user) => user.userId === assignee)
  const validAssignment = !assignee || selectedUser?.roles.includes(role)
  const unavailable = busy || blocked || uncertain || !list || !validReason
  const create = (initialState: 'draft' | 'submitted') => {
    if (unavailable || detail || !list?.canCreate || !validAssignment) return
    const old = list.items.find((item) => item.requestId === previous)
    void send({
      kind: 'create',
      key: crypto.randomUUID(),
      input: {
        scope: { organizationId: c.organizationId, dataMode: c.dataMode },
        ...namespace,
        caseId: c.caseId,
        evaluationRunId: c.evaluationRunId,
        evaluationFingerprint: reviewFingerprint(view),
        ownerRole: role,
        assigneeUserId: assignee || null,
        reason: reason.trim(),
        initialState,
        supersedes: old
          ? {
              requestId: old.requestId,
              expectedRevisionId: old.revisionId,
              expectedGeneration: old.generation,
            }
          : null,
      },
    })
  }
  const transition = (state: TransitionDecisionReviewInput['state']) => {
    if (unavailable || !detail?.item.availableTransitions.includes(state)) return
    const item = detail.item
    void send({
      kind: 'transition',
      key: crypto.randomUUID(),
      input: {
        scope: { organizationId: c.organizationId, dataMode: c.dataMode },
        ...(item.evaluationContractVersion
          ? { contractVersion: item.evaluationContractVersion }
          : {}),
        caseId: c.caseId,
        requestId: item.requestId,
        expectedRevisionId: item.revisionId,
        expectedGeneration: item.generation,
        state,
        reason: reason.trim(),
        supersededRequestExpectedHead:
          state === 'submitted' ? item.supersededRequestExpectedHead : null,
      },
    })
  }
  return (
    <ScreenPanel id="review-requests" title="고정 평가 검토 요청" className={editor.stack}>
      <ScreenNotice title="검토 완료의 범위">
        검토 완료는 투자 승인·예산 연결·계약·지급을 뜻하지 않습니다. 수정은 새 고정 평가에서 대체
        요청으로 제출합니다. 대체 초안을 저장해도 이전 요청은 유지됩니다.
      </ScreenNotice>
      {message && <p role="status">{message}</p>}
      <ScreenAction
        unavailable={busy || uncertain}
        unavailableReason={
          busy
            ? '요청을 처리하고 있습니다.'
            : '처리 결과를 확인하지 못했습니다. 같은 요청으로 다시 확인하세요.'
        }
        onClick={() => void reload()}
      >
        검토 요청 다시 조회
      </ScreenAction>
      {uncertain && (
        <ScreenAction
          unavailable={busy}
          unavailableReason={'요청을 처리하고 있습니다.'}
          onClick={() => {
            if (pending.current) void send(pending.current)
          }}
        >
          같은 요청 다시 보내기
        </ScreenAction>
      )}
      {list && !list.canCreate && (
        <p role="status">새 검토 요청 제한: {list.canCreateReasonCode ?? 'FORBIDDEN'}</p>
      )}
      {list && (
        <>
          <p>{list.items.length ? '저장된 검토 요청' : '아직 검토 요청이 없습니다.'}</p>
          <ul>
            {list.items.map((item) => (
              <li key={item.requestId}>
                <ScreenAction
                  unavailable={busy || uncertain}
                  unavailableReason={
                    busy
                      ? '요청을 처리하고 있습니다.'
                      : '처리 결과를 확인하지 못했습니다. 같은 요청으로 다시 확인하세요.'
                  }
                  onClick={() => void open(item)}
                >
                  {labels[item.state]} ·{' '}
                  {item.evaluationRunId === c.evaluationRunId ? '현재 고정 평가' : '이전 고정 평가'}
                </ScreenAction>
              </li>
            ))}
          </ul>
        </>
      )}
      {detail && (
        <ScreenPanel title="검토 요청 상세">
          <p>상태: {labels[detail.item.state]}</p>
          <p>저장 사유: {detail.item.reason}</p>
          <p>
            다음 행동:{' '}
            {detail.item.nextActionOwner.kind === 'author'
              ? '작성자'
              : detail.item.nextActionOwner.kind === 'reviewer'
                ? '검토 담당자'
                : '없음'}
          </p>
          <p>
            담당자:{' '}
            {detail.assigneeOptions.users.find((user) => user.userId === detail.item.assigneeUserId)
              ?.displayName ?? '역할 담당 · 현재 활성 구성원 배정 없음'}
          </p>
          {detail.item.syntheticDependency && presentation?.discloseInputOrigin !== false && (
            <p>예시 입력에 의존합니다.</p>
          )}
        </ScreenPanel>
      )}
      {list && (
        <fieldset
          className={`${editor.fieldset} ${styles.form}`}
          disabled={busy || blocked || uncertain}
        >
          <legend>검토 사유와 담당</legend>
          <label>
            처리 사유
            <textarea
              value={reason}
              maxLength={2000}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          <label>
            담당 역할
            <select
              value={role}
              onChange={(event) => {
                setRole(event.target.value as 'editor' | 'admin')
                setAssignee('')
              }}
            >
              {options?.roles
                .filter((value) => value === 'editor' || value === 'admin')
                .map((value) => (
                  <option key={value} value={value}>
                    {value === 'admin' ? '관리자' : '편집자'}
                  </option>
                ))}
            </select>
          </label>
          <label>
            검토 담당자
            <select value={assignee} onChange={(event) => setAssignee(event.target.value)}>
              <option value="">역할 담당 · 구성원 미배정</option>
              {options?.users
                .filter((user) => user.roles.includes(role))
                .map((user) => (
                  <option key={user.userId} value={user.userId}>
                    {user.displayName}
                  </option>
                ))}
            </select>
          </label>
          {list.canCreate && !detail && (
            <label>
              대체할 이전 검토 요청
              <select value={previous} onChange={(event) => setPrevious(event.target.value)}>
                <option value="">새 검토 요청</option>
                {list.items
                  .filter(
                    (item) =>
                      item.evaluationRunId !== c.evaluationRunId &&
                      ['changes_requested', 'reviewed', 'rejected'].includes(item.state),
                  )
                  .map((item) => (
                    <option key={item.requestId} value={item.requestId}>
                      {labels[item.state]} · {item.reason}
                    </option>
                  ))}
              </select>
            </label>
          )}
        </fieldset>
      )}
      {list?.canCreate && !detail && (
        <>
          <ScreenAction
            unavailable={unavailable || !validAssignment}
            unavailableReason={
              busy
                ? '요청을 처리하고 있습니다.'
                : blocked
                  ? '현재 권한과 변경된 검토 요청을 다시 확인하세요.'
                  : uncertain
                    ? '처리 결과를 확인하지 못했습니다. 같은 요청으로 다시 확인하세요.'
                    : !list
                      ? '현재 목록를 먼저 확인하세요.'
                      : !validReason
                        ? '변경 이유를 먼저 확인하세요.'
                        : '현재 선택 가능한 담당과 역할를 먼저 확인하세요.'
            }
            onClick={() => create('draft')}
          >
            검토 초안 저장
          </ScreenAction>
          <ScreenAction
            unavailable={unavailable || !validAssignment}
            unavailableReason={
              busy
                ? '요청을 처리하고 있습니다.'
                : blocked
                  ? '현재 권한과 변경된 검토 요청을 다시 확인하세요.'
                  : uncertain
                    ? '처리 결과를 확인하지 못했습니다. 같은 요청으로 다시 확인하세요.'
                    : !list
                      ? '현재 목록를 먼저 확인하세요.'
                      : !validReason
                        ? '변경 이유를 먼저 확인하세요.'
                        : '현재 선택 가능한 담당과 역할를 먼저 확인하세요.'
            }
            onClick={() => create('submitted')}
          >
            검토 요청 제출
          </ScreenAction>
        </>
      )}
      {detail && list?.canCreate && (
        <ScreenAction
          unavailable={busy || blocked || uncertain}
          unavailableReason={
            busy
              ? '요청을 처리하고 있습니다.'
              : blocked
                ? '현재 권한과 변경된 검토 요청을 다시 확인하세요.'
                : '처리 결과를 확인하지 못했습니다. 같은 요청으로 다시 확인하세요.'
          }
          onClick={() => {
            if (busy || blocked || uncertain) return
            setDetail(null)
            setPrevious('')
            setReason('')
            setAssignee('')
            setRole('editor')
            setMessage('현재 고정 평가의 새 검토 요청을 작성합니다.')
          }}
        >
          새 검토 요청 작성
        </ScreenAction>
      )}
      {detail?.item.availableTransitions
        .filter((state) => state !== 'draft' && state !== 'superseded')
        .map((state) => (
          <ScreenAction
            key={state}
            unavailable={unavailable}
            unavailableReason={
              busy
                ? '요청을 처리하고 있습니다.'
                : blocked
                  ? '현재 권한과 변경된 검토 요청을 다시 확인하세요.'
                  : uncertain
                    ? '처리 결과를 확인하지 못했습니다. 같은 요청으로 다시 확인하세요.'
                    : !list
                      ? '현재 목록를 먼저 확인하세요.'
                      : '변경 이유를 먼저 확인하세요.'
            }
            onClick={() => transition(state as TransitionDecisionReviewInput['state'])}
          >
            {state === 'submitted' ? '이 요청 제출' : labels[state] + ' 기록'}
          </ScreenAction>
        ))}
      {detail?.item.canAssign && (
        <ScreenAction
          unavailable={unavailable || !validAssignment}
          unavailableReason={
            busy
              ? '요청을 처리하고 있습니다.'
              : blocked
                ? '현재 권한과 변경된 검토 요청을 다시 확인하세요.'
                : uncertain
                  ? '처리 결과를 확인하지 못했습니다. 같은 요청으로 다시 확인하세요.'
                  : !list
                    ? '현재 목록를 먼저 확인하세요.'
                    : !validReason
                      ? '변경 이유를 먼저 확인하세요.'
                      : '현재 선택 가능한 담당과 역할를 먼저 확인하세요.'
          }
          onClick={() => {
            const item = detail.item
            void send({
              kind: 'assign',
              key: crypto.randomUUID(),
              input: {
                scope: { organizationId: c.organizationId, dataMode: c.dataMode },
                ...(item.evaluationContractVersion
                  ? { contractVersion: item.evaluationContractVersion }
                  : {}),
                caseId: c.caseId,
                requestId: item.requestId,
                expectedRevisionId: item.revisionId,
                expectedGeneration: item.generation,
                ownerRole: role,
                assigneeUserId: assignee || null,
                reason: reason.trim(),
              },
            })
          }}
        >
          검토 담당 변경
        </ScreenAction>
      )}
    </ScreenPanel>
  )
}
