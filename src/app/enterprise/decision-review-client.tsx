'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionReviewView } from '@/application/enterprise/dtos/decision-review'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { DecisionReviewViewApiClient } from '@/infrastructure/api-client/decision-review-view-api-client'
import { DecisionReviewScreen } from '@/presentation/enterprise/decision-review-screen'
import { EnterpriseShell } from '@/presentation/enterprise/enterprise-shell'
import { ScreenAction, ScreenPanel } from '@/presentation/enterprise/screen-primitives'
import { platformScreenError } from '@/presentation/platform/platform-error'
import { DecisionWorkspaceRecord } from './decision-workspace-record'
import { DecisionWorkspaceReviewRequests } from './decision-workspace-review-requests'

interface Props {
  readonly api: PlatformApiClient
  readonly scope: EnterpriseScope
  readonly caseId: string
  readonly evaluationRunId: string
  readonly fingerprint: string
  readonly identityKey: string
  readonly writerEnabled: boolean
}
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
        props.writerEnabled,
      ].join(':')}
      {...props}
    />
  )
}
function ReviewTarget({
  api,
  scope,
  caseId,
  evaluationRunId,
  fingerprint,
  identityKey,
  writerEnabled,
}: Props) {
  const client = useMemo(() => new DecisionReviewViewApiClient(api), [api])
  const [view, setView] = useState<DecisionReviewView | null>(null),
    [error, setError] = useState(''),
    [attempt, setAttempt] = useState(0)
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
      )
      .then((value) => {
        if (controller.signal.aborted) return
        if (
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
    attempt,
    denied,
  ])
  const workspaceHref = `/enterprise/${scope.organizationId}/decision-cases/${caseId}/workspace?${new URLSearchParams({ dataMode: scope.dataMode, evaluationRunId, fingerprint })}`
  return (
    <EnterpriseShell
      dto={{
        title: view?.caseRevision.name ?? '결정 검토',
        periodLabel: view
          ? `${view.caseRevision.period.start} ~ ${view.caseRevision.period.end}`
          : '고정 평가 확인',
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
        home: `/enterprise/${scope.organizationId}/decisions?dataMode=${scope.dataMode}`,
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
          <DecisionReviewScreen view={view} workspaceHref={workspaceHref} />
          {view.workspace && (
            <>
              <DecisionWorkspaceRecord
                api={api}
                view={view.workspace}
                canRecord={writerEnabled && view.actions.recordSelection.allowed}
                onDenied={denied}
              />
              <DecisionWorkspaceReviewRequests
                api={api}
                view={view.workspace}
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
