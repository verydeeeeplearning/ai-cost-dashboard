'use client'
import { ServerCommandErrorView } from '@/presentation/enterprise/server-command-error-view'
import { useState } from 'react'
import type { ResultDocument3 } from '@/application/tca/documents'
import type { TcaEvaluationView } from '@/application/tca/evaluations'
import type { MeasurementDatasetViewDto } from '@/application/enterprise/dtos/observations'
import type { EconomicEvaluationRevision } from '@/domain/enterprise/economic-evaluation'
import type { BillingScopeComparisonDto } from '@/application/enterprise/dtos/billing-scope-comparison'
import type { BillingMappingView } from '@/infrastructure/api-client/enterprise-billing-scope-api-client'
import {
  EnterpriseBillingLedgerApiClient,
  type BillingNativeLedgerView,
} from '@/infrastructure/api-client/enterprise-billing-ledger-api-client'
import { EnterpriseObservationApiClient } from '@/infrastructure/api-client/enterprise-observation-api-client'
import { EnterpriseTcaApiClient } from '@/infrastructure/api-client/enterprise-tca-api-client'
import { EnterprisePostFileClient } from '@/infrastructure/api-client/enterprise-post-file-client'
import {
  ScreenAction,
  ScreenNotice,
  ScreenPanel,
} from '@/presentation/enterprise/screen-primitives'
import { ScreenDialog } from '@/presentation/enterprise/screen-dialog'
import { TcaResultDetail } from '@/presentation/enterprise/tca-result-detail'
import { ServerEconomicEvaluationResult } from './server-economic-evaluation-result'
import { ServerReviewOutputPanel } from './server-review-output-client'
import type { ServerWorkspaceBootstrap } from './server-workspace-types'
import {
  billingLedgerInput,
  billingLedgerMatchesMapping,
  billingLedgerScenario,
} from './billing-native-ledger'
import {
  serverWorkspaceApi,
  localSyntheticToken,
  useServerCommand,
  useServerInitialLoad,
  serverRef,
  rememberServerRef,
} from './server-workspace-session'
import { serverPersistentCommandKey } from './server-persistent-command-key'
const ledgers = new EnterpriseBillingLedgerApiClient(serverWorkspaceApi),
  observations = new EnterpriseObservationApiClient(serverWorkspaceApi),
  files = new EnterprisePostFileClient({ getToken: localSyntheticToken }),
  tca = new EnterpriseTcaApiClient(serverWorkspaceApi, (path, body, signal) =>
    files.download(path, body, signal),
  )
export function ServerBillingNativeLedgerPanel({
  bootstrap: b,
  mapping,
  comparison,
  join,
}: {
  readonly bootstrap: ServerWorkspaceBootstrap
  readonly mapping: BillingMappingView
  readonly comparison: BillingScopeComparisonDto | null
  readonly join: 'cost_only' | 'cost_outcome_value'
}) {
  const scope = {
      organizationId: mapping.revision.organizationId,
      dataMode: mapping.revision.dataMode,
    },
    [native, setNative] = useState<BillingNativeLedgerView | null>(null),
    [dataset, setDataset] = useState<MeasurementDatasetViewDto | null>(null),
    [preview, setPreview] = useState<ResultDocument3 | null>(null),
    [view, setView] = useState<TcaEvaluationView | null>(null),
    [economic, setEconomic] = useState<EconomicEvaluationRevision | null>(null),
    [investment, setInvestment] = useState('100'),
    [csv, setCsv] = useState(''),
    [dialog, setDialog] = useState<'ledger' | 'tc' | 'economic' | null>(null)
  const prefix = `billing-native:${scope.organizationId}:${mapping.mappingId}`
  const command = useServerCommand(() => {
    setNative(null)
    setDataset(null)
    setPreview(null)
    setView(null)
    setEconomic(null)
    setCsv('')
    setDialog(null)
  })
  const loadDataset = async (signal: AbortSignal) => {
    const pin = mapping.revision.outcome
    const saved = pin ? await observations.readDataset(scope, pin.id, signal) : null
    if (
      saved &&
      (saved.revision.serviceId !== mapping.revision.serviceId ||
        saved.revision.definitionRevisionId !== mapping.revision.definition.id ||
        saved.revision.payloadHash !== pin?.payloadHash)
    )
      throw new Error('청구 mapping과 성과 자료가 다릅니다.')
    signal.throwIfAborted()
    setDataset(saved)
    return saved
  }
  const load = async (signal: AbortSignal) => {
    const id = serverRef(`${prefix}:ledger`),
      run = serverRef(`${prefix}:tc`),
      economicId = serverRef(`${prefix}:economic`)
    if (id) setNative(await ledgers.read(scope, id, signal))
    await loadDataset(signal)
    if (run) setView(await tca.read(scope, run, signal))
    if (economicId) {
      const v = await observations.readEconomic(scope, economicId, signal)
      if (
        v.revision.recordKind !== 'economic_evaluation' ||
        v.revision.serviceId !== mapping.revision.serviceId
      )
        throw new Error('청구 업무의 고정 경제성 결과가 아닙니다.')
      setEconomic(v.revision)
    }
    signal.throwIfAborted()
  }
  useServerInitialLoad(load, command.run)
  const current = native && billingLedgerMatchesMapping(native, mapping)
  const save = () =>
    command.run(async (signal) => {
      if (dialog === 'ledger') {
        if (!comparison) throw new Error('현재 청구 비교 지문을 조회해 주세요.')
        const body = billingLedgerInput(mapping, comparison.dataFingerprint, join, native),
          key = await serverPersistentCommandKey(`${prefix}:materialize`, body),
          saved = await ledgers.materialize(scope, mapping.mappingId, body, key, signal)
        if (!billingLedgerMatchesMapping(saved, mapping))
          throw new Error('서버 원장과 고정 청구 mapping이 다릅니다.')
        signal.throwIfAborted()
        setNative(saved)
        setPreview(null)
        setView(null)
        setEconomic(null)
        setCsv('')
        rememberServerRef(`${prefix}:ledger`, saved.revision.id)
        await loadDataset(signal)
      } else if (dialog === 'tc') {
        if (!preview || !native || !current)
          throw new Error('현재 청구 원장의 TC 미리보기가 필요합니다.')
        const body = { scenario: preview.scenario, previewFingerprint: preview.fingerprint },
          key = await serverPersistentCommandKey(`${prefix}:freeze`, body),
          saved = await tca.freeze(scope, body, key, signal),
          next = await tca.read(scope, saved.id, signal)
        signal.throwIfAborted()
        setView(next)
        setPreview(null)
        rememberServerRef(`${prefix}:tc`, saved.id)
        if (!serverRef(`${prefix}:first-tc`)) rememberServerRef(`${prefix}:first-tc`, saved.id)
      } else if (dialog === 'economic') {
        if (!native || !dataset || !current)
          throw new Error('현재 청구 원장과 명시 연결된 성과 자료가 필요합니다.')
        const body = {
            serviceId: mapping.revision.serviceId,
            costLedgerRevisionId: native.revision.id,
            outcomeDatasetRevisionId: dataset.revision.id,
            valueRevisionIds: mapping.revision.values.map((v) => v.id),
            investmentAssumption: investment.trim() || null,
          },
          key = await serverPersistentCommandKey(`${prefix}:economic`, body),
          saved = await observations.evaluateEconomic(scope, body, key, signal),
          next = await observations.readEconomic(scope, saved.id, signal)
        if (
          next.revision.recordKind !== 'economic_evaluation' ||
          next.revision.document.manifest.costLedgerRevisionId !== native.revision.id ||
          next.revision.document.manifest.outcomeDatasetRevisionId !== dataset.revision.id
        )
          throw new Error('서버 경제성 manifest가 선택한 청구 원장·성과와 다릅니다.')
        signal.throwIfAborted()
        setEconomic(next.revision)
        rememberServerRef(`${prefix}:economic`, saved.id)
        if (!serverRef(`${prefix}:first-economic`))
          rememberServerRef(`${prefix}:first-economic`, saved.id)
      }
      setDialog(null)
    })
  return (
    <>
      <ScreenPanel title="청구 원장 고정·새 TC·경제성">
        <ScreenNotice title="선택 청구를 새 기간 비용 원장으로 저장">
          고정 원문·mapping·현재 청구 지문을 서버가 대조합니다. 계획 원장은 보존합니다. 지급 근거가
          없어 현금 일자는 미확인이고 다른 포함 비용의 누락은 남습니다.
        </ScreenNotice>
        <ServerCommandErrorView error={command.error} details={command.errorDetails} />
        <ScreenAction
          unavailable={command.busy || !comparison}
          unavailableReason={
            command.busy ? '요청을 처리하고 있습니다.' : '청구 비교 결과를 먼저 확인하세요.'
          }
          onClick={() => setDialog('ledger')}
        >
          청구 native 원장 저장·정정 확인
        </ScreenAction>
        <ScreenAction
          unavailable={command.busy}
          unavailableReason={'요청을 처리하고 있습니다.'}
          onClick={() => void command.run(load)}
        >
          청구 native 고정 결과 현재 조회
        </ScreenAction>
        {command.error && (
          <ScreenAction
            unavailable={command.busy}
            unavailableReason={'요청을 처리하고 있습니다.'}
            onClick={command.retry}
          >
            같은 청구 native 요청 재시도
          </ScreenAction>
        )}
        {native && (
          <div data-testid="billing-native-ledger">
            <p>
              원장 {native.ledgerId} · 개정 {native.revision.id} · generation {native.generation} ·
              boundary {native.boundary.id} · {native.boundary.recognitionBasis}
            </p>
            <p>
              mapping {native.materialization.binding.mapping.id} · bindingHash{' '}
              {native.materialization.bindingHash} · 현재 선택 매핑{' '}
              {current ? '일치' : '이전 고정 자료'}
            </p>
            {native.revision.lines.map((line) => (
              <p key={line.id}>
                {line.sourceLineKey} ·{' '}
                {line.originalAmount.status === 'calculated'
                  ? `${line.originalAmount.value.amount} ${line.originalAmount.value.currency}`
                  : line.originalAmount.reasonCode}{' '}
                · 현금 일자 {line.cashDate ?? '미확인'} · {line.origin} · {line.evidenceLevel} ·
                hash {line.payloadHash}
              </p>
            ))}
          </div>
        )}
        <ScreenAction
          unavailable={command.busy || !current}
          unavailableReason={
            command.busy ? '요청을 처리하고 있습니다.' : '현재 고정 기록를 먼저 확인하세요.'
          }
          onClick={() =>
            void command.run(async (signal) => {
              if (!native) throw new Error('청구 원장 필요')
              const selected = await loadDataset(signal),
                scenario = billingLedgerScenario(
                  b.scenario,
                  native,
                  b.billingObservation?.definition,
                  selected?.revision ?? null,
                ),
                p = await tca.preview(scope, scenario, signal)
              signal.throwIfAborted()
              setPreview(p)
              setCsv('')
            })
          }
        >
          청구 원장의 새 TC 미리보기
        </ScreenAction>
        <ScreenAction
          unavailable={command.busy || !preview || !current}
          unavailableReason={
            command.busy
              ? '요청을 처리하고 있습니다.'
              : !preview
                ? '현재 미리보기를 먼저 확인하세요.'
                : '현재 고정 기록를 먼저 확인하세요.'
          }
          onClick={() => setDialog('tc')}
        >
          청구 새 TC 고정 확인
        </ScreenAction>
        {preview && (
          <div data-testid="billing-native-tc-preview">
            <TcaResultDetail document={preview} preview />
          </div>
        )}
        {view && (
          <div data-testid="billing-native-tc">
            <p>
              run {view.runId} · fingerprint {view.fingerprint} · {view.access}
            </p>
            {view.document ? (
              <TcaResultDetail
                document={view.document}
                ledger={
                  native?.revision.id === view.document.inputManifest.ledgerRevisionId
                    ? native
                    : null
                }
              />
            ) : (
              <p>현재 권한으로 금액·원문을 조회할 수 없습니다.</p>
            )}
          </div>
        )}
        <ScreenAction
          unavailable={command.busy || !view?.document}
          unavailableReason={
            command.busy ? '요청을 처리하고 있습니다.' : '읽을 수 있는 고정 문서를 먼저 조회하세요.'
          }
          onClick={() =>
            void command.run(async (signal) => {
              if (!view) throw new Error('고정 TC 필요')
              setCsv('')
              const f = await tca.exportCsv(scope, view.runId, view.fingerprint, 'full', signal)
              signal.throwIfAborted()
              setCsv(f.content)
              const url = URL.createObjectURL(new Blob([f.content], { type: f.mimeType })),
                a = document.createElement('a')
              a.href = url
              a.download = f.fileName
              a.click()
              setTimeout(() => URL.revokeObjectURL(url), 1000)
            })
          }
        >
          청구 TC CSV 내려받기
        </ScreenAction>
        {csv && (
          <p data-testid="billing-native-tc-csv">
            현재 고정 TC CSV · period_cost · 서버 권한 재확인 · {csv.split('\n').length}행
          </p>
        )}
        <label>
          청구 경제성 투자 가정 (USD)
          <input
            aria-label="청구 경제성 투자 가정 (USD)"
            value={investment}
            disabled={command.busy}
            inputMode="decimal"
            onChange={(e) => setInvestment(e.target.value)}
          />
        </label>
        <ScreenAction
          unavailable={command.busy || !current || !dataset}
          unavailableReason={
            command.busy
              ? '요청을 처리하고 있습니다.'
              : !current
                ? '현재 고정 기록를 먼저 확인하세요.'
                : '고정 관측 dataset를 먼저 확인하세요.'
          }
          onClick={() => setDialog('economic')}
        >
          청구 원장으로 새 경제성 평가 확인
        </ScreenAction>
        <ScreenDialog
          open={dialog !== null}
          title="고정 청구 근거로 새 결과 저장"
          onCancel={() => setDialog(null)}
        >
          <p>
            새 TC·경제성 결과는 현재 고정 청구 원장을 참조합니다. 미확인 총비용·편익·ROI는
            미산정으로 보존합니다. 과거 보고를 바꾸지 않습니다.
          </p>
          <ScreenAction onClick={() => setDialog(null)}>청구 결과 저장 취소</ScreenAction>
          <ScreenAction
            unavailable={command.busy}
            unavailableReason={'요청을 처리하고 있습니다.'}
            onClick={() => void save()}
          >
            청구 결과 서버 저장
          </ScreenAction>
        </ScreenDialog>
      </ScreenPanel>
      {view?.document && (
        <ServerReviewOutputPanel
          key={`billing-tc:${view.runId}`}
          target={{
            scope,
            kind: 'tca',
            runId: view.runId,
            expectedFingerprint: view.fingerprint,
            returnPath: '/enterprise/synthetic-server/screens/actuals',
            returnPeriod: native?.boundary.period ?? mapping.revision.period,
          }}
        />
      )}
      {economic && <ServerEconomicEvaluationResult key={economic.id} revision={economic} />}
    </>
  )
}
