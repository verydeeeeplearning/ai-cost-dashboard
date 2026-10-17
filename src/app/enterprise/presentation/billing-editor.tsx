'use client'
import { useState } from 'react'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { PresentationHubBootstrap } from '@/application/enterprise/dtos/presentation-hub'
import type { BillingImportDetailDto } from '@/application/platform/dtos/billing'
import type { BillingScopeComparisonDto } from '@/application/enterprise/dtos/billing-scope-comparison'
import {
  EnterpriseBillingScopeApiClient,
  type BillingMappingView,
} from '@/infrastructure/api-client/enterprise-billing-scope-api-client'
import {
  ScreenAction,
  ScreenPanel,
  ScreenNotice,
  ScreenTable,
} from '@/presentation/enterprise/screen-primitives'
import { ServerCommandErrorView } from '@/presentation/enterprise/server-command-error-view'
import { ServerCommandRecovery } from '@/presentation/enterprise/server-command-recovery'
import { usePresentationEditGuard } from '@/presentation/enterprise/presentation-edit-guard'
import {
  serverWorkspaceApi,
  useServerCommand,
  useServerInitialLoad,
} from '../server/server-workspace-session'

const api = new EnterpriseBillingScopeApiClient(serverWorkspaceApi)
interface Inputs {
  readonly fixtureId: string
  readonly provider: 'openai'
  readonly mixedCsv: string
  readonly invoiceCsv: string
}
export function PresentationBillingEditor({
  scope,
  bootstrap,
  initial,
}: {
  readonly scope: EnterpriseScope
  readonly bootstrap: PresentationHubBootstrap
  readonly initial: BillingMappingView
}) {
  const [inputs, setInputs] = useState<Inputs | null>(null),
    [kind, setKind] = useState<'mixed' | 'invoice'>('mixed'),
    [imported, setImported] = useState<BillingImportDetailDto | null>(null),
    [comparison, setComparison] = useState<BillingScopeComparisonDto | null>(null)
  const command = useServerCommand((error) => {
    if (
      error &&
      typeof error === 'object' &&
      'status' in error &&
      [401, 403, 404].includes(Number(error.status))
    ) {
      setInputs(null)
      setImported(null)
      setComparison(null)
    }
  })
  usePresentationEditGuard(false, command.busy)
  const load = async (signal: AbortSignal) => {
    const query = new URLSearchParams({
      organizationId: scope.organizationId,
      dataMode: 'demo',
      presentationSession: bootstrap.sessionId,
      dataset: bootstrap.datasetVersion,
      case: 'CS-G06',
      action: 'billing-inputs',
    })
    const source = await serverWorkspaceApi.request<Inputs>(
      '/api/enterprise/presentation?' + query,
      { signal },
    )
    const mapping = await api.read(scope, initial.mappingId, undefined, signal),
      result = await api.compare(scope, mapping.revision.id, 'cost_only', undefined, signal)
    signal.throwIfAborted()
    setInputs(source)
    setComparison(result)
  }
  useServerInitialLoad(load, command.run)
  const cost = comparison?.costComparison
  return (
    <ScreenPanel title="같은 비용의 표현 확인">
      <ScreenNotice title="사용 추정과 청구의 중복">
        같은 비용 사건의 사용 추정100 USD와 청구110 USD를 함께 더하지 않습니다. 두 표현이 섞인
        원문을 먼저 검증하고, 비교에 사용할 청구 표현만 선택합니다.
      </ScreenNotice>
      <ServerCommandErrorView error={command.error} details={command.errorDetails} />
      <ServerCommandRecovery
        error={command.error}
        errorDetails={command.errorDetails}
        busy={command.busy}
        onRead={() => void command.run(load)}
        onRetry={command.retry}
      />
      <label>
        검증할 비용 표현
        <select
          disabled={!inputs || command.busy}
          value={kind}
          onChange={(e) => {
            setKind(e.target.value as typeof kind)
            setImported(null)
          }}
        >
          <option value="mixed">사용 추정과 청구가 섞인 원문</option>
          <option value="invoice">청구 표현만 선택</option>
        </select>
      </label>
      <ScreenAction
        unavailable={!inputs || command.busy}
        unavailableReason="현재 권한으로 원천을 읽고 있습니다."
        onClick={() =>
          void command.run(async (signal) => {
            if (!inputs) return
            if (kind === 'mixed') {
              await serverWorkspaceApi.request(
                `/api/organizations/${scope.organizationId}/billing/imports`,
                {
                  method: 'POST',
                  body: {
                    provider: inputs.provider,
                    fileName: '비용-표현-검토.csv',
                    content: inputs.mixedCsv,
                  },
                  idempotencyKey: command.key('billing-mixed', inputs.fixtureId),
                  signal,
                },
              )
              throw new Error('혼합 비용 표현의 검증 결과를 다시 확인해 주세요.')
            }
            const result = await api.preview(
              scope,
              inputs.fixtureId,
              command.key('billing-invoice', inputs.fixtureId),
              signal,
            )
            const fresh = await api.readImport(result.import.id, signal)
            signal.throwIfAborted()
            setImported(fresh)
          })
        }
      >
        비용 원문 검증·미리보기
      </ScreenAction>
      {imported && (
        <>
          <p>
            청구 {imported.import.rowCount}행 ·{' '}
            {imported.import.status.startsWith('confirmed') ? '확정 자료' : '검증 자료'}
          </p>
          <ScreenTable label="선택한 청구 표현" headings={['행', '금액', '통화', '원천 오류']}>
            {imported.records.map((row) => (
              <tr key={row.rowNumber}>
                <td>{row.rowNumber}</td>
                <td>{row.amount ?? '미확인'}</td>
                <td>{row.currency ?? '미확인'}</td>
                <td>{row.issues.length ? '검증 필요' : '없음'}</td>
              </tr>
            ))}
          </ScreenTable>
          <ScreenAction
            unavailable={
              command.busy ||
              imported.import.status !== 'previewed' ||
              !imported.confirmable.complete
            }
            unavailableReason={
              imported.import.status.startsWith('confirmed')
                ? '이미 확정한 같은 원문입니다. 기존 자료를 보존합니다.'
                : '검증을 통과한 원문이 필요합니다.'
            }
            onClick={() =>
              void command.run(async (signal) => {
                const input = {
                  fileHash: imported.import.fileHash,
                  expectedCurrentImportIds: imported.overlap.currentImportIds,
                  replace: false,
                }
                const saved = await api.confirm(
                  imported.import.id,
                  input,
                  command.key('billing-confirm', { id: imported.import.id, ...input }),
                  signal,
                )
                signal.throwIfAborted()
                setImported(saved)
              })
            }
          >
            선택한 청구 확정
          </ScreenAction>
        </>
      )}
      {cost?.status === 'calculated' ? (
        <p data-testid="presentation-billing-comparison">
          계획 {cost.planned} {cost.currency} · 선택 청구 {cost.actual} {cost.currency} · 차이{' '}
          {cost.delta} {cost.currency}
        </p>
      ) : (
        <p>같은 원가 범위의 비교 근거가 필요합니다.</p>
      )}
    </ScreenPanel>
  )
}
