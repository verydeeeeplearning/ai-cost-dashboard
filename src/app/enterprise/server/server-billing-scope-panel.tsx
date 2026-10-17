'use client'
import { ServerCommandErrorView } from '@/presentation/enterprise/server-command-error-view'
import { useState } from 'react'
import { ServerBillingNativeLedgerPanel } from './server-billing-native-ledger-panel'
import { BillingVarianceDetail } from '@/presentation/enterprise/billing-variance-detail'
import { BillingCounterfactualEditor } from '@/presentation/enterprise/billing-counterfactual-editor'
import {
  emptyBillingCounterfactualDraft,
  billingCounterfactualDraftIssue,
  billingFactorLabels,
} from '@/application/enterprise/dtos/demo-billing-counterfactual'
import {
  billingCounterfactualSelection,
  restoreBillingCounterfactualDraft,
  readAccessibleCounterfactualRuns,
} from './billing-counterfactual-selection'
import { EnterpriseTcaApiClient } from '@/infrastructure/api-client/enterprise-tca-api-client'
import { serverPersistentCommandKey } from './server-persistent-command-key'
import { ServerBillingObservationPanel } from './server-billing-observation-panel'
import type { EconomicEvaluationRevision } from '@/domain/enterprise/economic-evaluation'
import { EnterpriseObservationApiClient } from '@/infrastructure/api-client/enterprise-observation-api-client'
import {
  readBillingObservationLinks,
  matchesBillingEconomicRevision,
} from './billing-observation-links'
import { ServerEconomicEvaluationResult } from './server-economic-evaluation-result'
import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type { BillingImportDetailDto } from '@/application/platform/dtos/billing'
import type { BillingScopeComparisonDto } from '@/application/enterprise/dtos/billing-scope-comparison'
import type { BillingMappingFields } from '@/domain/enterprise/billing-scope-mapping'
import {
  EnterpriseBillingScopeApiClient,
  type BillingFixtureView,
  type BillingPreviewView,
  type BillingMappingView,
} from '@/infrastructure/api-client/enterprise-billing-scope-api-client'
import {
  ScreenAction,
  ScreenNotice,
  ScreenPanel,
  ScreenTable,
} from '@/presentation/enterprise/screen-primitives'
import { ScreenDialog } from '@/presentation/enterprise/screen-dialog'
import styles from '@/presentation/enterprise/screens.module.css'
import {
  serverWorkspaceApi,
  localSyntheticToken,
  rememberServerRef,
  serverRef,
  useServerCommand,
  useServerInitialLoad,
} from './server-workspace-session'
import type { ServerWorkspaceBootstrap } from './server-workspace-types'
const tcaApi = new EnterpriseTcaApiClient(serverWorkspaceApi)
const api = new EnterpriseBillingScopeApiClient(serverWorkspaceApi),
  observationApi = new EnterpriseObservationApiClient(serverWorkspaceApi)
export function ServerBillingScopePanel() {
  const [scope, setScope] = useState<EnterpriseScopeDto | null>(null),
    [base, setBase] = useState<ServerWorkspaceBootstrap['billing']>(),
    [bootstrap, setBootstrap] = useState<ServerWorkspaceBootstrap | null>(null),
    [fixtures, setFixtures] = useState<readonly BillingFixtureView[]>([]),
    [fixtureId, setFixtureId] = useState('B-CASH-BASE'),
    [preview, setPreview] = useState<BillingPreviewView | null>(null),
    [imported, setImported] = useState<BillingImportDetailDto | null>(null),
    [mapping, setMapping] = useState<BillingMappingView | null>(null),
    [historical, setHistorical] = useState<BillingMappingView | null>(null),
    [comparison, setComparison] = useState<BillingScopeComparisonDto | null>(null),
    [rules, setRules] = useState<Readonly<Record<string, string>>>({}),
    [outcomeId, setOutcomeId] = useState(''),
    [valueIds, setValueIds] = useState(''),
    [economicId, setEconomicId] = useState(''),
    [economic, setEconomic] = useState<EconomicEvaluationRevision | null>(null),
    [counterDraft, setCounterDraft] = useState(emptyBillingCounterfactualDraft),
    [counterPins, setCounterPins] = useState<
      Awaited<ReturnType<typeof readAccessibleCounterfactualRuns>>
    >([]),
    [components, setComponents] = useState('charge'),
    [replace, setReplace] = useState(false),
    [join, setJoin] = useState<'cost_only' | 'cost_outcome_value'>('cost_only'),
    [dialog, setDialog] = useState<'preview' | 'confirm' | 'mapping' | null>(null)
  const command = useServerCommand(() => {
    setBootstrap(null)
    setCounterPins([])
    setPreview(null)
    setImported(null)
    setMapping(null)
    setHistorical(null)
    setComparison(null)
    setEconomic(null)
    setDialog(null)
  })
  const load = async (signal: AbortSignal) => {
    if (!(await localSyntheticToken())) throw new Error('전용 합성 서버가 필요합니다.')
    const response = await fetch('/__ui-fixture/bootstrap', { signal, cache: 'no-store' })
    if (!response.ok) throw new Error('고정 청구 참조 조회가 필요합니다.')
    const b = (await response.json()) as ServerWorkspaceBootstrap,
      next = { organizationId: b.scenario.tca.organizationId, dataMode: 'demo' as const }
    signal.throwIfAborted()
    setScope(next)
    setBase(b.billing)
    setBootstrap(b)
    setOutcomeId(b.billing?.outcomeDatasetRevisionId ?? '')
    setValueIds(b.billing?.valueRevisionIds.join(', ') ?? '')
    setEconomicId(b.billing?.economicEvaluationRevisionId ?? '')
    const fs = await api.fixtures(next, signal)
    signal.throwIfAborted()
    setFixtures(fs)
    const remembered = serverRef('billingPreviewFixture')
    if (remembered && fs.some((f) => f.fixtureId === remembered)) setFixtureId(remembered)
    const importId = serverRef('billingImport')
    if (importId) {
      const d = await api.readImport(importId, signal)
      signal.throwIfAborted()
      setImported(d)
    }
    const mappingId = serverRef('billingMapping')
    if (mappingId) {
      const v = await api.read(next, mappingId, undefined, signal)
      const c = await api.compare(next, v.revision.id, join, undefined, signal)
      signal.throwIfAborted()
      setMapping(v)
      setCounterDraft(restoreBillingCounterfactualDraft(v.revision.counterfactual))
      setOutcomeId(v.revision.outcome?.id ?? '')
      setValueIds(v.revision.values.map((x) => x.id).join(', '))
      setEconomicId(v.revision.economicEvaluation?.id ?? '')
      setComparison(c)
    }
  }
  useServerInitialLoad(load, command.run)
  const links = readBillingObservationLinks(outcomeId, valueIds, economicId)
  const rowIds =
      preview?.admission.rows.map((r) => r.original.sourceRecordId!).filter(Boolean) ?? [],
    canMap =
      !!base &&
      !!preview &&
      links !== null &&
      billingCounterfactualDraftIssue(counterDraft) === null &&
      rowIds.length > 0 &&
      rowIds.every((id) => rules[id]?.trim())
  const execute = () =>
    command.run(async (signal) => {
      if (!scope) throw new Error('청구 조직 범위가 필요합니다.')
      if (dialog === 'preview') {
        const same =
            serverRef('billingPreviewFixture') === fixtureId &&
            serverRef('billingPreviewOrganization') === scope.organizationId,
          key = same
            ? (serverRef('billingPreviewCommand') ?? crypto.randomUUID())
            : crypto.randomUUID()
        rememberServerRef('billingPreviewFixture', fixtureId)
        rememberServerRef('billingPreviewOrganization', scope.organizationId)
        rememberServerRef('billingPreviewCommand', key)
        const v = await api.preview(scope, fixtureId, key, signal)
        signal.throwIfAborted()
        const fresh = await api.readImport(v.import.id, signal)
        signal.throwIfAborted()
        setPreview(v)
        setImported(fresh)
        setComparison(null)
        setEconomic(null)
        setReplace(false)
        setRules({})
        rememberServerRef('billingImport', v.import.id)
      } else if (dialog === 'confirm') {
        if (!imported) throw new Error('청구 import를 다시 조회해 주세요.')
        const body = {
            fileHash: imported.import.fileHash,
            expectedCurrentImportIds: imported.overlap.currentImportIds,
            replace,
          },
          v = await api.confirm(
            imported.import.id,
            body,
            command.key('billing-confirm:' + imported.import.id, body),
            signal,
          )
        signal.throwIfAborted()
        setImported(v)
        setComparison(null)
        setEconomic(null)
      } else if (dialog === 'mapping') {
        if (!base || !preview || !canMap)
          throw new Error('모든 청구 행의 사건 ID와 고정 참조가 필요합니다.')
        const counterfactual = billingCounterfactualSelection(counterDraft)
        if (counterfactual)
          setCounterPins(
            await readAccessibleCounterfactualRuns(scope, counterfactual, tcaApi, signal),
          )
        // bootstrap의 기존 선택을 새 사용자 초안으로 자동 계승하지 않는다.
        const { counterfactual: ignoredBaseSelection, ...billingBase } = base
        void ignoredBaseSelection
        const fields: BillingMappingFields = {
            ...billingBase,
            ...links!,
            ...(counterfactual ? { counterfactual } : {}),
            admissionIds: [preview.admission.id],
            components: components === 'charge' ? ['charge'] : ['charge', 'tax', 'credit'],
            rowRules: rowIds.map((sourceRecordId) => ({
              sourceRecordId,
              economicEventId: rules[sourceRecordId]!.trim(),
            })),
          },
          expected = mapping
            ? { revisionId: mapping.revision.id, generation: mapping.generation }
            : null
        const body = { fields, expected },
          mappingKey = counterfactual
            ? await serverPersistentCommandKey(
                `billing-counterfactual:${scope.organizationId}:${mapping?.mappingId ?? 'new'}`,
                body,
              )
            : command.key(mapping ? 'billing-revise' : 'billing-create', body),
          v =
            mapping && expected
              ? await api.revise(scope, mapping.mappingId, fields, expected, mappingKey, signal)
              : await api.create(scope, fields, mappingKey, signal)
        signal.throwIfAborted()
        setMapping(v)
        setCounterDraft(restoreBillingCounterfactualDraft(v.revision.counterfactual))
        setComparison(null)
        setEconomic(null)
        rememberServerRef('billingMapping', v.mappingId)
        rememberServerRef('billingMappingRevision', v.revision.id)
        if (!serverRef('billingOriginalRevision'))
          rememberServerRef('billingOriginalRevision', v.revision.id)
      }
      setDialog(null)
    })
  const compare = () =>
    command.run(async (signal) => {
      if (!scope || !mapping) throw new Error('고정 비교 범위가 필요합니다.')
      setComparison(null)
      setEconomic(null)
      const v = await api.compare(scope, mapping.revision.id, join, undefined, signal)
      signal.throwIfAborted()
      setComparison(v)
    })
  return (
    <ScreenPanel title="합성 청구 · 제한범위 비교">
      <ScreenNotice title="선택한 API 비용 · 전체 절감액 미산정">
        서버 고정 합성 CSV를 미리보기·확정하고 명시한 원장 행과 비교합니다. 내부 공수·품질 실적은
        아래의 별도 입력 흐름이며, 같은 범위의 성과·편익 참조가 연결되기 전에는 미확인입니다. 고객
        파일과 공급업체 계정은 연결하지 않습니다.
      </ScreenNotice>
      {!base && <p role="status">이 전용 서버의 청구 고정 원장 참조가 아직 준비되지 않았습니다.</p>}
      <ServerCommandErrorView error={command.error} details={command.errorDetails} />
      <label className={styles.form}>
        고정 합성 청구 원문
        <select
          aria-label="고정 합성 청구 원문"
          value={fixtureId}
          disabled={command.busy}
          onChange={(e) => {
            setFixtureId(e.target.value)
            setPreview(null)
            setImported(null)
            setComparison(null)
            setEconomic(null)
            setRules({})
            setDialog(null)
          }}
        >
          {fixtures.map((f) => (
            <option key={f.fixtureId} value={f.fixtureId}>
              {f.fixtureId}
            </option>
          ))}
        </select>
      </label>
      {fixtures
        .filter((f) => f.fixtureId === fixtureId)
        .map((f) => (
          <p key={f.fixtureId}>
            {f.provider} · {f.externalAccountId} · {f.period.start}~{f.period.end} UTC ·{' '}
            {f.costKind} · 합성 원문 SHA {f.rawBytesHash} · parser {f.parser.version} /{' '}
            {f.parser.artifactHash}
          </p>
        ))}
      <ScreenAction
        unavailable={command.busy || !base || !fixtures.length}
        unavailableReason={
          command.busy
            ? '요청을 처리하고 있습니다.'
            : !base
              ? '기준 청구 자료를 먼저 확인하세요.'
              : '연결할 청구 자료를 먼저 조회하세요.'
        }
        onClick={() => setDialog('preview')}
      >
        청구 미리보기 저장 확인
      </ScreenAction>
      <ScreenAction
        unavailable={command.busy}
        unavailableReason={'요청을 처리하고 있습니다.'}
        onClick={() => void command.run(load)}
      >
        현재 권한으로 청구 다시 조회
      </ScreenAction>
      {command.error && (
        <ScreenAction
          unavailable={command.busy}
          unavailableReason={'요청을 처리하고 있습니다.'}
          onClick={command.retry}
        >
          같은 청구 요청 재시도
        </ScreenAction>
      )}
      {imported && (
        <div data-testid="billing-import">
          <p>
            청구 import {imported.import.id} · {imported.import.status} ·{' '}
            {imported.import.completeness} · 원문 {imported.import.fileHash}
          </p>
          <ScreenTable
            label="서버 합성 청구 원열"
            headings={['행', '원천 ID', '금액', '통화', '구성', '문제']}
          >
            {imported.records.map((row) => (
              <tr key={row.rowNumber}>
                <th scope="row">{row.rowNumber}</th>
                <td>{row.sourceRecordId}</td>
                <td>{row.amount ?? '미확인'}</td>
                <td>{row.currency ?? '미확인'}</td>
                <td>{row.component ?? '미확인'}</td>
                <td>{row.issues.map((i) => i.code).join(' / ') || '없음'}</td>
              </tr>
            ))}
          </ScreenTable>
          <p>
            현재 겹치는 배치 {imported.overlap.currentImportIds.join(' / ') || '없음'} · 기존
            완전자료 {String(imported.overlap.includesComplete)}
          </p>
          <label>
            <input
              type="checkbox"
              checked={replace}
              disabled={command.busy}
              onChange={(e) => setReplace(e.target.checked)}
            />
            현재 청구 배치 대체를 명시합니다
          </label>
          <ScreenAction
            unavailable={command.busy || imported.import.status !== 'previewed'}
            unavailableReason={
              command.busy ? '요청을 처리하고 있습니다.' : '자료 미리보기를 먼저 준비하세요.'
            }
            onClick={() => setDialog('confirm')}
          >
            청구 확정·정정 확인
          </ScreenAction>
        </div>
      )}
      <BillingCounterfactualEditor
        draft={counterDraft}
        busy={command.busy}
        onChange={(draft) => {
          setCounterDraft(draft)
          setCounterPins([])
          setDialog(null)
        }}
      />
      <ScreenAction
        unavailable={
          command.busy ||
          !scope ||
          !counterDraft.enabled ||
          billingCounterfactualDraftIssue(counterDraft) !== null
        }
        unavailableReason={
          command.busy
            ? '요청을 처리하고 있습니다.'
            : !scope
              ? '자료 범위를 먼저 고정하세요.'
              : !counterDraft.enabled
                ? '비교할 대체 시나리오를 먼저 설정하세요.'
                : '대체 시나리오의 입력 조건을 수정하세요.'
        }
        onClick={() =>
          void command.run(async (signal) => {
            if (!scope) throw new Error('고정 조직 범위가 필요합니다.')
            const selected = billingCounterfactualSelection(counterDraft)
            if (selected)
              setCounterPins(
                await readAccessibleCounterfactualRuns(scope, selected, tcaApi, signal),
              )
          })
        }
      >
        반사실 고정 실행 현재 읽기 확인
      </ScreenAction>
      {counterPins.length > 0 && (
        <p data-testid="counterfactual-current-read">
          고정 실행 {counterPins.length}개 현재 읽기 확인 · 저장 처리 권한은 서버가 다시 확인합니다.
        </p>
      )}

      {preview && (
        <div>
          <p>
            서버 admission {preview.admission.id} · source {preview.admission.source.id} · capture{' '}
            {preview.admission.capture.id} · 합성 의존{' '}
            {String(preview.admission.syntheticDependency)}
          </p>
          {rowIds.map((id) => (
            <label key={id} className={styles.form}>
              청구 사건 ID · {id}
              <input
                value={rules[id] ?? ''}
                maxLength={200}
                disabled={command.busy}
                onChange={(e) => setRules({ ...rules, [id]: e.target.value })}
              />
            </label>
          ))}
          <label className={styles.form}>
            비교 구성 요소
            <select
              aria-label="비교 구성 요소"
              value={components}
              disabled={command.busy}
              onChange={(e) => setComponents(e.target.value)}
            >
              <option value="charge">charge만</option>
              <option value="charge,tax,credit">charge·tax·credit</option>
            </select>
          </label>
          <fieldset disabled={command.busy}>
            <legend>같은 업무·기간의 고정 성과·가치 연결</legend>
            <p>
              고정 개정 ID를 명시적으로 선택합니다. 서버가 업무·기간·정의·근거를 대조하며 미입력은
              미산정으로 유지합니다. 연결 초안은 저장된 매핑을 변경하지 않습니다.
            </p>
            <label>
              청구 업무 성과 자료 개정 ID
              <input
                aria-label="청구 업무 성과 자료 개정 ID"
                value={outcomeId}
                onChange={(e) => {
                  setOutcomeId(e.target.value)
                  setComparison(null)
                  setEconomic(null)
                }}
              />
            </label>
            <label>
              청구 업무 가치 개정 ID 목록
              <input
                aria-label="청구 업무 가치 개정 ID 목록"
                value={valueIds}
                onChange={(e) => {
                  setValueIds(e.target.value)
                  setComparison(null)
                  setEconomic(null)
                }}
              />
            </label>
            <label>
              청구 업무 고정 경제성 개정 ID
              <input
                aria-label="청구 업무 고정 경제성 개정 ID"
                value={economicId}
                onChange={(e) => {
                  setEconomicId(e.target.value)
                  setComparison(null)
                  setEconomic(null)
                }}
              />
            </label>
            {links === null && (
              <p role="alert">
                중복 없는 고정 개정 ID가 필요합니다. 초안은 보존되며 매핑 저장은 보류합니다.
              </p>
            )}
          </fieldset>
          <ScreenAction
            unavailable={command.busy || !canMap}
            unavailableReason={
              command.busy
                ? '요청을 처리하고 있습니다.'
                : '기준안과 경제성 연결 조건를 먼저 확인하세요.'
            }
            onClick={() => setDialog('mapping')}
          >
            {mapping ? '청구 비교 범위 새 개정 확인' : '청구 비교 범위 고정 확인'}
          </ScreenAction>
        </div>
      )}
      {mapping && (
        <div data-testid="billing-mapping">
          <p>
            고정 비교 범위 {mapping.mappingId} · 개정 {mapping.revision.id} · generation{' '}
            {mapping.generation} · hash {mapping.revision.payloadHash}
          </p>
          <p>
            업무 {mapping.revision.serviceId} · 기간 {mapping.revision.period.start}~
            {mapping.revision.period.end} {mapping.revision.period.timeZone} ·{' '}
            {mapping.revision.currency} · {mapping.revision.recognitionBasis} ·{' '}
            {mapping.revision.components.join(' / ')}
          </p>
          <p>
            원장 {mapping.revision.ledger.id} · 경계 {mapping.revision.boundary.id} · 정의{' '}
            {mapping.revision.definition.id} · 선택 비용행{' '}
            {mapping.revision.costLines.map((l) => l.id).join(' / ')}
          </p>
          <label className={styles.form}>
            청구 비교 연결
            <select
              aria-label="청구 비교 연결"
              value={join}
              disabled={command.busy}
              onChange={(e) => {
                setJoin(e.target.value as typeof join)
                setComparison(null)
                setEconomic(null)
              }}
            >
              <option value="cost_only">선택 비용만</option>
              <option value="cost_outcome_value">같은 범위의 성과·편익 확인</option>
            </select>
          </label>
          <ScreenAction
            unavailable={command.busy}
            unavailableReason={'요청을 처리하고 있습니다.'}
            onClick={() => void compare()}
          >
            선택 범위 청구 비교 새 조회
          </ScreenAction>
        </div>
      )}
      <ScreenAction
        unavailable={command.busy || !scope}
        unavailableReason={
          command.busy ? '요청을 처리하고 있습니다.' : '자료 범위를 먼저 고정하세요.'
        }
        onClick={() =>
          void command.run(async (signal) => {
            if (!scope) throw new Error('조직 범위 필요')
            const mappingId = serverRef('billingMapping')
            if (!mappingId) throw new Error('고정 비교 범위 필요')
            const id = serverRef('billingOriginalRevision')
            if (!id) throw new Error('이전 고정 개정 필요')
            const v = await api.read(scope, mappingId, id, signal)
            signal.throwIfAborted()
            setHistorical(v)
          })
        }
      >
        이전 고정 청구 범위 조회
      </ScreenAction>
      {historical && (
        <p data-testid="billing-historical">
          이전 고정 개정 {historical.revision.id} · 원문 admission{' '}
          {historical.revision.admissions.map((a) => a.id).join(' / ')} · hash{' '}
          {historical.revision.payloadHash} · 원래 개정은 불변이며 비교 조회는 현재 청구 head를
          사용합니다.
        </p>
      )}
      <ScreenAction
        unavailable={command.busy || !scope || !mapping?.revision.economicEvaluation}
        unavailableReason={
          command.busy
            ? '요청을 처리하고 있습니다.'
            : !scope
              ? '자료 범위를 먼저 고정하세요.'
              : '고정한 경제성 평가 연결이 필요합니다.'
        }
        onClick={() =>
          void command.run(async (signal) => {
            const pin = mapping?.revision.economicEvaluation
            if (!scope || !mapping || !pin)
              throw new Error('매핑에 고정 경제성 개정을 연결해 주세요.')
            setEconomic(null)
            const v = await observationApi.readEconomic(scope, pin.id, signal)
            signal.throwIfAborted()
            if (
              v.revision.recordKind !== 'economic_evaluation' ||
              !matchesBillingEconomicRevision(mapping.revision, v.revision)
            )
              throw new Error('고정 매핑과 경제성 결과 계보가 다릅니다.')
            setEconomic(v.revision)
          })
        }
      >
        매핑의 고정 경제성 결과 조회
      </ScreenAction>
      {economic && <ServerEconomicEvaluationResult key={economic.id} revision={economic} />}
      {comparison && (
        <div data-testid="billing-comparison">
          <p>
            현재 비교 fingerprint {comparison.dataFingerprint} · {comparison.sourceMode} · 현재 청구{' '}
            {comparison.headImportIds.join(' / ')}
          </p>
          {comparison.costComparison.status === 'calculated' ? (
            <p>
              계획 API 비용 {comparison.costComparison.planned} {comparison.costComparison.currency}{' '}
              · 같은 범위 청구 {comparison.costComparison.actual}{' '}
              {comparison.costComparison.currency} · 비용 차이 {comparison.costComparison.delta}{' '}
              {comparison.costComparison.currency}
            </p>
          ) : (
            <p>제한범위 비용 미확인 · {comparison.costComparison.reasonCode}</p>
          )}
          <p>
            전체 TCA {String(comparison.costComparison.wholeTca)} · 전체 절감액 미산정 · saving{' '}
            {String(comparison.saving)}
          </p>
          <p>
            성과·편익 연결 {comparison.joinedScope.status}
            {comparison.joinedScope.status === 'unknown'
              ? ` · ${comparison.joinedScope.reasonCode}`
              : ''}{' '}
            · 실현 ROI 미산정 · {comparison.realizedRoi.reasonCode}
          </p>
          <p>
            차이 설명 {comparison.variance.status}
            {comparison.variance.status === 'unknown'
              ? ` · ${comparison.variance.reasonCode}`
              : ''}{' '}
            · 인과 효과 미확인
          </p>
          <BillingVarianceDetail
            variance={comparison.variance}
            currency={
              comparison.costComparison.status === 'calculated'
                ? comparison.costComparison.currency
                : (mapping?.revision.currency ?? '통화 미입수')
            }
          />
          {comparison.lineage && (
            <details>
              <summary>고정 원문·파서·업무 매핑 근거</summary>
              <p>
                mapping {comparison.lineage.mapping.id} / {comparison.lineage.mapping.payloadHash}
              </p>
              {comparison.lineage.counterfactual && (
                <div data-testid="counterfactual-fixed-binding">
                  <p>
                    고정 반사실 {comparison.lineage.counterfactual.format} · engine{' '}
                    {comparison.lineage.counterfactual.engineVersion} /{' '}
                    {comparison.lineage.counterfactual.engineArtifactHash} · 정책{' '}
                    {comparison.lineage.counterfactual.policyVersion} · 합성 의존
                  </p>
                  <p>
                    재현 TC {comparison.lineage.counterfactual.reproduced.runId} /{' '}
                    {comparison.lineage.counterfactual.reproduced.fingerprint}
                  </p>
                  {comparison.lineage.counterfactual.steps.map((step) => (
                    <p key={step.factor}>
                      {billingFactorLabels[step.factor]} ·{' '}
                      {step.run ? `${step.run.runId} / ${step.run.fingerprint}` : step.reasonCode}
                    </p>
                  ))}
                </div>
              )}
              {comparison.lineage.sources.map((s) => (
                <p key={s.admission.id}>
                  admission {s.admission.id} · raw {s.rawBytesHash} · parser {s.parser.version} /{' '}
                  {s.parser.artifactHash} · field mapping {s.parser.fieldMappingHash} · normalized{' '}
                  {s.parser.normalizedHash} · source {s.source.id} / {s.source.payloadHash} ·
                  capture {s.capture.id} · rights {s.rights.id} · applicability {s.applicability.id}
                </p>
              ))}
            </details>
          )}
        </div>
      )}
      {bootstrap?.billingObservation && (
        <ServerBillingObservationPanel
          bootstrap={bootstrap.billingObservation}
          onSelect={(dataset, values) => {
            setOutcomeId(dataset.revision.id)
            setValueIds(values.join(', '))
            setEconomicId('')
            setComparison(null)
            setEconomic(null)
          }}
        />
      )}
      {bootstrap && mapping && (
        <ServerBillingNativeLedgerPanel
          bootstrap={bootstrap}
          mapping={mapping}
          comparison={comparison}
          join={join}
        />
      )}
      <ScreenDialog
        open={dialog !== null}
        title="합성 청구 서버 저장 확인"
        onCancel={() => setDialog(null)}
      >
        <p>
          {dialog === 'preview'
            ? '서버 번들 원문만 저장합니다. 임의 금액·CSV를 보내지 않습니다.'
            : dialog === 'confirm'
              ? '고정 원문 hash와 현재 배치를 재확인합니다. 정정은 대체를 명시한 경우에만 허용하며 과거 개정·보고를 다시 쓰지 않습니다.'
              : '청구 행별 사건과 선택 원장 행의 범위를 새 서버 개정으로 고정합니다. 비용 차이는 전체 절감액이 아닙니다.'}
        </p>
        <ScreenAction
          unavailable={command.busy}
          unavailableReason={'요청을 처리하고 있습니다.'}
          onClick={() => setDialog(null)}
        >
          청구 저장 취소
        </ScreenAction>
        <ScreenAction
          unavailable={command.busy}
          unavailableReason={'요청을 처리하고 있습니다.'}
          onClick={() => void execute()}
        >
          청구 단계 저장
        </ScreenAction>
      </ScreenDialog>
    </ScreenPanel>
  )
}
