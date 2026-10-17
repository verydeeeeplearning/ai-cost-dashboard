'use client'

import { DecisionHeaderTools } from './decision-header-tools'

import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type { DecisionPortfolioView } from '@/application/enterprise/dtos/decision-portfolio'
import {
  DecisionPortfolioApiClient,
  type PortfolioEvaluationSelection,
} from '@/infrastructure/api-client/decision-portfolio-api-client'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { EnterpriseShell } from '@/presentation/enterprise/enterprise-shell'
import { DecisionPortfolioScreen } from '@/presentation/enterprise/decision-portfolio-screen'
import { ScreenAction, ScreenPanel } from '@/presentation/enterprise/screen-primitives'

export interface DecisionPortfolioClientProps {
  readonly api: PlatformApiClient
  readonly scope: EnterpriseScopeDto
  readonly identityKey: string
  readonly organizationName?: string
  readonly portfolioId: string
  readonly initialEvaluation?: PortfolioEvaluationSelection
  readonly initialComparison?: PortfolioEvaluationSelection
  readonly onSelection?: (
    evaluation: PortfolioEvaluationSelection | undefined,
    comparison: PortfolioEvaluationSelection | undefined,
  ) => void
}
export function DecisionPortfolioClient(props: DecisionPortfolioClientProps) {
  return (
    <PortfolioTarget
      key={`${props.identityKey}:${props.scope.organizationId}:${props.scope.dataMode}:${props.portfolioId}:${props.initialEvaluation?.id}:${props.initialEvaluation?.fingerprint}:${props.initialComparison?.id}:${props.initialComparison?.fingerprint}`}
      {...props}
    />
  )
}
function PortfolioTarget({
  organizationName,
  api,
  scope,
  identityKey,
  portfolioId,
  initialEvaluation,
  initialComparison,
  onSelection,
}: DecisionPortfolioClientProps) {
  const client = useMemo(() => new DecisionPortfolioApiClient(api), [api])
  const [view, setView] = useState<DecisionPortfolioView | null>(null),
    [busy, setBusy] = useState(true),
    [message, setMessage] = useState('')
  const selected = useRef(initialEvaluation),
    comparison = useRef(initialComparison),
    cursor = useRef<string | undefined>(undefined),
    request = useRef<AbortController | null>(null),
    active = useRef(true)
  const read = async (
    selection: PortfolioEvaluationSelection | undefined,
    compare: PortfolioEvaluationSelection | undefined,
    checkOnly = false,
    nextCursor = cursor.current,
  ) => {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    if (!checkOnly) setView(null)
    setMessage('')
    try {
      const value = await client.read(
        scope,
        portfolioId,
        selection,
        compare,
        controller.signal,
        nextCursor,
      )
      controller.signal.throwIfAborted()
      if (!active.current || request.current !== controller) return
      if (
        value.organizationId !== scope.organizationId ||
        value.dataMode !== scope.dataMode ||
        value.portfolio.identity.id !== portfolioId ||
        (selection
          ? value.evaluation?.id !== selection.id ||
            value.evaluation.document.fingerprint !== selection.fingerprint
          : value.evaluation !== null) ||
        (compare
          ? value.comparison?.evaluation.id !== compare.id ||
            value.comparison.evaluation.document.fingerprint !== compare.fingerprint
          : value.comparison !== null)
      )
        throw new Error('저장 조합의 대상과 고정 원천을 확인하지 못했습니다.')
      selected.current = selection
      comparison.current = compare
      cursor.current = nextCursor
      setView(value)
      if (!checkOnly) onSelection?.(selection, compare)
      return value
    } catch (error) {
      if (controller.signal.aborted || !active.current) return
      setView(null)
      setMessage(
        error instanceof Error
          ? `${error.message} 현재 자료와 열린 근거를 지웠습니다. 다시 조회하세요.`
          : '현재 자료와 열린 근거를 지웠습니다. 다시 조회하세요.',
      )
      throw error
    } finally {
      if (active.current && request.current === controller) {
        setBusy(false)
        request.current = null
      }
    }
  }
  const initialRead = useEffectEvent(
    () => void read(selected.current, comparison.current).catch(() => undefined),
  )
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
    }
  }, [])
  const choose = (id: string, asComparison = false) => {
    const item =
      view?.evaluations.items.find((entry) => entry.id === id) ??
      [view?.evaluation, view?.comparison?.evaluation].find((entry) => entry?.id === id)
    const next = item ? { id: item.id, fingerprint: item.document.fingerprint } : undefined
    void (asComparison ? read(selected.current, next) : read(next, undefined)).catch(
      () => undefined,
    )
  }
  return (
    <EnterpriseShell
      organizationLabel={organizationName}
      headerTools={
        <DecisionHeaderTools api={api} scope={scope} identityKey={identityKey} screen="X01" />
      }
      tabs={[]}
      readOnlyComparison={
        view ? { currency: view.portfolio.revision.currency, costBasis: 'multiple' } : null
      }
      activeArea="investment"
      dto={{
        title: '저장된 투자 조합',
        periodLabel: '고정 조합 평가 · 현재 권한 조회',
        dataMode: scope.dataMode,
        actions: { freeze: { reason: '저장 평가 조회는 투자 선택·한도 승인을 만들지 않습니다.' } },
      }}
      statusLabel={busy ? '조회 중' : '조합 검토'}
      navHrefs={{
        analysis: `/enterprise/${scope.organizationId}/analysis?dataMode=${scope.dataMode}`,
        home: `/enterprise/${scope.organizationId}/decision-home?dataMode=${scope.dataMode}`,
        investment: `/enterprise/${scope.organizationId}/portfolios/${portfolioId}/decision?dataMode=${scope.dataMode}`,
      }}
    >
      {view ? (
        <DecisionPortfolioScreen
          key={`${view.evaluation?.document.fingerprint}:${view.comparison?.evaluation.document.fingerprint}`}
          dto={view}
          busy={busy}
          onSelect={(id) => choose(id)}
          onCompare={(id) => choose(id, true)}
          onRefresh={() => {
            cursor.current = undefined
            void read(selected.current, comparison.current).catch(() => undefined)
          }}
          onNext={() => {
            if (view.evaluations.nextCursor)
              void read(
                selected.current,
                comparison.current,
                false,
                view.evaluations.nextCursor,
              ).catch(() => undefined)
          }}
          onCheckAccess={async () => {
            await read(selected.current, comparison.current, true)
          }}
        />
      ) : (
        <ScreenPanel title="저장된 조합 조회">
          <p role={message ? 'alert' : 'status'}>
            {message || '저장된 조합 평가 목록을 조회합니다.'}
          </p>
          <ScreenAction
            unavailable={busy}
            unavailableReason={'요청을 처리하고 있습니다.'}
            onClick={() => void read(selected.current, comparison.current).catch(() => undefined)}
          >
            다시 조회
          </ScreenAction>
        </ScreenPanel>
      )}
    </EnterpriseShell>
  )
}
