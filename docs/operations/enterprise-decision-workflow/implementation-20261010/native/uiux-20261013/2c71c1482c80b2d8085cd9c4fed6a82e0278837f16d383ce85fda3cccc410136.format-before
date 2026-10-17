'use client'
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { PlatformApiError } from '@/infrastructure/api-client/platform-api-client'
import type { ServerCommandErrorDetails } from '@/presentation/enterprise/server-command-error-view'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionCaseListDto } from '@/application/enterprise/dtos/decision-commands'
import type {
  DecisionEvaluationOptionsDto,
  DecisionEvaluationOptionsQuery,
} from '@/application/enterprise/dtos/decision-evaluation-options'

interface ChoiceOptionsClient {
  list(
    scope: EnterpriseScope,
    options?: { limit?: number; cursor?: string; signal?: AbortSignal },
  ): Promise<DecisionCaseListDto>
  listEvaluationOptions(
    scope: EnterpriseScope,
    caseId: string,
    options?: DecisionEvaluationOptionsQuery & { signal?: AbortSignal },
  ): Promise<DecisionEvaluationOptionsDto>
}
type Page<T> = {
  items: readonly T[]
  nextCursor: string | null
  loading: boolean
  error: string | null
  errorDetails: ServerCommandErrorDetails | null
}
const empty = <T>(): Page<T> => ({
  items: [],
  nextCursor: null,
  loading: false,
  error: null,
  errorDetails: null,
})
function readFailure(error: unknown) {
  const details =
    error instanceof PlatformApiError
      ? { code: error.code, status: error.status, requestId: error.requestId }
      : null
  const denied = details?.status === 401 || details?.status === 403
  const message = denied
    ? '현재 권한으로 이 자료를 확인할 수 없습니다. 조회 권한을 확인한 뒤 다시 조회하세요.'
    : details?.status === 422
      ? '지원하는 평가 형식과 조회 조건을 확인한 뒤 다시 조회하세요.'
      : details?.status === 400
        ? '조회 조건의 형식을 확인한 뒤 다시 조회하세요.'
        : details?.status === 409
          ? '목록이 변경되었습니다. 첫 목록부터 다시 조회하세요.'
          : '자료를 불러오지 못했습니다. 연결 상태를 확인한 뒤 다시 조회하세요.'
  return { error: message, errorDetails: details, denied }
}
type Case = DecisionCaseListDto['items'][number]
type Evaluation = DecisionEvaluationOptionsDto['items'][number]
export function usePortfolioChoiceOptions(
  scope: EnterpriseScope,
  sessionKey: string,
  client: ChoiceOptionsClient,
  onScopeDenied?: (details: ServerCommandErrorDetails | null) => void,
  onSelectionFailure?: () => void,
) {
  const scopeDeniedCallback = useRef(onScopeDenied)
  useEffect(() => {
    scopeDeniedCallback.current = onScopeDenied
  }, [onScopeDenied])
  const selectionFailureCallback = useRef(onSelectionFailure)
  useEffect(() => {
    selectionFailureCallback.current = onSelectionFailure
  }, [onSelectionFailure])
  const context = `${scope.organizationId}:${scope.dataMode}:${sessionKey}`
  const [state, setState] = useState({
    context,
    accessDenied: false,
    caseId: null as string | null,
    cases: empty<Case>(),
    evaluations: empty<Evaluation>(),
  })
  const live = useRef<string | null>(context)
  useLayoutEffect(() => {
    live.current = context
    return () => {
      live.current = null
    }
  }, [context])
  const caseRequest = useRef(0),
    evaluationRequest = useRef(0)
  const caseAbort = useRef<AbortController | null>(null),
    evaluationAbort = useRef<AbortController | null>(null)
  const readCases = async (cursor?: string) => {
    const request = ++caseRequest.current,
      requestContext = context
    caseAbort.current?.abort()
    const abort = new AbortController()
    caseAbort.current = abort
    setState((old) => ({ ...old, cases: { ...old.cases, loading: true, error: null } }))
    try {
      const result = await client.list(scope, {
        limit: 20,
        ...(cursor ? { cursor } : {}),
        signal: abort.signal,
      })
      if (
        abort.signal.aborted ||
        request !== caseRequest.current ||
        live.current !== requestContext
      )
        return
      if (
        !Array.isArray(result.items) ||
        result.items.some(
          (item) =>
            item.decisionCase?.organizationId !== scope.organizationId ||
            item.decisionCase?.dataMode !== scope.dataMode ||
            item.revision?.organizationId !== scope.organizationId ||
            item.revision?.dataMode !== scope.dataMode ||
            typeof item.revision.name !== 'string',
        )
      )
        throw new Error('안건 조회 문맥 불일치')
      setState((old) => ({
        ...old,
        accessDenied: false,
        cases: { ...result, loading: false, error: null, errorDetails: null },
      }))
    } catch (error) {
      if (
        abort.signal.aborted ||
        request !== caseRequest.current ||
        live.current !== requestContext
      )
        return
      evaluationAbort.current?.abort()
      ++evaluationRequest.current
      const failure = readFailure(error)
      if (failure.denied) scopeDeniedCallback.current?.(failure.errorDetails)
      else selectionFailureCallback.current?.()
      setState((old) => ({
        ...old,
        caseId: null,
        accessDenied: failure.denied,
        cases: {
          ...empty<Case>(),
          error: failure.error,
          errorDetails: failure.errorDetails,
        },
        evaluations: empty<Evaluation>(),
      }))
    }
  }
  const readEvaluations = async (caseId: string, cursor?: string, caseRevisionId?: string) => {
    const request = ++evaluationRequest.current,
      requestContext = context
    evaluationAbort.current?.abort()
    const abort = new AbortController()
    evaluationAbort.current = abort
    setState((old) => ({
      ...old,
      caseId,
      evaluations: {
        ...(cursor ? old.evaluations : empty<Evaluation>()),
        loading: true,
        error: null,
      },
    }))
    try {
      const result = await client.listEvaluationOptions(scope, caseId, {
        limit: 20,
        ...(cursor ? { cursor } : {}),
        ...(caseRevisionId ? { caseRevisionId } : {}),
        signal: abort.signal,
      })
      if (
        abort.signal.aborted ||
        request !== evaluationRequest.current ||
        live.current !== requestContext
      )
        return
      if (
        result.organizationId !== scope.organizationId ||
        result.dataMode !== scope.dataMode ||
        result.caseId !== caseId
      )
        throw new Error('조회 문맥 불일치')
      if (
        !Array.isArray(result.items) ||
        result.items.some(
          (item) =>
            !item ||
            typeof item.caseName !== 'string' ||
            typeof item.engineVersion !== 'string' ||
            typeof item.evaluationRunId !== 'string' ||
            typeof item.caseRevisionId !== 'string' ||
            !/^[a-f0-9]{64}$/.test(item.evaluationFingerprint) ||
            item.version !== 1 ||
            item.sourceState !== 'readable' ||
            ![
              'ai-cost-dashboard/decision-evaluation',
              'ai-cost-dashboard/decision-workflow-evaluation',
              'ai-cost-dashboard/token-supply-chain-evaluation',
            ].includes(item.format) ||
            !item.period ||
            typeof item.period.start !== 'string' ||
            typeof item.period.end !== 'string' ||
            typeof item.period.timeZone !== 'string' ||
            !Array.isArray(item.alternatives) ||
            item.alternatives.some(
              (alternative: Evaluation['alternatives'][number]) =>
                !alternative ||
                typeof alternative.alternativeRevisionId !== 'string' ||
                typeof alternative.alternativeName !== 'string',
            ),
        )
      )
        throw new Error('고정 평가 표시 계약 불일치')
      setState((old) => ({
        ...old,
        evaluations: {
          items: result.items,
          nextCursor: result.nextCursor,
          loading: false,
          error: null,
          errorDetails: null,
        },
      }))
    } catch (error) {
      if (
        abort.signal.aborted ||
        request !== evaluationRequest.current ||
        live.current !== requestContext
      )
        return
      const failure = readFailure(error)
      if (failure.denied) {
        caseAbort.current?.abort()
        ++caseRequest.current
        scopeDeniedCallback.current?.(failure.errorDetails)
      } else selectionFailureCallback.current?.()
      setState((old) => ({
        ...old,
        ...(failure.denied ? { accessDenied: true, caseId: null, cases: empty<Case>() } : {}),
        evaluations: {
          ...empty<Evaluation>(),
          error: failure.error,
          errorDetails: failure.errorDetails,
        },
      }))
    }
  }
  const start = useEffectEvent(() => {
    setState({
      context,
      accessDenied: false,
      caseId: null,
      cases: empty<Case>(),
      evaluations: empty<Evaluation>(),
    })
    void readCases()
  })
  const cancel = useEffectEvent(() => {
    caseAbort.current?.abort()
    evaluationAbort.current?.abort()
    ++caseRequest.current
    ++evaluationRequest.current
  })
  useEffect(() => {
    let alive = true
    queueMicrotask(() => {
      if (alive) start()
    })
    return () => {
      alive = false
      cancel()
    }
  }, [context, client])
  const visible =
    state.context === context
      ? state
      : {
          context,
          accessDenied: false,
          caseId: null,
          cases: empty<Case>(),
          evaluations: empty<Evaluation>(),
        }
  return {
    ...visible,
    selectCase: (caseId: string | null) => {
      evaluationAbort.current?.abort()
      ++evaluationRequest.current
      setState((old) => ({ ...old, caseId, evaluations: empty<Evaluation>() }))
      if (caseId) void readEvaluations(caseId)
    },
    reloadCases: () => readCases(),
    nextCases: () =>
      visible.cases.nextCursor ? readCases(visible.cases.nextCursor) : Promise.resolve(),
    reloadEvaluations: () => (visible.caseId ? readEvaluations(visible.caseId) : Promise.resolve()),
    nextEvaluations: () =>
      visible.caseId && visible.evaluations.nextCursor
        ? readEvaluations(visible.caseId, visible.evaluations.nextCursor)
        : Promise.resolve(),
    readEvaluations,
  }
}
