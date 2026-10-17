'use client'

import { DecisionHeaderTools } from './decision-header-tools'

import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type { DecisionHomeDto } from '@/application/enterprise/dtos/decision-home'
import type {
  DecisionWorkItemFilter,
  ManageDecisionWorkItemInput,
} from '@/application/enterprise/dtos/decision-work-items'
import {
  DecisionHomeApiClient,
  type DecisionHomeWorkItemDetail,
} from '@/infrastructure/api-client/decision-home-api-client'
import { DecisionAnalysisApiClient } from '@/infrastructure/api-client/decision-analysis-api-client'
import {
  PlatformApiClient,
  PlatformApiError,
} from '@/infrastructure/api-client/platform-api-client'
import { EnterpriseShell } from '@/presentation/enterprise/enterprise-shell'
import { DecisionHomeScreen } from '@/presentation/enterprise/decision-home-screen'
import { ScreenAction, ScreenPanel } from '@/presentation/enterprise/screen-primitives'
import { platformScreenError } from '@/presentation/platform/platform-error'

export interface DecisionHomeClientProps {
  readonly api: PlatformApiClient
  readonly scope: EnterpriseScopeDto
  readonly identityKey: string
  readonly organizationName?: string
  readonly canManage?: boolean
}
export function DecisionHomeClient(props: DecisionHomeClientProps) {
  return (
    <HomeTarget
      key={`${props.identityKey}:${props.scope.organizationId}:${props.scope.dataMode}:${props.canManage}`}
      {...props}
    />
  )
}
const sameTime = (a: string | null, b: string | null) =>
  a === b || (a !== null && b !== null && Date.parse(a) === Date.parse(b))
const matchesCommand = (value: DecisionHomeWorkItemDetail, input: ManageDecisionWorkItemInput) => {
  const item = value.item,
    command = input.command
  if (item.workItemId !== input.workItemId || item.reason !== input.reason) return false
  if (command.kind === 'assign')
    return item.ownerRole === command.ownerRole && item.assigneeUserId === command.assigneeUserId
  if (command.kind === 'due') return sameTime(item.dueAt, command.dueAt)
  if (command.kind === 'defer')
    return item.state === 'waiting' && sameTime(item.deferUntil, command.deferUntil)
  return item.state === command.state
}
function HomeTarget({
  api,
  scope,
  identityKey,
  organizationName,
  canManage = false,
}: DecisionHomeClientProps) {
  const client = useMemo(() => new DecisionHomeApiClient(api), [api]),
    analysis = useMemo(() => new DecisionAnalysisApiClient(api), [api])
  const [home, setHome] = useState<DecisionHomeDto | null>(null),
    [detail, setDetail] = useState<DecisionHomeWorkItemDetail | null>(null)
  const [filter, setFilter] = useState<DecisionWorkItemFilter>('all'),
    [cursor, setCursor] = useState<string | undefined>()
  const [busy, setBusy] = useState(true),
    [message, setMessage] = useState(''),
    [listStale, setListStale] = useState(false)
  const [conflict, setConflict] = useState(false),
    [uncertain, setUncertain] = useState(false),
    [editorVersion, setEditorVersion] = useState(0)
  const request = useRef<AbortController | null>(null),
    graphRequest = useRef<AbortController | null>(null),
    command = useRef<ManageDecisionWorkItemInput | null>(null)
  const active = useRef(true)
  const validateHome = (value: DecisionHomeDto) => {
    if (
      value.format !== 'ai-cost-dashboard/decision-home' ||
      value.context.organizationId !== scope.organizationId ||
      value.context.dataMode !== scope.dataMode ||
      value.context.timeZone !== 'Asia/Seoul' ||
      value.aggregateScope !== 'authorized_work_items' ||
      !Array.isArray(value.workItems.items)
    )
      throw new Error('작업 목록의 범위를 확인하지 못했습니다.')
    return value
  }
  const validateDetail = (value: DecisionHomeWorkItemDetail, id: string) => {
    if (
      value.item.workItemId !== id ||
      !value.item.revisionId ||
      !Number.isSafeInteger(value.item.generation) ||
      !Array.isArray(value.assigneeOptions.users) ||
      !Array.isArray(value.assigneeOptions.roles)
    )
      throw new Error('작업 상세의 대상을 확인하지 못했습니다.')
    return value
  }
  const fail = (error: unknown, readOnly = false) => {
    if (
      error instanceof PlatformApiError &&
      ([401, 403, 404].includes(error.status) || (readOnly && [409, 422].includes(error.status)))
    ) {
      setHome(null)
      setDetail(null)
      command.current = null
      setUncertain(false)
      setConflict(false)
      graphRequest.current?.abort()
      setMessage('조회 대상이나 권한을 다시 확인해야 합니다. 작업 자료와 초안을 지웠습니다.')
    } else setMessage(platformScreenError(error).message)
  }
  const readHome = async (
    nextFilter: DecisionWorkItemFilter = filter,
    nextCursor: string | undefined = undefined,
  ) => {
    if (request.current || command.current) return
    const controller = new AbortController()
    request.current = controller
    try {
      const value = validateHome(
        await client.read(scope, nextFilter, {
          ...(nextCursor ? { cursor: nextCursor } : {}),
          signal: controller.signal,
        }),
      )
      controller.signal.throwIfAborted()
      if (!active.current) return
      setHome(value)
      setFilter(nextFilter)
      setCursor(nextCursor)
      setListStale(false)
      setMessage('')
      if (nextFilter !== filter || nextCursor !== cursor) {
        setDetail(null)
        setConflict(false)
      }
    } catch (error) {
      if (!controller.signal.aborted && active.current) {
        setListStale(true)
        fail(error, true)
      }
    } finally {
      if (!controller.signal.aborted && active.current) setBusy(false)
      if (request.current === controller) request.current = null
    }
  }
  const initialRead = useEffectEvent(() => void readHome())
  useEffect(() => {
    active.current = true
    let mounted = true
    queueMicrotask(() => {
      if (mounted) initialRead()
    })
    return () => {
      mounted = false
      active.current = false
      request.current?.abort()
      graphRequest.current?.abort()
    }
  }, [])
  const loadHome = (nextFilter: DecisionWorkItemFilter, nextCursor?: string) => {
    if (request.current || command.current || conflict) return
    setBusy(true)
    void readHome(nextFilter, nextCursor)
  }
  const readDetail = async (id: string, refresh = false) => {
    if (request.current || command.current) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    try {
      const value = validateDetail(await client.detail(scope, id, controller.signal), id)
      controller.signal.throwIfAborted()
      if (!active.current) return
      setDetail(value)
      setConflict(false)
      setMessage('')
      if (refresh) {
        const next = validateHome(await client.read(scope, filter, { signal: controller.signal }))
        controller.signal.throwIfAborted()
        if (!active.current) return
        setHome(next)
        setCursor(undefined)
        setListStale(false)
      } else setEditorVersion((version) => version + 1)
    } catch (error) {
      if (!controller.signal.aborted && active.current) {
        if (refresh) setListStale(true)
        fail(error, true)
      }
    } finally {
      if (!controller.signal.aborted && active.current) setBusy(false)
      if (request.current === controller) request.current = null
    }
  }
  const save = async (selected?: ManageDecisionWorkItemInput['command'], reason?: string) => {
    if (request.current || !canManage) return
    if (!command.current) {
      if (!selected || !reason?.trim() || !detail?.item.canManage || conflict || listStale) return
      command.current = {
        scope: { ...scope },
        workItemId: detail.item.workItemId,
        expectedRevisionId: detail.item.revisionId,
        expectedGeneration: detail.item.generation,
        command: selected,
        reason: reason.trim(),
        commandId: crypto.randomUUID(),
      }
    }
    const input = command.current,
      controller = new AbortController()
    request.current = controller
    setBusy(true)
    setMessage('')
    let confirmed = false
    let reading = false
    try {
      const saved = validateDetail(await client.manage(input, controller.signal), input.workItemId)
      controller.signal.throwIfAborted()
      if (!active.current) return
      if (!matchesCommand(saved, input) || saved.item.generation <= input.expectedGeneration)
        throw new Error('변경 응답을 확인하지 못했습니다.')
      reading = true
      const current = validateDetail(
        await client.detail(scope, input.workItemId, controller.signal),
        input.workItemId,
      )
      controller.signal.throwIfAborted()
      if (!active.current) return
      if (
        current.item.revisionId !== saved.item.revisionId ||
        current.item.generation !== saved.item.generation ||
        !matchesCommand(current, input)
      ) {
        command.current = null
        setUncertain(false)
        setDetail(current)
        setConflict(true)
        setMessage(
          '변경 응답 뒤 현재 작업이 다시 변경되었습니다. 초안을 보존했습니다. 현재 작업을 다시 조회하고 검토하세요.',
        )
        return
      }
      confirmed = true
      command.current = null
      setUncertain(false)
      setDetail(current)
      setConflict(false)
      setEditorVersion((version) => version + 1)
      const value = validateHome(await client.read(scope, filter, { signal: controller.signal }))
      controller.signal.throwIfAborted()
      if (!active.current) return
      setHome(value)
      setCursor(undefined)
      setListStale(false)
      setMessage('변경한 개정을 서버에서 확인하고 우선 작업 목록을 갱신했습니다.')
    } catch (error) {
      if (!controller.signal.aborted && active.current) {
        if (
          error instanceof PlatformApiError &&
          ([401, 403, 404].includes(error.status) || (reading && [409, 422].includes(error.status)))
        ) {
          fail(error, reading)
          return
        }
        if (error instanceof PlatformApiError && error.status < 500 && error.status !== 429) {
          command.current = null
          if (error.status === 409) setConflict(true)
        }
        if (command.current) {
          setUncertain(true)
          setMessage('변경 결과를 확인하지 못했습니다. 같은 요청으로 다시 확인하세요.')
        } else {
          if (confirmed) setListStale(true)
          fail(error)
        }
      }
    } finally {
      if (!controller.signal.aborted && active.current) setBusy(false)
      if (request.current === controller) request.current = null
    }
  }
  const checkGraph = async () => {
    const trend = home?.trend
    if (trend?.status !== 'available') throw new Error('저장 추이 미확인')
    graphRequest.current?.abort()
    const controller = new AbortController()
    graphRequest.current = controller
    try {
      const job = await analysis.read(scope, trend.jobId, controller.signal)
      controller.signal.throwIfAborted()
      if (
        !active.current ||
        job.organizationId !== scope.organizationId ||
        job.dataMode !== scope.dataMode ||
        job.jobId !== trend.jobId ||
        job.state !== 'completed' ||
        job.input.caseId !== trend.link.caseId ||
        job.input.evaluationRunId !== trend.link.evaluationRunId ||
        job.result?.output.analysisKind !== 'cost_graphs' ||
        job.result.output.document.fingerprint !== trend.document.fingerprint ||
        job.result.output.document.inputManifestHash !== trend.document.inputManifestHash ||
        job.result.output.document.resultHash !== trend.document.resultHash
      )
        throw new PlatformApiError(409, {
          code: 'FINGERPRINT_CHANGED',
          message: '저장 추이의 고정 근거가 변경되었습니다.',
        })
    } catch (error) {
      if (!controller.signal.aborted && active.current) fail(error, true)
      throw error
    } finally {
      if (graphRequest.current === controller) graphRequest.current = null
    }
  }
  return (
    <EnterpriseShell
      organizationLabel={organizationName}
      headerTools={
        <DecisionHeaderTools api={api} scope={scope} identityKey={identityKey} screen="D01" />
      }
      activeArea="home"
      dto={{
        title: '결정할 일',
        periodLabel: '조회 가능한 작업 · 서울 시간',
        dataMode: scope.dataMode,
        actions: { freeze: { reason: '작업 관리와 안건 고정은 별개입니다.' } },
      }}
      statusLabel={busy ? '조회 중' : '작업 검토'}
      navHrefs={{
        analysis: `/enterprise/${scope.organizationId}/analysis?dataMode=${scope.dataMode}`,
        home: `/enterprise/${scope.organizationId}/decision-home?dataMode=${scope.dataMode}`,
      }}
    >
      {home ? (
        <DecisionHomeScreen
          dto={home}
          filter={filter}
          busy={busy}
          locked={uncertain || conflict}
          canManage={canManage && !listStale}
          detail={detail}
          conflict={conflict}
          uncertain={uncertain}
          editorVersion={editorVersion}
          message={message}
          onFilter={(next) => loadHome(next)}
          onNext={() => home.workItems.nextCursor && loadHome(filter, home.workItems.nextCursor)}
          onRefresh={() => loadHome(filter)}
          onOpen={(id) => void readDetail(id)}
          onReadCurrent={() => detail && void readDetail(detail.item.workItemId, true)}
          onRetry={() => void save()}
          onManage={(next, reason) => void save(next, reason)}
          onCheckGraphAccess={checkGraph}
        />
      ) : (
        <ScreenPanel title="작업 목록 확인">
          {busy ? (
            <p role="status">현재 권한으로 결정할 일을 조회하고 있습니다.</p>
          ) : (
            <>
              <p role="alert">{message || '조회 가능한 작업을 확인하지 못했습니다.'}</p>
              <ScreenAction onClick={() => loadHome(filter)}>목록 다시 조회</ScreenAction>
            </>
          )}
        </ScreenPanel>
      )}
    </EnterpriseShell>
  )
}
