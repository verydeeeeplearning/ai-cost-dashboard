'use client'

import { decisionPeriodLabel } from '@/presentation/enterprise/decision-period-label'

import { DecisionHeaderTools } from './decision-header-tools'

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { StoredSupplyChainEvaluation } from '@/application/enterprise/dtos/supply-chain-evaluation'
import type { DecisionReviewView } from '@/application/enterprise/dtos/decision-review'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { DecisionReviewViewApiClient } from '@/infrastructure/api-client/decision-review-view-api-client'
import { DecisionReviewScreen } from '@/presentation/enterprise/decision-review-screen'
import { EnterpriseShell } from '@/presentation/enterprise/enterprise-shell'
import { ScreenAction, ScreenPanel } from '@/presentation/enterprise/screen-primitives'
import { platformScreenError } from '@/presentation/platform/platform-error'
import { DecisionWorkspaceRecord } from './decision-workspace-record'
import { DecisionWorkspaceReviewRequests } from './decision-workspace-review-requests'
import { DecisionInvestmentCommands } from './decision-investment-commands'
import { DecisionMacroInvestment, type DecisionMacroSelection } from './decision-macro-investment'
import editor from '@/presentation/enterprise/enterprise-editor.module.css'
import shared from '@/presentation/enterprise/screens.module.css'

interface Props {
  readonly api: PlatformApiClient
  readonly scope: EnterpriseScope
  readonly caseId: string
  readonly evaluationRunId: string
  readonly fingerprint: string
  readonly contractVersion?: 'token-supply-chain/1'
  readonly identityKey: string
  readonly organizationName?: string
  readonly writerEnabled: boolean
  readonly initialPaymentClassificationId?: string
  readonly onPaymentClassification?: (id: string | undefined) => void
  readonly initialMacroSelection?: DecisionMacroSelection
  readonly onMacroSelection?: (selection: DecisionMacroSelection) => void
  readonly canPrepareCompanyPolicy?: boolean
}
const isSupplyChainEvaluation = (
  evaluation: DecisionReviewView['evaluation'],
): evaluation is StoredSupplyChainEvaluation =>
  evaluation.document.format === 'ai-cost-dashboard/token-supply-chain-evaluation'
export function DecisionReviewClient(props: Props) {
  return (
    <ReviewTarget
      key={[
        props.identityKey,
        props.scope.organizationId,
        props.scope.dataMode,
        props.caseId,
        props.evaluationRunId,
        props.fingerprint,
        props.contractVersion,
        props.writerEnabled,
        props.initialPaymentClassificationId,
      ].join(':')}
      {...props}
    />
  )
}
function ReviewTarget({
  organizationName,
  api,
  scope,
  caseId,
  evaluationRunId,
  fingerprint,
  contractVersion,
  identityKey,
  writerEnabled,
  initialPaymentClassificationId,
  onPaymentClassification,
  initialMacroSelection,
  onMacroSelection,
  canPrepareCompanyPolicy = false,
}: Props) {
  const client = useMemo(() => new DecisionReviewViewApiClient(api), [api])
  const [view, setView] = useState<DecisionReviewView | null>(null),
    [error, setError] = useState(''),
    [attempt, setAttempt] = useState(0)
  const [paymentClassificationId, setPaymentClassificationId] = useState(
    initialPaymentClassificationId,
  )
  const [investmentKey, setInvestmentKey] = useState('')
  const denied = useCallback((reason: unknown) => {
    setView(null)
    setError(platformScreenError(reason).message)
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    void client
      .read(
        { organizationId: scope.organizationId, dataMode: scope.dataMode },
        caseId,
        evaluationRunId,
        fingerprint,
        controller.signal,
        paymentClassificationId,
        contractVersion,
      )
      .then((value) => {
        if (controller.signal.aborted) return
        if (
          value.contractVersion !== contractVersion ||
          (value.evaluation.document.format ===
            'ai-cost-dashboard/token-supply-chain-evaluation') !==
            (contractVersion === 'token-supply-chain/1') ||
          value.organizationId !== scope.organizationId ||
          value.dataMode !== scope.dataMode ||
          value.caseId !== caseId ||
          value.evaluation.id !== evaluationRunId ||
          value.evaluation.document.fingerprint !== fingerprint ||
          value.evaluation.caseRevisionId !== value.caseRevision.id ||
          (value.workspace &&
            (value.workspace.context.caseId !== caseId ||
              value.workspace.context.evaluationRunId !== evaluationRunId ||
              value.workspace.basis.fingerprint !== fingerprint))
        )
          throw new Error('검토 화면의 고정 평가를 확인하지 못했습니다.')
        const selected = value.g06.paymentClassifications.selected
        if (
          (selected?.id ?? undefined) !== paymentClassificationId ||
          (selected &&
            (selected.organizationId !== scope.organizationId ||
              selected.dataMode !== scope.dataMode ||
              selected.caseRevisionId !== value.caseRevision.id ||
              selected.evaluationRunId !== evaluationRunId ||
              selected.evaluationFingerprint !== fingerprint))
        )
          throw new Error('지급 분류의 고정 평가를 확인하지 못했습니다.')
        setView(value)
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) denied(reason)
      })
    return () => controller.abort()
  }, [
    client,
    scope.organizationId,
    scope.dataMode,
    caseId,
    evaluationRunId,
    fingerprint,
    contractVersion,
    attempt,
    denied,
    paymentClassificationId,
  ])
  const reviewTarget = view
    ? (view.workspace ?? (isSupplyChainEvaluation(view.evaluation) ? view.evaluation : null))
    : null
  const investment = view?.relatedInvestments.find(
    (item) => `${item.portfolio.identity.id}:${item.evaluation?.id}` === investmentKey,
  )
  const workspaceQuery = new URLSearchParams({
    dataMode: scope.dataMode,
    evaluationRunId,
    fingerprint,
  })
  if (contractVersion) workspaceQuery.set('contractVersion', contractVersion)
  if (paymentClassificationId)
    workspaceQuery.set('paymentClassificationId', paymentClassificationId)
  if (initialMacroSelection) {
    workspaceQuery.set('macroAlternativeId', initialMacroSelection.alternativeRevisionId)
    if (initialMacroSelection.policyId)
      workspaceQuery.set('macroPolicyId', initialMacroSelection.policyId)
  }
  const workspaceHref = `/enterprise/${scope.organizationId}/decision-cases/${caseId}/workspace?${workspaceQuery}`
  return (
    <EnterpriseShell
      organizationLabel={organizationName}
      headerTools={
        <DecisionHeaderTools api={api} scope={scope} identityKey={identityKey} screen="D03" />
      }
      dto={{
        title: view?.caseRevision.name ?? '결정 검토',
        periodLabel: view ? decisionPeriodLabel(view.caseRevision.period) : '고정 평가 확인',
        dataMode: scope.dataMode,
        actions: { freeze: { reason: '저장된 고정 평가를 검토합니다.' } },
      }}
      tabs={[]}
      activeArea="case"
      statusLabel="결정 검토"
      readOnlyComparison={
        view ? { currency: view.caseRevision.currency, costBasis: 'multiple' } : null
      }
      navHrefs={{
        analysis: `/enterprise/${scope.organizationId}/analysis?dataMode=${scope.dataMode}`,
        home: `/enterprise/${scope.organizationId}/decision-home?dataMode=${scope.dataMode}`,
        ...(view?.workspace
          ? { case: workspaceHref, cost: `${workspaceHref}#decision-comparison` }
          : {}),
      }}
    >
      <ScreenAction
        onClick={() => {
          setView(null)
          setError('')
          setAttempt((n) => n + 1)
        }}
      >
        현재 권한으로 다시 조회
      </ScreenAction>
      {error ? (
        <ScreenPanel title="검토 자료를 불러오지 못했습니다">
          <p role="alert">{error}</p>
        </ScreenPanel>
      ) : !view ? (
        <p role="status">고정 평가와 현재 권한을 확인하고 있습니다.</p>
      ) : (
        <>
          <DecisionReviewScreen
            view={view}
            workspaceHref={workspaceHref}
            onPaymentClassification={(id) => {
              setView(null)
              setError('')
              setPaymentClassificationId(id)
              onPaymentClassification?.(id)
            }}
          />
          {view.workspace && (
            <DecisionMacroInvestment
              api={api}
              view={view.workspace}
              initialSelection={initialMacroSelection}
              onSelection={onMacroSelection}
              canPrepare={canPrepareCompanyPolicy}
              onDenied={denied}
            />
          )}
          {view.relatedInvestments.length > 0 && (
            <div className={`${editor.stack} ${shared.form}`}>
              <label>
                승인·예산을 검토할 투자 조합
                <select
                  value={investmentKey}
                  onChange={(event) => setInvestmentKey(event.target.value)}
                >
                  <option value="">고정 투자 조합을 선택하세요</option>
                  {view.relatedInvestments
                    .filter((item) => item.evaluation)
                    .map((item) => (
                      <option
                        key={`${item.portfolio.identity.id}:${item.evaluation!.id}`}
                        value={`${item.portfolio.identity.id}:${item.evaluation!.id}`}
                      >
                        {item.portfolio.revision.name} · {item.portfolio.revision.purpose} ·{' '}
                        {item.portfolio.revision.currency} · {item.portfolio.revision.period.start}{' '}
                        ~ {item.portfolio.revision.period.end} ·{' '}
                        {item.current.matchesAuthorizedEvaluation
                          ? '같은 평가 승인'
                          : '승인 문맥 확인 필요'}{' '}
                        · {item.evaluation!.createdAt}
                      </option>
                    ))}
                </select>
              </label>
            </div>
          )}
          {investment?.evaluation && (
            <DecisionInvestmentCommands
              api={api}
              scope={scope}
              identityKey={identityKey}
              portfolioId={investment.portfolio.identity.id}
              evaluation={{
                id: investment.evaluation.id,
                fingerprint: investment.evaluation.document.fingerprint,
              }}
              onDenied={denied}
              onSaved={() => setAttempt((value) => value + 1)}
            />
          )}
          {reviewTarget && (
            <>
              <DecisionWorkspaceRecord
                api={api}
                view={reviewTarget}
                canRecord={writerEnabled && view.actions.recordSelection.allowed}
                onDenied={denied}
              />
              <DecisionWorkspaceReviewRequests
                api={api}
                view={reviewTarget}
                identityKey={identityKey}
                onDenied={denied}
              />
            </>
          )}
        </>
      )}
    </EnterpriseShell>
  )
}
