'use client'
import { useEffect, useState } from 'react'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { canonicalJson } from '@/application/mappers/canonical-json'
import {
  EnterpriseTcaLedgerApiClient,
  tcaServerLedgerDraft,
  type TcaServerLedger,
  type TcaServerLedgerDraft,
} from '@/infrastructure/api-client/enterprise-tca-ledger-api-client'
import { TcaLedgerEditor } from '@/presentation/enterprise/tca-ledger-editor'
import {
  ScreenPanel,
  ScreenNotice,
  ScreenAction,
} from '@/presentation/enterprise/screen-primitives'
import { ServerCommandErrorView } from '@/presentation/enterprise/server-command-error-view'
import { PlatformApiError } from '@/infrastructure/api-client/platform-api-client'
import { usePresentationEditGuard } from '@/presentation/enterprise/presentation-edit-guard'
import { usePresentationNavigation } from '@/presentation/enterprise/presentation-navigation-context'
import { serverPersistentCommandKey } from '../server/server-persistent-command-key'
import {
  serverWorkspaceApi,
  useServerCommand,
  rememberServerRef,
} from '../server/server-workspace-session'
const api = new EnterpriseTcaLedgerApiClient(serverWorkspaceApi)
export function sameFollowupCostScope(
  a: TcaServerLedgerDraft['boundary'],
  b: TcaServerLedgerDraft['boundary'],
) {
  return (
    canonicalJson([a.target, a.period, a.reportingCurrency]) ===
    canonicalJson([b.target, b.period, b.reportingCurrency])
  )
}
function blankActualCost(plan: TcaServerLedger): TcaServerLedgerDraft {
  const source = tcaServerLedgerDraft(plan)
  const first =
    source.lines.find((line) => line.inclusion === 'separate' && line.chargeType === 'charge') ??
    source.lines[0]
  if (!first) throw new Error('관측 원가의 입력 분류를 확인해 주세요.')
  const { unitCharge, sourceDecisionFact, ...fields } = {
    ...first,
    unitCharge: undefined,
    sourceDecisionFact: undefined,
  }
  void [unitCharge, sourceDecisionFact]
  const line = {
    ...fields,
    sourceLineKey: 'period-actual',
    originalAmount: {
      status: 'unknown' as const,
      reasonCode: 'AMOUNT_UNCONFIRMED',
      missingFields: ['amount'],
    },
    fx: null,
    quantity: null,
    rate: null,
    rateUnitQuantity: null,
    servicePeriod: source.boundary.period,
    cashDate: null,
    recognitionPolicy: 'as_reported' as const,
    recurrence: 'recurring' as const,
    chargeType: 'charge' as const,
    inclusion: 'separate' as const,
    includedInLineKey: null,
    evidence: [],
    tags: [],
    assumptions: ['기간 원가 입력'],
  }
  return {
    boundary: {
      ...source.boundary,
      expectedInputs: [{ key: line.sourceLineKey, categoryId: line.categoryId, required: true }],
    },
    lines: [line],
  }
}
export function PresentationMissingCostEditor({
  scope,
  plan,
  comparisonId,
  onCreated,
  onPendingChange,
}: {
  readonly scope: EnterpriseScope
  readonly plan: TcaServerLedger
  readonly comparisonId: string
  readonly onCreated: (value: TcaServerLedger) => void
  readonly onPendingChange: (pending: boolean) => void
}) {
  const [initial] = useState(() => blankActualCost(plan)),
    [draft, setDraft] = useState(initial),
    [dirty, setDirty] = useState(false),
    [uncertain, setUncertain] = useState(false),
    [formError, setFormError] = useState('')
  const navigation = usePresentationNavigation()
  const command = useServerCommand((error) =>
    setUncertain(!(error instanceof PlatformApiError && error.status >= 400 && error.status < 500)),
  )
  usePresentationEditGuard(dirty || uncertain, command.busy)
  useEffect(() => {
    onPendingChange(true)
    return () => onPendingChange(false)
  }, [onPendingChange])
  return (
    <ScreenPanel title="관측 원가 최초 입력">
      <ScreenNotice title="비용 자료 보완">
        같은 업무·기간·원가 범위의 금액을 입력합니다. 완료 건수와 성과는 자료를 확보한 뒤 별도로
        확인합니다.
      </ScreenNotice>
      <ServerCommandErrorView error={command.error} details={command.errorDetails} />
      {uncertain && (
        <ScreenAction unavailable={command.busy} onClick={command.retry}>
          같은 저장 요청으로 결과 확인
        </ScreenAction>
      )}
      {formError && <p role="alert">{formError}</p>}
      <fieldset disabled={command.busy || uncertain} style={{ border: 0, padding: 0, minWidth: 0 }}>
        <TcaLedgerEditor
          draft={draft}
          initial={initial}
          busy={command.busy}
          onChange={(value) => {
            setDraft(value)
            setDirty(true)
          }}
          onSave={(value) => {
            if (!sameFollowupCostScope(value.boundary, plan.boundary)) {
              setFormError('현재 비교와 같은 업무·기간·통화로 원가를 입력해 주세요.')
              return
            }
            setFormError('')
            void command.run(async (signal) => {
              const key = await serverPersistentCommandKey(
                `presentation-followup-cost:${scope.organizationId}:${scope.dataMode}:${navigation?.caseHref ?? comparisonId}:${comparisonId}`,
                value,
              )
              signal.throwIfAborted()
              const saved = await api.save(scope, value, null, key, signal)
              signal.throwIfAborted()
              rememberServerRef('followupMissingCostLedger', saved.ledgerId)
              rememberServerRef('followupActualCostLedgerRevision', saved.revision.id)
              setDirty(false)
              setUncertain(false)
              onCreated(saved)
            })
          }}
        />
      </fieldset>
    </ScreenPanel>
  )
}
