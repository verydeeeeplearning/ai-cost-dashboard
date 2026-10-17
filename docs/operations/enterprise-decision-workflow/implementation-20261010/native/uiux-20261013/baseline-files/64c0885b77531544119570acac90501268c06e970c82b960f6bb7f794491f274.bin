'use client'

import { decisionPeriodLabel } from '@/presentation/enterprise/decision-period-label'

import { DecisionHeaderTools } from './decision-header-tools'

import { useEffect, useMemo, useState } from 'react'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  DecisionFollowupView,
  ReadSupplyChainFollowupInput,
} from '@/application/enterprise/dtos/decision-followup'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { DecisionFollowupViewApiClient } from '@/infrastructure/api-client/decision-followup-view-api-client'
import { DecisionFollowupScreen } from '@/presentation/enterprise/decision-followup-screen'
import { EnterpriseShell } from '@/presentation/enterprise/enterprise-shell'
import {
  ScreenAction,
  ScreenPanel,
  formatScreenAmount,
} from '@/presentation/enterprise/screen-primitives'
import { platformScreenError } from '@/presentation/platform/platform-error'
import type { EnterpriseDerivedCsvApiClient } from '@/infrastructure/api-client/enterprise-derived-csv-api-client'
import { DecisionCsvDownload } from './decision-csv-download'
import { SyntheticCompanyApiClient } from '@/infrastructure/api-client/synthetic-company-api-client'
import { DecisionSyntheticSync } from './decision-synthetic-sync'

interface Props {
  readonly api: PlatformApiClient
  readonly csvApi?: EnterpriseDerivedCsvApiClient
  readonly scope: EnterpriseScope
  readonly caseId: string
  readonly decisionRecordId: string
  readonly identityKey: string
  readonly organizationName?: string
  readonly initialComparisonId?: string
  readonly onComparison?: (id: string | undefined) => void
  readonly supplyChain?: Omit<
    ReadSupplyChainFollowupInput,
    'scope' | 'caseId' | 'decisionRecordId' | 'comparisonId'
  >
}
export function DecisionFollowupClient(props: Props) {
  return (
    <FollowupTarget
      key={[
        props.identityKey,
        props.scope.organizationId,
        props.scope.dataMode,
        props.caseId,
        props.decisionRecordId,
        props.initialComparisonId,
        props.supplyChain?.contractVersion,
        props.supplyChain?.supplyChainEvaluationId,
        props.supplyChain?.supplyChainFingerprint,
        props.supplyChain?.alternativeRevisionId,
        props.supplyChain?.observationEvidenceRevisionId,
      ].join(':')}
      {...props}
    />
  )
}
function FollowupTarget({
  organizationName,
  identityKey,
  api,
  csvApi,
  scope,
  caseId,
  decisionRecordId,
  initialComparisonId,
  onComparison,
  supplyChain,
}: Props) {
  const contractVersion = supplyChain?.contractVersion,
    supplyChainEvaluationId = supplyChain?.supplyChainEvaluationId,
    supplyChainFingerprint = supplyChain?.supplyChainFingerprint,
    alternativeRevisionId = supplyChain?.alternativeRevisionId,
    observationEvidenceRevisionId = supplyChain?.observationEvidenceRevisionId
  const client = useMemo(() => new DecisionFollowupViewApiClient(api), [api])
  const company = useMemo(() => new SyntheticCompanyApiClient(api), [api])
  const [syncStatus, setSyncStatus] = useState('')
  const [view, setView] = useState<DecisionFollowupView | null>(null),
    [error, setError] = useState(''),
    [attempt, setAttempt] = useState(0)
  const [comparisonId, setComparisonId] = useState(initialComparisonId)
  useEffect(() => {
    const abort = new AbortController()
    void client
      .read(
        {
          scope: { organizationId: scope.organizationId, dataMode: scope.dataMode },
          caseId,
          decisionRecordId,
          comparisonId,
          ...(contractVersion &&
          supplyChainEvaluationId &&
          supplyChainFingerprint &&
          alternativeRevisionId
            ? {
                contractVersion,
                supplyChainEvaluationId,
                supplyChainFingerprint,
                alternativeRevisionId,
                ...(observationEvidenceRevisionId ? { observationEvidenceRevisionId } : {}),
              }
            : {}),
        },
        abort.signal,
      )
      .then((value) => {
        if (abort.signal.aborted) return
        const selected = value.comparisons.selected
        const plan = value.usagePlanBasis
        if (
          value.organizationId !== scope.organizationId ||
          value.dataMode !== scope.dataMode ||
          value.caseId !== caseId ||
          value.selection.id !== decisionRecordId ||
          value.selection.caseRevisionId !== value.caseRevision.id ||
          value.caseRevision.entityId !== caseId ||
          !/^[a-f0-9]{64}$/.test(value.evaluationFingerprint) ||
          (contractVersion
            ? !value.supplyChain ||
              value.selection.evaluationContractVersion !== contractVersion ||
              value.supplyChain.expectedEvaluation.id !== supplyChainEvaluationId ||
              value.supplyChain.expectedEvaluation.document.fingerprint !==
                supplyChainFingerprint ||
              value.supplyChain.alternativeRevisionId !== alternativeRevisionId ||
              value.selection.selectedAlternativeRevisionId !== alternativeRevisionId ||
              value.selection.evaluationRunId !== supplyChainEvaluationId ||
              (observationEvidenceRevisionId &&
                value.supplyChain.result.actual.appliedConfiguration?.evidenceRevisionId !==
                  observationEvidenceRevisionId)
            : Boolean(value.supplyChain)) ||
          (plan &&
            (!selected ||
              selected.selection.adjustedPlanLedgerRevisionId !== plan.ledgerRevisionId ||
              plan.syntheticDependency !== true ||
              plan.partialScope !== 'model_api_usage_only' ||
              !/^[a-f0-9]{64}$/.test(plan.sourceEvidenceHash) ||
              !['USD', 'KRW'].includes(plan.currency) ||
              !/^\d+(?:\.\d+)?$/.test(plan.monthlyAmount) ||
              !Number.isFinite(Date.parse(plan.declaredAt)) ||
              !Number.isFinite(Date.parse(plan.adoptedAt)))) ||
          (selected?.id ?? undefined) !== comparisonId ||
          (selected &&
            (selected.organizationId !== scope.organizationId ||
              selected.dataMode !== scope.dataMode ||
              selected.caseId !== caseId ||
              selected.caseRevisionId !== value.caseRevision.id ||
              selected.decisionRecordId !== decisionRecordId ||
              selected.evaluationRunId !== value.selection.evaluationRunId ||
              selected.evaluationFingerprint !== value.evaluationFingerprint))
        )
          throw new Error('실행·성과 자료의 고정 선택과 비교를 확인하지 못했습니다.')
        setView(value)
      })
      .catch((reason: unknown) => {
        if (!abort.signal.aborted) {
          setView(null)
          setSyncStatus('')
          setError(platformScreenError(reason).message)
        }
      })
    return () => abort.abort()
  }, [
    client,
    scope.organizationId,
    scope.dataMode,
    caseId,
    decisionRecordId,
    comparisonId,
    attempt,
    contractVersion,
    supplyChainEvaluationId,
    supplyChainFingerprint,
    alternativeRevisionId,
    observationEvidenceRevisionId,
  ])
  const homeHref = `/enterprise/${scope.organizationId}/decision-home?${new URLSearchParams({ dataMode: scope.dataMode })}`
  const reviewHref = view
    ? `/enterprise/${scope.organizationId}/decision-cases/${caseId}/review?${new URLSearchParams({ dataMode: scope.dataMode, evaluationRunId: view.selection.evaluationRunId, fingerprint: view.evaluationFingerprint, ...(contractVersion ? { contractVersion } : {}) })}`
    : ''
  return (
    <EnterpriseShell
      organizationLabel={organizationName}
      headerTools={
        <DecisionHeaderTools api={api} scope={scope} identityKey={identityKey} screen="D04" />
      }
      dto={{
        title: view?.caseRevision.name ?? '실행·성과 확인',
        periodLabel: view ? decisionPeriodLabel(view.caseRevision.period) : '고정 선택 확인',
        dataMode: scope.dataMode,
        actions: { freeze: { reason: '선택과 관측의 고정 자료를 확인합니다.' } },
      }}
      tabs={[]}
      activeArea="case"
      statusLabel="실행·성과 확인"
      readOnlyComparison={
        view ? { currency: view.caseRevision.currency, costBasis: 'multiple' } : null
      }
      navHrefs={{
        analysis: `/enterprise/${scope.organizationId}/analysis?dataMode=${scope.dataMode}`,
        home: homeHref,
        ...(view ? { case: reviewHref } : {}),
      }}
    >
      <ScreenAction
        onClick={() => {
          setView(null)
          setSyncStatus('')
          setError('')
          setAttempt((n) => n + 1)
        }}
      >
        현재 권한으로 다시 조회
      </ScreenAction>
      {syncStatus && <p role="status">{syncStatus}</p>}
      {error ? (
        <ScreenPanel title="실행·성과 자료를 불러오지 못했습니다">
          <p role="alert">{error}</p>
        </ScreenPanel>
      ) : !view ? (
        <p role="status">고정 선택과 현재 관측 권한을 확인하고 있습니다.</p>
      ) : (
        <>
          {scope.dataMode === 'demo' &&
            view.syntheticSyncProfileKey &&
            view.selection.selectedAlternativeRevisionId && (
              <DecisionSyntheticSync
                api={company}
                input={{
                  organizationId: scope.organizationId,
                  dataMode: scope.dataMode,
                  caseId,
                  decisionRecordId,
                  evaluationRunId: view.selection.evaluationRunId,
                  evaluationFingerprint: view.evaluationFingerprint,
                  alternativeRevisionId: view.selection.selectedAlternativeRevisionId,
                  profileKey: view.syntheticSyncProfileKey,
                }}
                onSaved={(result) => {
                  const settings = result.settings.settings
                  const plan = settings.profile?.usagePlan
                  const basis = plan
                    ? ` 사용료만 비교하는 참고 가정입니다. 월 API 사용료 계획 ${formatScreenAmount(plan.monthlyAmount)} ${plan.currency} · 선언일 ${plan.declaredAt.slice(0, 10)} · ${settings.preparedAt ? `채택일 ${settings.preparedAt.slice(0, 10)}` : '채택 시각 미확인'}. 전체 비용과 실현 성과는 별도로 확인합니다.`
                    : ''
                  const refresh =
                    result.sourceRefresh === 'received_facts_only'
                      ? '이미 받은 자료로 비교를 갱신했습니다.'
                      : '관측 자료를 다시 조회했습니다.'
                  const collected = result.collectedAt
                    ? ` 원천 확인 기록 ${result.collectedAt.slice(0, 10)}.`
                    : ' 원천 확인 시각은 미확인입니다.'
                  setSyncStatus(
                    (result.status === 'prepared_waiting_for_observation'
                      ? '관측 설정을 준비했습니다. 실제 관측 자료의 도착을 기다립니다. '
                      : '') +
                      refresh +
                      collected +
                      basis,
                  )
                  setView(null)
                  setError('')
                  setAttempt((n) => n + 1)
                }}
                onFailure={(reason) => {
                  setSyncStatus('')
                  setView(null)
                  setError(platformScreenError(reason).message)
                }}
              />
            )}
          {csvApi && view.comparisons.selected && (
            <DecisionCsvDownload
              key={view.comparisons.selected.payloadHash}
              label="선택한 비교 CSV 내려받기"
              download={(signal) =>
                csvApi.followup(
                  {
                    scope,
                    caseId,
                    decisionRecordId,
                    comparisonId: view.comparisons.selected!.id,
                    expectedComparisonHash: view.comparisons.selected!.payloadHash,
                  },
                  signal,
                )
              }
              onFailure={(reason) => {
                setSyncStatus('')
                setView(null)
                setError(platformScreenError(reason).message)
              }}
            />
          )}
          <DecisionFollowupScreen
            view={view}
            reviewHref={reviewHref}
            homeHref={homeHref}
            onComparison={(id) => {
              setSyncStatus('')
              setView(null)
              setError('')
              setComparisonId(id)
              onComparison?.(id)
            }}
          />
        </>
      )}
    </EnterpriseShell>
  )
}
