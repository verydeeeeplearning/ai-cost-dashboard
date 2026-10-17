'use client'
import { useState } from 'react'
import type { LocalPresentationBootstrap } from '@/application/enterprise/dtos/local-presentation'
import type { DecisionCaseViewDto } from '@/application/enterprise/dtos/decisions'
import type { DecisionEvaluationViewDto } from '@/application/enterprise/dtos/decision-commands'
import type { FixedDecisionReviewBasis } from '@/application/enterprise/dtos/fixed-decision-review-basis'
import { EnterpriseDecisionApiClient } from '@/infrastructure/api-client/enterprise-decision-api-client'
import { DecisionWorkspaceRecord } from '../decision-workspace-record'
import { DecisionWorkspaceReviewRequests } from '../decision-workspace-review-requests'
import { DecisionPreviewSummary } from '@/presentation/enterprise/decision-preview-summary'
import { ScreenPanel, ScreenNotice, ScreenLink } from '@/presentation/enterprise/screen-primitives'
import { ServerCommandErrorView } from '@/presentation/enterprise/server-command-error-view'
import { ServerCommandRecovery } from '@/presentation/enterprise/server-command-recovery'
import { platformScreenError } from '@/presentation/platform/platform-error'
import {
  serverWorkspaceApi,
  useServerCommand,
  useServerInitialLoad,
} from '../server/server-workspace-session'

const api = new EnterpriseDecisionApiClient(serverWorkspaceApi)
export function PresentationReviewClient({
  bootstrap,
  identityKey,
  caseHref,
}: {
  readonly bootstrap: LocalPresentationBootstrap
  readonly identityKey: string
  readonly caseHref: string
}) {
  const scope = { organizationId: bootstrap.organizationId, dataMode: 'demo' as const }
  const [fixed, setFixed] = useState<DecisionEvaluationViewDto | null>(null),
    [view, setView] = useState<DecisionCaseViewDto | null>(null),
    [denied, setDenied] = useState<string | null>(null)
  const command = useServerCommand(() => {
    setFixed(null)
    setView(null)
  })
  const load = async (signal: AbortSignal) => {
    setDenied(null)
    let runId = bootstrap.evaluationRunId
    if (!runId) {
      const current = await api.read(scope, bootstrap.caseId, { signal })
      signal.throwIfAborted()
      if (!current.currentDecisionRecordId) {
        setView(current)
        return
      }
      const selected = await api.readRecord(
        scope,
        bootstrap.caseId,
        current.currentDecisionRecordId,
        signal,
      )
      signal.throwIfAborted()
      runId = selected.evaluationRunId
    }
    const result = await api.readEvaluation(scope, bootstrap.caseId, runId, signal)
    const record = await api.read(scope, bootstrap.caseId, {
      revisionId: result.caseRevisionId,
      signal,
    })
    signal.throwIfAborted()
    if (
      bootstrap.expectedFingerprint &&
      result.document.fingerprint !== bootstrap.expectedFingerprint
    )
      throw new Error('고정 평가의 지문이 다릅니다.')
    setFixed(result)
    setView(record)
  }
  useServerInitialLoad(load, command.run)
  const basis: FixedDecisionReviewBasis | null =
    fixed && view
      ? {
          context: {
            ...scope,
            caseId: bootstrap.caseId,
            caseRevisionId: fixed.caseRevisionId,
            evaluationRunId: fixed.id,
          },
          basis: { fingerprint: fixed.document.fingerprint },
          table: fixed.document.result.alternativeResults.map((row) => ({
            alternativeRevisionId: row.alternativeRevisionId,
          })),
          decisionCase: view,
        }
      : null
  const inputHref = caseHref.replace(/&workspace=1/g, '') + '&edit=1'
  return (
    <>
      <ScreenPanel title={view?.revision.name ?? '안건 검토'}>
        <ServerCommandErrorView error={command.error} details={command.errorDetails} />
        {denied && <p role="alert">{denied}</p>}
        <ServerCommandRecovery
          error={command.error}
          errorDetails={command.errorDetails}
          busy={command.busy}
          onRead={() => void command.run(load)}
          onRetry={command.retry}
        />
        {view && (
          <>
            <p>{view.revision.purpose}</p>
            <p>
              {view.revision.period.start} ~ {view.revision.period.end}
            </p>
          </>
        )}
        {!fixed && view && (
          <>
            <ScreenNotice title="초안 입력">
              두 후보의 직접비·공수 조건을 저장한 뒤 비교 평가를 고정합니다. 검토와 선택은 별도
              기록입니다.
            </ScreenNotice>
            <ScreenLink href={inputHref}>초안의 업무 조건 입력</ScreenLink>
          </>
        )}
        {fixed && view && (
          <>
            <DecisionPreviewSummary
              view={view}
              preview={{
                caseRevisionId: fixed.caseRevisionId,
                previewFingerprint: fixed.document.fingerprint,
                document: fixed.document,
              }}
              evaluation={fixed}
            />
            <p>
              고정 평가 지문{' '}
              <span data-testid="presentation-review-fingerprint">
                {fixed.document.fingerprint}
              </span>
            </p>
          </>
        )}
      </ScreenPanel>
      {basis && (
        <>
          <DecisionWorkspaceReviewRequests
            api={serverWorkspaceApi}
            view={basis}
            identityKey={identityKey}
            onDenied={(error) => {
              setDenied(platformScreenError(error).message)
              setFixed(null)
              setView(null)
            }}
          />
          <DecisionWorkspaceRecord
            api={serverWorkspaceApi}
            view={basis}
            canRecord
            onDenied={(error) => {
              setDenied(platformScreenError(error).message)
              setFixed(null)
              setView(null)
            }}
          />
        </>
      )}
    </>
  )
}
