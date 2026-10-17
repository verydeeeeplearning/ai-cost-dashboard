'use client'

import { usePresentationNavigation } from '@/presentation/enterprise/presentation-navigation-context'
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import type { FixedDecisionReviewBasis } from '@/application/enterprise/dtos/fixed-decision-review-basis'
import type { StoredSupplyChainEvaluation } from '@/application/enterprise/dtos/supply-chain-evaluation'
import type {
  DecisionRecordDto,
  DecisionRecordInputDto,
} from '@/application/enterprise/dtos/decision-commands'
import { EnterpriseDecisionApiClient } from '@/infrastructure/api-client/enterprise-decision-api-client'
import {
  PlatformApiClient,
  PlatformApiError,
} from '@/infrastructure/api-client/platform-api-client'
import { platformScreenError } from '@/presentation/platform/platform-error'
import {
  ScreenAction,
  ScreenNotice,
  ScreenPanel,
  ScreenLink,
} from '@/presentation/enterprise/screen-primitives'
import editor from '@/presentation/enterprise/enterprise-editor.module.css'
import shared from '@/presentation/enterprise/screens.module.css'

export interface DecisionWorkspaceRecordProps {
  readonly api: PlatformApiClient
  readonly view: FixedDecisionReviewBasis | StoredSupplyChainEvaluation
  readonly canRecord: boolean
  readonly onDenied: (error: unknown) => void
}
const labels = { select: '선택', defer: '보류', reject: '기각' } as const
interface PendingCommand {
  readonly body: DecisionRecordInputDto & { readonly contractVersion?: 'token-supply-chain/1' }
  readonly key: string
}
const matchesCommand = (record: DecisionRecordDto, body: PendingCommand['body']) =>
  record.caseRevisionId === body.expectedCaseRevisionId &&
  record.evaluationRunId === body.evaluationRunId &&
  record.selectionType === body.selectionType &&
  record.selectedAlternativeRevisionId === body.selectedAlternativeRevisionId &&
  record.reason === body.reason &&
  record.supersedesRecordId === body.expectedCurrentDecisionRecordId &&
  JSON.stringify(record.conditions) === JSON.stringify(body.conditions) &&
  ('evaluationContractVersion' in record ? record.evaluationContractVersion : undefined) ===
    body.contractVersion
/** 대상 전환 때 초안과 늦은 응답이 다른 고정 평가로 넘어가지 않도록 분리합니다. */
export function DecisionWorkspaceRecord(props: DecisionWorkspaceRecordProps) {
  const c =
    'document' in props.view
      ? { ...props.view.document.result.context, evaluationRunId: props.view.id }
      : props.view.context
  const fingerprint =
    'document' in props.view ? props.view.document.fingerprint : props.view.basis.fingerprint
  return (
    <RecordPanel
      key={`${c.organizationId}:${c.dataMode}:${c.caseId}:${c.evaluationRunId}:${c.caseRevisionId}:${fingerprint}`}
      {...props}
    />
  )
}
function RecordPanel({ api, view, canRecord, onDenied }: DecisionWorkspaceRecordProps) {
  const presentation = usePresentationNavigation()
  const client = useMemo(() => new EnterpriseDecisionApiClient(api), [api])
  const supply = 'document' in view ? view : null
  const context =
    'document' in view
      ? { ...view.document.result.context, evaluationRunId: view.id }
      : view.context
  const rows = 'document' in view ? view.document.result.rows : view.table
  const selectable = (id: string) =>
    rows.some(
      (row) =>
        row.alternativeRevisionId === id &&
        (supply === null || ('executionEligible' in row && row.executionEligible === true)),
    )
  const [saved, setSaved] = useState<DecisionRecordDto | null>(null)
  const [currentId, setCurrentId] = useState<string | null>(null)
  const [selection, setSelection] = useState<DecisionRecordInputDto['selectionType']>('defer')
  const [alternativeId, setAlternativeId] = useState('')
  const [reason, setReason] = useState(''),
    [conditions, setConditions] = useState('')
  const conditionLines = conditions
    .split('\n')
    .map((value) => value.trim())
    .filter(Boolean)
  const validConditions =
    conditionLines.length <= 1000 && conditionLines.every((value) => value.length <= 1000)
  const [ready, setReady] = useState(false),
    [busy, setBusy] = useState(true)
  const [blocked, setBlocked] = useState(false),
    [denied, setDenied] = useState(false)
  const [dirty, setDirty] = useState(true),
    [uncertain, setUncertain] = useState(false)
  const [message, setMessage] = useState('')
  const request = useRef<AbortController | null>(null)
  const pending = useRef<PendingCommand | null>(null)
  const alive = useRef(true)
  useEffect(() => {
    if (!presentation || !(uncertain || (dirty && (reason || conditions || alternativeId)))) return
    const unload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    const leave = (event: MouseEvent) => {
      const target =
        event.target instanceof Element
          ? (event.target.closest('a[href]') as HTMLAnchorElement | null)
          : null
      if (
        !target ||
        target.href === window.location.href ||
        (target.hash &&
          target.pathname === window.location.pathname &&
          target.search === window.location.search)
      )
        return
      if (uncertain) {
        event.preventDefault()
        event.stopImmediatePropagation()
        window.alert(
          '저장 결과를 확인하지 못했습니다. 같은 요청으로 결과를 확인한 뒤 이동해 주세요.',
        )
        return
      }
      if (
        !window.confirm(
          '저장하지 않은 검토 입력이 있습니다. 이동하면 입력이 사라집니다. 이동할까요?',
        )
      ) {
        event.preventDefault()
        event.stopImmediatePropagation()
      }
    }
    window.addEventListener('beforeunload', unload)
    document.addEventListener('click', leave, true)
    return () => {
      window.removeEventListener('beforeunload', unload)
      document.removeEventListener('click', leave, true)
    }
  }, [presentation, uncertain, dirty, reason, conditions, alternativeId])
  const alternativeName = (id: string | null) =>
    ('document' in view
      ? view.document.result.rows.find((a) => a.alternativeRevisionId === id)?.name
      : view.decisionCase.alternatives.find((a) => a.id === id)?.name) ?? '이전 평가의 대안'
  const redact = (error: unknown) => {
    pending.current = null
    setUncertain(false)
    setSaved(null)
    setReady(false)
    setDenied(true)
    setReason('')
    setConditions('')
    setAlternativeId('')
    onDenied(error)
  }
  const fail = (error: unknown, writing: boolean) => {
    if (error instanceof PlatformApiError && [401, 403, 404].includes(error.status)) {
      redact(error)
      setMessage('조회 대상이나 권한을 다시 확인해야 합니다. 검토 자료와 초안을 지웠습니다.')
      return
    }
    if (writing && (!(error instanceof PlatformApiError) || error.status >= 500)) {
      setUncertain(true)
      setMessage(
        '저장 결과를 확인하지 못했습니다. 초안을 보존했습니다. 같은 요청으로 다시 확인하세요.',
      )
      return
    }
    if (writing) {
      pending.current = null
      setUncertain(false)
    }
    setBlocked(true)
    setMessage(
      error instanceof PlatformApiError && error.status === 409
        ? '안건이나 현재 기록이 변경되었습니다. 초안을 보존했습니다. 저장 기록을 다시 열고 검토한 뒤 저장하세요.'
        : platformScreenError(error).message,
    )
  }
  const validateRecord = (value: DecisionRecordDto, id: string) => {
    if (
      value.id !== id ||
      value.organizationId !== context.organizationId ||
      value.dataMode !== context.dataMode ||
      !value.evaluationRunId ||
      !value.caseRevisionId ||
      (value.evaluationRunId === context.evaluationRunId &&
        value.caseRevisionId !== context.caseRevisionId) ||
      (value.evaluationRunId === context.evaluationRunId &&
        ('evaluationContractVersion' in value ? value.evaluationContractVersion : undefined) !==
          (supply ? 'token-supply-chain/1' : undefined)) ||
      !['select', 'defer', 'reject'].includes(value.selectionType) ||
      typeof value.reason !== 'string' ||
      !Array.isArray(value.conditions) ||
      !value.conditions.every((condition) => typeof condition === 'string')
    )
      throw new Error('저장 기록의 대상을 확인하지 못했습니다.')
    return value
  }
  const read = async () => {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    try {
      const value = await client.read(context, context.caseId, { signal: controller.signal })
      controller.signal.throwIfAborted()
      if (!alive.current) return
      if (
        value.decisionCase.id !== context.caseId ||
        value.decisionCase.organizationId !== context.organizationId ||
        value.decisionCase.dataMode !== context.dataMode
      )
        throw new Error('안건 조회 대상이 변경되었습니다.')
      const record =
        value.currentDecisionRecordId === null
          ? null
          : validateRecord(
              await client.readRecord(
                context,
                context.caseId,
                value.currentDecisionRecordId,
                controller.signal,
              ),
              value.currentDecisionRecordId,
            )
      controller.signal.throwIfAborted()
      if (!alive.current) return
      setSaved(record)
      setCurrentId(value.currentDecisionRecordId)
      setDenied(false)
      setReady(true)
      const changed =
        value.revision.id !== context.caseRevisionId || value.decisionCase.archivedAt !== null
      setBlocked(changed)
      setMessage(
        changed
          ? '현재 안건이 고정 평가와 다릅니다. 현재 안건의 평가를 열어 검토하세요.'
          : pending.current
            ? '저장 결과가 미확정입니다. 같은 요청의 결과 확인을 이어가세요.'
            : '',
      )
    } catch (error) {
      if (!controller.signal.aborted && alive.current) fail(error, false)
    } finally {
      if (!controller.signal.aborted && alive.current) setBusy(false)
      if (request.current === controller) request.current = null
    }
  }
  const initialRead = useEffectEvent(() => void read())
  useEffect(() => {
    alive.current = true
    let active = true
    queueMicrotask(() => {
      if (active) initialRead()
    })
    return () => {
      active = false
      alive.current = false
      request.current?.abort()
      request.current = null
    }
  }, [])
  const save = async (retry = false) => {
    if (request.current || !canRecord || denied) return
    if (!retry) {
      if (
        !ready ||
        blocked ||
        !dirty ||
        pending.current ||
        !reason.trim() ||
        reason.trim().length > 2000 ||
        !validConditions ||
        (selection === 'select' && !selectable(alternativeId))
      )
        return
      pending.current = {
        key: crypto.randomUUID(),
        body: {
          ...(supply ? { contractVersion: 'token-supply-chain/1' as const } : {}),
          expectedCaseRevisionId: context.caseRevisionId,
          evaluationRunId: context.evaluationRunId,
          expectedCurrentDecisionRecordId: currentId,
          selectionType: selection,
          selectedAlternativeRevisionId: selection === 'select' ? alternativeId : null,
          reason: reason.trim(),
          conditions: conditionLines,
        },
      }
    }
    const command = pending.current
    if (!command) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setMessage('')
    try {
      const response = await client.record(
        context,
        context.caseId,
        command.body,
        command.key,
        controller.signal,
      )
      controller.signal.throwIfAborted()
      if (!alive.current) return
      if (!matchesCommand(response, command.body))
        throw new Error('저장 결과가 검토한 요청과 다릅니다.')
      const record = validateRecord(
        await client.readRecord(context, context.caseId, response.id, controller.signal),
        response.id,
      )
      controller.signal.throwIfAborted()
      if (!alive.current) return
      if (!matchesCommand(record, command.body))
        throw new Error('저장 기록의 고정 평가가 다릅니다.')
      pending.current = null
      setUncertain(false)
      setSaved(record)
      setCurrentId(record.id)
      setDirty(false)
      setMessage('검토 기록을 저장하고 서버에서 다시 확인했습니다.')
    } catch (error) {
      if (!controller.signal.aborted && alive.current) fail(error, true)
    } finally {
      if (!controller.signal.aborted && alive.current) setBusy(false)
      if (request.current === controller) request.current = null
    }
  }
  const editable = !busy && !uncertain && !denied && canRecord
  return (
    <ScreenPanel title="고정 평가 검토·선택" id="decision-record">
      <ScreenNotice title="검토 기록의 범위">
        선택·보류·기각은 검토 기록입니다. 승인·예산·계약·지급을 뜻하지 않습니다. 화면의 고정 평가를
        기준으로 저장하며 미확인 비용·품질은 그대로 남습니다.
      </ScreenNotice>
      {busy && <p role="status">현재 권한과 검토 기록을 확인하고 있습니다.</p>}
      {message && <p role={denied || blocked || uncertain ? 'alert' : 'status'}>{message}</p>}
      {!denied && (
        <>
          <ScreenAction
            unavailable={busy}
            unavailableReason="현재 조회나 저장이 진행 중입니다."
            onClick={() => {
              setBusy(true)
              void read()
            }}
          >
            저장 기록 다시 열기
          </ScreenAction>
          {ready && !saved && <p>아직 저장한 검토 기록이 없습니다.</p>}
          {saved && (
            <section aria-label="저장한 검토 기록">
              <h3>저장한 검토 기록</h3>
              <p>
                {saved.evaluationRunId === context.evaluationRunId
                  ? '같은 고정 평가의 기록'
                  : '다른 고정 평가의 현재 기록'}
              </p>
              <p>
                검토 결과: {labels[saved.selectionType]}
                {saved.selectedAlternativeRevisionId
                  ? ` · ${alternativeName(saved.selectedAlternativeRevisionId)}`
                  : ''}
              </p>
              <p>{saved.reason}</p>
              {saved.selectionType === 'select' && saved.selectedAlternativeRevisionId && (
                <ScreenLink
                  href={`/enterprise/${context.organizationId}/decision-cases/${context.caseId}/follow-up?${new URLSearchParams(
                    {
                      dataMode: context.dataMode,
                      decisionRecordId: saved.id,
                      ...(supply && saved.evaluationRunId === supply.id
                        ? {
                            contractVersion: 'token-supply-chain/1',
                            supplyChainEvaluationId: supply.id,
                            supplyChainFingerprint: supply.document.fingerprint,
                            alternativeRevisionId: saved.selectedAlternativeRevisionId,
                          }
                        : {}),
                    },
                  )}`}
                >
                  이 선택의 실행·성과 확인
                </ScreenLink>
              )}
              {saved.conditions.length > 0 && (
                <ul>
                  {saved.conditions.map((v, i) => (
                    <li key={i}>{v}</li>
                  ))}
                </ul>
              )}
              <details>
                <summary>고정 기록 식별 근거</summary>
                <p>평가: {saved.evaluationRunId}</p>
                <p>기록: {saved.id}</p>
              </details>
            </section>
          )}
          {!canRecord && <p>검토 기록 저장 권한이 필요합니다. 현재 기록은 조회할 수 있습니다.</p>}
          <div className={`${editor.stack} ${shared.form}`}>
            <label>
              검토 결과
              <select
                value={selection}
                disabled={!editable}
                onChange={(e) => {
                  setSelection(e.target.value as DecisionRecordInputDto['selectionType'])
                  setDirty(true)
                }}
              >
                <option value="defer">보류</option>
                <option value="select">선택</option>
                <option value="reject">기각</option>
              </select>
            </label>
            {selection === 'select' && (
              <label>
                선택 대안
                <select
                  value={alternativeId}
                  disabled={!editable}
                  onChange={(e) => {
                    setAlternativeId(e.target.value)
                    setDirty(true)
                  }}
                >
                  <option value="">대안을 선택하세요</option>
                  {rows.map((row) => (
                    <option
                      key={row.alternativeRevisionId}
                      value={row.alternativeRevisionId}
                      disabled={!selectable(row.alternativeRevisionId)}
                    >
                      {alternativeName(row.alternativeRevisionId)}
                      {!selectable(row.alternativeRevisionId) ? ' · 조건 확인 필요' : ''}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              검토 이유
              <textarea
                value={reason}
                maxLength={2000}
                disabled={!editable}
                onChange={(e) => {
                  setReason(e.target.value)
                  setDirty(true)
                }}
              />
            </label>
            <label>
              검토 조건 (한 줄에 하나)
              <textarea
                value={conditions}
                disabled={!editable}
                onChange={(e) => {
                  setConditions(e.target.value)
                  setDirty(true)
                }}
              />
            </label>
            {!validConditions && <p role="alert">조건은 한 줄에 1,000자 이하로 입력하세요.</p>}
            <ScreenAction
              unavailable={
                !editable ||
                !ready ||
                blocked ||
                !dirty ||
                !reason.trim() ||
                !validConditions ||
                (selection === 'select' && !selectable(alternativeId))
              }
              unavailableReason="현재 권한과 고정 평가, 검토 이유를 확인하세요."
              onClick={() => void save()}
            >
              검토 기록 저장
            </ScreenAction>
            {uncertain && (
              <ScreenAction
                unavailable={busy || !canRecord}
                unavailableReason="현재 저장 권한과 요청 상태를 확인하세요."
                onClick={() => void save(true)}
              >
                같은 저장 요청 다시 확인
              </ScreenAction>
            )}
          </div>
        </>
      )}
    </ScreenPanel>
  )
}
