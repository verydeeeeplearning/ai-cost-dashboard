'use client'
import { ServerCommandErrorView } from '@/presentation/enterprise/server-command-error-view'
import { useRef, useState } from 'react'
import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type { ObservationViewDto } from '@/application/enterprise/dtos/observations'
import type {
  ProviderOfferingFields,
  ProviderPriceFields,
} from '@/domain/providers/provider-offering'
import type { ProviderApplicationFields } from '@/domain/providers/provider-evidence-applicability'
import type { EnterprisePeriod } from '@/domain/enterprise/context'
import { editorNonNegative } from '@/application/enterprise/ui-number-input'
import {
  EnterpriseProviderInputApiClient,
  providerInputReference,
  type ProviderServerOffering,
  type ProviderServerPrices,
  type ProviderServerFrozen,
  type ProviderServerCostPreview,
  type ProviderCostConsumerSelection,
} from '@/infrastructure/api-client/enterprise-provider-input-api-client'
import {
  EnterpriseTcaLedgerApiClient,
  type TcaServerLedger,
} from '@/infrastructure/api-client/enterprise-tca-ledger-api-client'
import {
  ScreenAction,
  ScreenPanel,
  ScreenNotice,
  ScreenTable,
} from '@/presentation/enterprise/screen-primitives'
import { ScreenDialog } from '@/presentation/enterprise/screen-dialog'
import { ServerCommandRecovery } from '@/presentation/enterprise/server-command-recovery'
import {
  serverWorkspaceApi,
  useServerCommand,
  useServerInitialLoad,
  serverRef,
  rememberServerRef,
} from './server-workspace-session'
import styles from '@/presentation/enterprise/screens.module.css'
const api = new EnterpriseProviderInputApiClient(serverWorkspaceApi),
  ledgers = new EnterpriseTcaLedgerApiClient(serverWorkspaceApi)
const uuid = (v: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
const initialOffering: ProviderOfferingFields = {
  providerKey: 'synthetic-user',
  providerName: '합성 공급 가정',
  region: 'declared-region',
  sku: 'declared-compute',
  gpuModel: 'declared-model',
  supportScope: 'unknown',
  supportDetails: null,
  provenance: { sourceKind: 'user_assumption', syntheticDependency: true },
}
export function ServerProviderInputPanel(props: Parameters<typeof ProviderInputEditor>[0]) {
  return (
    <ProviderInputEditor key={`${props.scope.organizationId}:${props.scope.dataMode}`} {...props} />
  )
}
function ProviderInputEditor({
  scope,
  period,
  currency,
  boundaryRevisionId,
  parentBusy = false,
  commercial = null,
  onLedger,
  onCommercial,
  onAccessFailure,
}: {
  readonly scope: EnterpriseScopeDto
  readonly period: EnterprisePeriod
  readonly currency: string
  readonly boundaryRevisionId?: string
  readonly parentBusy?: boolean
  readonly commercial?: ObservationViewDto | null
  readonly onLedger?: (v: TcaServerLedger) => void
  readonly onCommercial?: (v: ObservationViewDto) => void
  readonly onAccessFailure?: () => void
}) {
  const prefix = `provider-${scope.organizationId}-${scope.dataMode}`
  const [offerings, setOfferings] = useState<readonly ProviderServerOffering[]>([]),
    [view, setView] = useState<ProviderServerOffering | null>(null),
    [prices, setPrices] = useState<ProviderServerPrices['prices']>([]),
    [priceId, setPriceId] = useState(''),
    [quantity, setQuantity] = useState('10'),
    [purpose, setPurpose] = useState<'calculation_input' | 'approval_input'>('calculation_input'),
    [frozen, setFrozen] = useState<ProviderServerFrozen | null>(null),
    [preview, setPreview] = useState<ProviderServerCostPreview | null>(null),
    [previewSelection, setPreviewSelection] = useState<ProviderCostConsumerSelection | null>(null),
    [confirm, setConfirm] = useState<'freeze' | 'ledger' | 'commercial' | null>(null)
  const [offeringDraft, setOfferingDraft] = useState(initialOffering),
    [amount, setAmount] = useState(''),
    [priceCurrency, setPriceCurrency] = useState(currency),
    [unit, setUnit] = useState('gpu_hour'),
    [priceBasis, setPriceBasis] = useState<ProviderPriceFields['priceBasis']>('hypothesis'),
    [catalog, setCatalog] = useState(''),
    [pricePeriod, setPricePeriod] = useState(period),
    [contextMode, setContextMode] = useState<'public' | 'organization'>('organization'),
    [evidenceId, setEvidenceId] = useState(''),
    [applicabilityId, setApplicabilityId] = useState('')
  const [channel, setChannel] = useState<ProviderApplicationFields['channel']>('public_assessment'),
    [applicationStatus, setApplicationStatus] =
      useState<ProviderApplicationFields['status']>('unknown'),
    [reason, setReason] = useState('자료 미평가'),
    [differences, setDifferences] = useState(''),
    [score, setScore] = useState(''),
    [grade, setGrade] = useState(''),
    [measurementName, setMeasurementName] = useState(''),
    [measurementValue, setMeasurementValue] = useState(''),
    [measurementUnit, setMeasurementUnit] = useState('')
  const [sourceLineKey, setSourceLineKey] = useState(''),
    [categoryId, setCategoryId] = useState<'compute' | 'model_api'>('compute'),
    [cashDate, setCashDate] = useState('')
  const previewAbort = useRef<AbortController | null>(null)
  const [previewing, setPreviewing] = useState(false)
  const clearFixed = (forget = true) => {
    setFrozen(null)
    setPreview(null)
    setPreviewSelection(null)
    if (forget) {
      sessionStorage.removeItem(`enterprise-server-ref:${prefix}-input`)
      const url = new URL(window.location.href)
      url.searchParams.delete(prefix + '-input')
      window.history.replaceState(window.history.state, '', url)
    }
  }
  const command = useServerCommand(() => {
    clearFixed(false)
    setView(null)
    setPrices([])
    setOfferings([])
    onAccessFailure?.()
  })
  const busy = parentBusy || command.busy,
    price = prices.find((p) => p.id === priceId) ?? null
  const selectedRef = frozen && price ? providerInputReference(frozen.input, price) : null
  const selection: ProviderCostConsumerSelection | null =
    selectedRef && boundaryRevisionId
      ? {
          providerInput: selectedRef,
          boundaryRevisionId,
          sourceLineKey,
          categoryId,
          cashDate: cashDate.trim() || null,
        }
      : null
  const shownPreview =
    preview && JSON.stringify(selection) === JSON.stringify(previewSelection) ? preview : null
  const evidence: ProviderPriceFields['evidence'] = {
    context:
      contextMode === 'public'
        ? { scope: 'public' }
        : { scope: 'organization', organizationId: scope.organizationId, dataMode: scope.dataMode },
    evidenceRevisionId: evidenceId,
    applicabilityRevisionId: applicabilityId,
  }
  const evidenceValid = uuid(evidenceId) && uuid(applicabilityId)
  const applyView = (v: ProviderServerOffering) => {
    setView(v)
    setOfferingDraft({
      providerKey: v.revision.providerKey,
      providerName: v.revision.providerName,
      region: v.revision.region,
      sku: v.revision.sku,
      gpuModel: v.revision.gpuModel,
      supportScope: v.revision.supportScope,
      supportDetails: v.revision.supportDetails,
      provenance: v.revision.provenance,
    })
  }
  const readOffering = async (id: string, signal: AbortSignal, revisionId?: string) => {
    setView(null)
    setPrices([])
    clearFixed(!revisionId)
    const v = await api.read(scope, id, revisionId, signal)
    const history = await api.prices(scope, id, v.revision.id, signal)
    signal.throwIfAborted()
    applyView(v)
    setPrices(history.prices)
    setPriceId(history.prices[0]?.id ?? '')
    rememberServerRef(prefix + '-offering', id)
    return { v, history }
  }
  const loadOfferings = async (signal: AbortSignal) => {
    const rows = await api.list(scope, signal)
    const views = await Promise.all(rows.map((row) => api.read(scope, row.id, undefined, signal)))
    signal.throwIfAborted()
    setOfferings(views)
  }
  const restore = async (signal: AbortSignal) => {
    setView(null)
    setPrices([])
    setOfferings([])
    clearFixed(false)
    await loadOfferings(signal)
    const id = serverRef(prefix + '-offering'),
      inputId = serverRef(prefix + '-input')
    if (!id) return
    if (inputId) {
      const fixed = await api.readFrozen(scope, id, inputId, signal)
      const { history } = await readOffering(id, signal, fixed.input.offeringRevisionId)
      const selected = history.prices.find((p) => p.id === fixed.input.inputManifest.price.id)
      if (!selected)
        throw new Error('고정 공급 입력의 가격 개정을 현재 권한으로 다시 확인해 주세요.')
      signal.throwIfAborted()
      setPriceId(selected.id)
      setQuantity(fixed.input.quantity)
      setPurpose(fixed.input.purpose)
      setFrozen(fixed)
    } else await readOffering(id, signal)
  }
  useServerInitialLoad(restore, command.run)
  const onPreview = () =>
    void command.run(async (outer) => {
      if (!selection) return
      setPreview(null)
      const cancel = new AbortController()
      previewAbort.current = cancel
      setPreviewing(true)
      const signal = AbortSignal.any([outer, cancel.signal])
      try {
        const p = await api.previewCost(scope, selection, signal)
        if (signal.aborted) return
        setPreview(p)
        setPreviewSelection(selection)
      } catch (error) {
        if (!cancel.signal.aborted) throw error
      } finally {
        if (previewAbort.current === cancel) previewAbort.current = null
        if (!outer.aborted) setPreviewing(false)
      }
    })
  const mutate = () => {
    const action = confirm
    setConfirm(null)
    void command.run(async (signal) => {
      if (action === 'freeze' && view && price) {
        const input = {
          offeringRevisionId: view.revision.id,
          priceRevisionId: price.id,
          publicAssessmentRevisionId: view.publicAssessment?.id ?? null,
          technicalMeasurementRevisionId: view.technicalMeasurement?.id ?? null,
          quantity,
          purpose,
        }
        const fixed = await api.freeze(
          scope,
          view.offering.id,
          input,
          command.key(prefix + '-freeze', input),
          signal,
        )
        signal.throwIfAborted()
        setFrozen(fixed)
        setPreview(null)
        rememberServerRef(prefix + '-offering', view.offering.id)
        rememberServerRef(prefix + '-input', fixed.input.id)
      } else if (action === 'ledger' && selection && shownPreview) {
        const input = { ...selection, previewFingerprint: shownPreview.previewFingerprint }
        const saved = await api.saveCost(
          scope,
          input,
          command.key(prefix + '-ledger', input),
          signal,
        )
        const fresh = await ledgers.read(scope, saved.ledgerId, saved.revision.id, signal)
        signal.throwIfAborted()
        onLedger?.(fresh)
        setPreview(null)
        rememberServerRef('editableLedger', fresh.ledgerId)
      } else if (
        action === 'commercial' &&
        selectedRef &&
        commercial?.revision.recordKind === 'commercial_plan'
      ) {
        const input = {
          providerInput: selectedRef,
          entityId: commercial.revision.entityId,
          expectedRevisionId: commercial.revision.id,
          expectedGeneration: commercial.generation,
        }
        const saved = await api.adoptCommercial(
          scope,
          input,
          command.key(prefix + '-commercial', input),
          signal,
        )
        signal.throwIfAborted()
        onCommercial?.(saved)
        rememberServerRef('commercialPlan', saved.revision.entityId)
      }
    })
  }
  return (
    <ScreenPanel title="공급 상품·고정 가격 입력">
      <ScreenNotice title="가격 부분합과 비용 확인 범위">
        단가와 선언량으로 가격 부분합을 고정합니다. 공개 평가·기술 측정은 각각의 근거 상태로
        표시하며, 미평가 점수·순위는 생성하지 않습니다. 빠진 지원·운영·기타 비용은 미산정으로
        남습니다.
      </ScreenNotice>
      <ServerCommandErrorView error={command.error} details={command.errorDetails} />
      <label className={styles.form}>
        공급 상품 선택
        <select
          disabled={busy}
          value={view?.offering.id ?? ''}
          onChange={(e) => {
            const id = e.target.value
            if (id) void command.run((signal) => readOffering(id, signal).then(() => {}))
            else {
              setView(null)
              setPrices([])
              clearFixed()
            }
          }}
        >
          <option value="">고정 공급 상품 선택</option>
          {offerings.map((v) => (
            <option key={v.offering.id} value={v.offering.id}>
              {v.revision.providerName} · {v.revision.sku} · {v.revision.region}
            </option>
          ))}
        </select>
      </label>
      <ScreenAction
        unavailable={busy}
        unavailableReason={'요청을 처리하고 있습니다.'}
        onClick={() => void command.run(restore)}
      >
        현재 권한으로 공급 입력 다시 조회
      </ScreenAction>
      <ScreenAction
        unavailable={busy}
        unavailableReason={'요청을 처리하고 있습니다.'}
        onClick={() => {
          for (const key of [prefix + '-offering', prefix + '-input']) {
            sessionStorage.removeItem(`enterprise-server-ref:${key}`)
            const url = new URL(window.location.href)
            url.searchParams.delete(key)
            window.history.replaceState(window.history.state, '', url)
          }
          setView(null)
          setPrices([])
          clearFixed()
          void command.run(loadOfferings)
        }}
      >
        공급 선택 기억 지우기
      </ScreenAction>
      {view && (
        <section aria-label="현재 공급 상품 근거 상태">
          <p>
            상품 고정 개정 {view.revision.id} · 세대 {view.offering.generation} · 지원{' '}
            {view.revision.supportScope}
          </p>
          <p data-testid="provider-channel-status">
            공개 평가 {view.publicAssessment?.status ?? 'unknown'} · 점수{' '}
            {view.rating.score ?? '미평가'} · 등급 {view.rating.grade ?? '미평가'} · 순위 미산정 ·
            기술 측정 {view.technicalMeasurement?.status ?? 'unknown'}
          </p>
          <label className={styles.form}>
            공급 가격 고정 개정
            <select
              disabled={busy}
              value={priceId}
              onChange={(e) => {
                setPriceId(e.target.value)
                clearFixed()
              }}
            >
              <option value="">가격 선택</option>
              {prices.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.priceBasis} · {p.unitPrice.amount} {p.unitPrice.currency}/{p.unitPrice.unit} ·
                  개정{p.revisionNo}
                </option>
              ))}
            </select>
          </label>
          {price && (
            <p data-testid="provider-fixed-price">
              원 단가 {price.unitPrice.amount} {price.unitPrice.currency}/{price.unitPrice.unit} ·{' '}
              {price.period.start}~{price.period.end} · {price.period.timeZone} · hash{' '}
              {price.payloadHash}
            </p>
          )}
        </section>
      )}
      <label className={styles.form}>
        공급 선언 사용량
        <input
          disabled={busy}
          inputMode="decimal"
          value={quantity}
          onChange={(e) => {
            setQuantity(e.target.value)
            clearFixed()
          }}
        />
      </label>
      <label className={styles.form}>
        공급 고정 입력 용도
        <select
          disabled={busy}
          value={purpose}
          onChange={(e) => {
            setPurpose(e.target.value as typeof purpose)
            clearFixed()
          }}
        >
          <option value="calculation_input">비용 계산 입력</option>
          <option value="approval_input">승인 검토 입력</option>
        </select>
      </label>
      <ScreenAction
        unavailable={busy || !view || !price || !editorNonNegative(quantity)}
        unavailableReason="현재 조회한 같은 상품·가격 개정과0이상 선언량이 필요합니다."
        onClick={() => setConfirm('freeze')}
      >
        공급 입력 고정 확인
      </ScreenAction>
      {frozen && (
        <section aria-label="현재 권한의 고정 공급 입력">
          <p data-testid="provider-input-reference">
            고정 입력 {frozen.input.id} · hash {frozen.input.payloadHash} · manifest{' '}
            {frozen.input.inputManifestHash} · {frozen.input.purpose} · 합성 의존{' '}
            {String(frozen.input.syntheticDependency)}
          </p>
          <p data-testid="provider-input-subtotal">
            가격 부분합 {frozen.input.priceSubtotal.amount} {frozen.input.priceSubtotal.currency} ·
            선언량 {frozen.input.quantity} {frozen.input.unit}
          </p>
          {frozen.input.purpose === 'approval_input' && (
            <p data-testid="provider-approval-amount">
              승인 검토 입력 금액 {frozen.input.priceSubtotal.amount}{' '}
              {frozen.input.priceSubtotal.currency} · 고정 대상{' '}
              {frozen.approvalTarget.frozenInputId} · 승인 사건은 별도 저장이며 미평가/직접비만
              확인한 자료는 승인할 수 없습니다.
            </p>
          )}
          <ScreenTable
            label="공급 입력 고정 근거 사슬"
            headings={['용도', '고정 근거', '현재 고정 권리', '원문/저장 hash']}
          >
            {frozen.input.inputManifest.evidenceBindings.map((b) => (
              <tr key={b.role}>
                <th scope="row">{b.role}</th>
                <td>
                  {b.evidence.id} · {b.evidence.hash}
                </td>
                <td>
                  {b.processingRights.id} · {b.processingRights.hash}
                </td>
                <td>
                  {b.capture.mode} · {b.capture.rawBytesHash ?? '원문 링크'} · {b.source.hash}
                </td>
              </tr>
            ))}
          </ScreenTable>
        </section>
      )}
      {onLedger && (
        <section aria-label="공급 가격의 비용 원장 소비">
          <ScreenNotice title="고정 경계의 가격 부분합 원장">
            선택한 가격을 포함하는 별도 원장을 생성합니다. 통화가 다르면 경계의 명시적 공개
            고정환율이 필요합니다. 이 저장으로 승인·계약·지급·실현 절감이 생성되지 않습니다.
          </ScreenNotice>
          <p>사용할 고정 경계 {boundaryRevisionId ?? '원장 경계 저장 필요'}</p>
          <label className={styles.form}>
            공급 비용 분류
            <select
              disabled={busy}
              value={categoryId}
              onChange={(e) => {
                setCategoryId(e.target.value as typeof categoryId)
                setPreview(null)
              }}
            >
              <option value="compute">컴퓨팅</option>
              <option value="model_api">모델 API</option>
            </select>
          </label>
          <label className={styles.form}>
            공급 경계 포함 입력 key
            <input
              disabled={busy}
              value={sourceLineKey}
              onChange={(e) => {
                setSourceLineKey(e.target.value)
                setPreview(null)
              }}
            />
          </label>
          <label className={styles.form}>
            공급 지급 시점 ISO · 미확인 시 비움
            <input
              disabled={busy}
              value={cashDate}
              onChange={(e) => {
                setCashDate(e.target.value)
                setPreview(null)
              }}
            />
          </label>
          <ScreenAction
            unavailable={
              busy ||
              !selection ||
              !sourceLineKey.trim() ||
              frozen?.input.purpose !== 'calculation_input'
            }
            unavailableReason={
              busy
                ? '요청을 처리하고 있습니다.'
                : !selection
                  ? '계산에 사용할 공급 자료를 먼저 확인하세요.'
                  : !sourceLineKey.trim()
                    ? '원천 행 참조를 먼저 확인하세요.'
                    : '계산 입력으로 고정한 공급 자료를 선택하세요.'
            }
            onClick={onPreview}
          >
            공급 가격 원장 미리보기
          </ScreenAction>
          {command.busy && previewing && (
            <ScreenAction
              onClick={() => {
                previewAbort.current?.abort()
                setPreview(null)
              }}
            >
              공급 원장 미리보기 취소
            </ScreenAction>
          )}
          {shownPreview && (
            <div data-testid="provider-cost-preview">
              <p>
                가격 범위 {shownPreview.priceScope} · 원 부분합{' '}
                {shownPreview.providerInput.priceSubtotal.amount}{' '}
                {shownPreview.providerInput.priceSubtotal.currency} · 지문{' '}
                {shownPreview.previewFingerprint}
              </p>
              <p>
                총비용 상태 {shownPreview.total.total.status} · 완전성{' '}
                {shownPreview.total.completeness.status} · 누락{' '}
                {shownPreview.total.completeness.missingFields.join(' / ') || '없음'}
              </p>
              {shownPreview.total.total.status === 'calculated' ? (
                <p>
                  경계 확인 금액 {shownPreview.total.total.value.amount}{' '}
                  {shownPreview.total.total.value.currency}
                </p>
              ) : shownPreview.total.total.status === 'unknown' &&
                shownPreview.total.total.knownPartial ? (
                <p>
                  경계 확인 부분합 {shownPreview.total.total.knownPartial.amount}{' '}
                  {shownPreview.total.total.knownPartial.currency}
                </p>
              ) : null}
              <ScreenAction
                unavailable={busy}
                unavailableReason={'요청을 처리하고 있습니다.'}
                onClick={() => setConfirm('ledger')}
              >
                공급 가격 부분합 새 원장 저장 확인
              </ScreenAction>
            </div>
          )}
        </section>
      )}
      {onCommercial && (
        <section aria-label="공급 가격의 상품 원가 소비">
          <ScreenNotice title="고정 상품 조건의 원가 정정">
            같은 기간·통화의 가격 부분합으로 원가 개정을 저장합니다. 판매가격·수요·다른 원가 가정은
            기존 값으로 보존하며 원가 완전성은 미확인으로 남습니다.
          </ScreenNotice>
          <p>상품 고정 개정 {commercial?.revision.id ?? '상품 조건 저장·현재 조회 필요'}</p>
          <ScreenAction
            unavailable={
              busy ||
              !selectedRef ||
              frozen?.input.purpose !== 'calculation_input' ||
              commercial?.revision.recordKind !== 'commercial_plan'
            }
            unavailableReason={
              busy
                ? '요청을 처리하고 있습니다.'
                : !selectedRef
                  ? '선택한 공급 참조를 먼저 확인하세요.'
                  : frozen?.input.purpose !== 'calculation_input'
                    ? '계산 입력으로 고정한 공급 자료를 선택하세요.'
                    : '상업 계획으로 고정한 계약 자료를 선택하세요.'
            }
            onClick={() => setConfirm('commercial')}
          >
            공급 가격을 상품 원가로 정정 확인
          </ScreenAction>
        </section>
      )}
      <ScreenDialog
        open={confirm !== null}
        title={
          confirm === 'freeze'
            ? '고정 공급 입력 저장 확인'
            : confirm === 'ledger'
              ? '가격 부분합 원장 저장 확인'
              : '상품 원가 정정 저장 확인'
        }
        onCancel={() => setConfirm(null)}
      >
        <p>
          고정 상품·가격·근거의 현재 권리를 서버에서 다시 확인합니다. 가격 부분합과 미확인 비용을
          구분하며 과거 고정 결과는 유지합니다.
        </p>
        {confirm === 'freeze' && price && (
          <p>
            단가 {price.unitPrice.amount} {price.unitPrice.currency} · 선언량 {quantity}{' '}
            {price.unitPrice.unit} · {purpose}
          </p>
        )}
        <ScreenAction onClick={() => setConfirm(null)}>공급 저장 취소</ScreenAction>
        <ScreenAction
          unavailable={busy}
          unavailableReason={'요청을 처리하고 있습니다.'}
          onClick={mutate}
        >
          공급 저장 확정
        </ScreenAction>
      </ScreenDialog>
      <details>
        <summary>공급 상품·가격·평가 정정</summary>
        {(['providerKey', 'providerName', 'region', 'sku', 'gpuModel'] as const).map((k) => (
          <label className={styles.form} key={k}>
            {
              {
                providerKey: '공급사 key',
                providerName: '공급사 이름',
                region: '공급 지역',
                sku: '공급 SKU',
                gpuModel: 'GPU 모델',
              }[k]
            }
            <input
              disabled={busy}
              value={offeringDraft[k]}
              onChange={(e) => setOfferingDraft({ ...offeringDraft, [k]: e.target.value })}
            />
          </label>
        ))}
        <label className={styles.form}>
          공급 지원 범위
          <select
            disabled={busy}
            value={offeringDraft.supportScope}
            onChange={(e) =>
              setOfferingDraft({
                ...offeringDraft,
                supportScope: e.target.value as ProviderOfferingFields['supportScope'],
              })
            }
          >
            <option value="unknown">미확인</option>
            <option value="included">포함</option>
            <option value="excluded">별도</option>
          </select>
        </label>
        <label className={styles.form}>
          공급 지원 설명
          <input
            disabled={busy}
            value={offeringDraft.supportDetails ?? ''}
            onChange={(e) =>
              setOfferingDraft({ ...offeringDraft, supportDetails: e.target.value || null })
            }
          />
        </label>
        <ScreenAction
          unavailable={
            busy ||
            ['providerKey', 'providerName', 'region', 'sku', 'gpuModel'].some(
              (k) => !offeringDraft[k as keyof ProviderOfferingFields],
            )
          }
          unavailableReason={
            busy ? '요청을 처리하고 있습니다.' : '공급업체·지역·SKU·GPU의 필수 정보를 입력하세요.'
          }
          onClick={() =>
            void command.run(async (signal) => {
              const v = await api.create(
                scope,
                {
                  ...offeringDraft,
                  provenance: { sourceKind: 'user_assumption', syntheticDependency: true },
                },
                command.key(prefix + '-create', offeringDraft),
                signal,
              )
              signal.throwIfAborted()
              clearFixed()
              setPrices([])
              await readOffering(v.offering.id, signal, v.revision.id)
              await loadOfferings(signal)
              rememberServerRef(prefix + '-offering', v.offering.id)
            })
          }
        >
          새 합성 공급 상품 저장
        </ScreenAction>
        <ScreenAction
          unavailable={busy || !view}
          unavailableReason={busy ? '요청을 처리하고 있습니다.' : '현재 자료를 먼저 확인하세요.'}
          onClick={() =>
            void command.run(async (signal) => {
              if (!view) return
              const v = await api.revise(
                scope,
                view,
                offeringDraft,
                command.key(prefix + '-revise', {
                  fields: offeringDraft,
                  revision: view.revision.id,
                }),
                signal,
              )
              signal.throwIfAborted()
              clearFixed()
              setPrices([])
              await readOffering(v.offering.id, signal, v.revision.id)
              await loadOfferings(signal)
            })
          }
        >
          공급 상품 새 개정 저장
        </ScreenAction>
        <label className={styles.form}>
          공급 가격 확인 수준
          <select
            disabled={busy}
            value={priceBasis}
            onChange={(e) => setPriceBasis(e.target.value as typeof priceBasis)}
          >
            <option value="hypothesis">가정</option>
            <option value="reviewed_quote">검토 견적</option>
            <option value="public_reference">고정 공개 가격</option>
          </select>
        </label>
        <label className={styles.form}>
          공급 가격 catalog ID
          <input disabled={busy} value={catalog} onChange={(e) => setCatalog(e.target.value)} />
        </label>
        <label className={styles.form}>
          공급 새 단가
          <input
            disabled={busy}
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </label>
        <label className={styles.form}>
          공급 가격 원 통화
          <input
            disabled={busy}
            value={priceCurrency}
            onChange={(e) => setPriceCurrency(e.target.value.toUpperCase())}
          />
        </label>
        <label className={styles.form}>
          공급 가격 단위
          <input disabled={busy} value={unit} onChange={(e) => setUnit(e.target.value)} />
        </label>
        {(['start', 'end', 'timeZone'] as const).map((k) => (
          <label className={styles.form} key={k}>
            공급 가격 {k === 'start' ? '시작 ISO' : k === 'end' ? '종료 ISO' : '시간대'}
            <input
              disabled={busy}
              value={pricePeriod[k]}
              onChange={(e) => setPricePeriod({ ...pricePeriod, [k]: e.target.value })}
            />
          </label>
        ))}
        <label className={styles.form}>
          공급 근거 범위
          <select
            disabled={busy}
            value={contextMode}
            onChange={(e) => setContextMode(e.target.value as typeof contextMode)}
          >
            <option value="organization">현재 조직 자료</option>
            <option value="public">고정 공개 자료</option>
          </select>
        </label>
        <label className={styles.form}>
          공급 근거 고정 개정 ID
          <input
            disabled={busy}
            value={evidenceId}
            onChange={(e) => setEvidenceId(e.target.value)}
          />
        </label>
        <label className={styles.form}>
          공급 적용성 고정 개정 ID
          <input
            disabled={busy}
            value={applicabilityId}
            onChange={(e) => setApplicabilityId(e.target.value)}
          />
        </label>
        <p>
          이미 저장된 고정 원문·권리·해당 상품 적용성 참조가 필요합니다. 공개 가격을 가상 값으로
          채우지 않습니다.
        </p>
        <ScreenAction
          unavailable={
            busy ||
            !view ||
            !editorNonNegative(amount) ||
            !/^[A-Z]{3}$/.test(priceCurrency) ||
            !unit.trim() ||
            !evidenceValid
          }
          unavailableReason={
            busy
              ? '요청을 처리하고 있습니다.'
              : !view
                ? '현재 자료를 먼저 확인하세요.'
                : !editorNonNegative(amount)
                  ? '금액은 0 이상의 올바른 수로 입력하세요.'
                  : !/^[A-Z]{3}$/.test(priceCurrency)
                    ? '통화는 세 자리 영문 대문자 코드로 입력하세요.'
                    : !unit.trim()
                      ? '단위를 먼저 확인하세요.'
                      : '근거 참조를 먼저 확인하세요.'
          }
          onClick={() =>
            void command.run(async (signal) => {
              if (!view) return
              const fields: ProviderPriceFields = {
                priceBasis,
                catalogId: catalog.trim() || null,
                unitPrice: { amount, currency: priceCurrency, unit },
                period: pricePeriod,
                evidence,
              }
              const saved = await api.recordPrice(
                scope,
                view,
                price?.id ?? null,
                fields,
                command.key(prefix + '-price', {
                  fields,
                  revision: view.revision.id,
                  previous: price?.id ?? null,
                }),
                signal,
              )
              const history = await api.prices(scope, view.offering.id, view.revision.id, signal)
              signal.throwIfAborted()
              clearFixed()
              setPrices(history.prices)
              setPriceId(saved.id)
            })
          }
        >
          공급 가격 새 고정 개정 저장
        </ScreenAction>
        <label className={styles.form}>
          공급 판단 채널
          <select
            disabled={busy}
            value={channel}
            onChange={(e) => setChannel(e.target.value as typeof channel)}
          >
            <option value="public_assessment">공개 평가</option>
            <option value="technical_measurement">기술 측정</option>
          </select>
        </label>
        <label className={styles.form}>
          공급 판단 상태
          <select
            disabled={busy}
            value={applicationStatus}
            onChange={(e) => setApplicationStatus(e.target.value as typeof applicationStatus)}
          >
            {['unknown', 'exact', 'compatible', 'approximate', 'not_applicable'].map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.form}>
          공급 판단 이유
          <input disabled={busy} value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
        <label className={styles.form}>
          공급 판단 차이 · 줄별
          <textarea
            disabled={busy}
            value={differences}
            onChange={(e) => setDifferences(e.target.value)}
          />
        </label>
        {channel === 'public_assessment' ? (
          <>
            <label className={styles.form}>
              공급 공개 점수
              <input
                disabled={
                  busy || applicationStatus === 'unknown' || applicationStatus === 'not_applicable'
                }
                value={score}
                onChange={(e) => setScore(e.target.value)}
              />
            </label>
            <label className={styles.form}>
              공급 공개 등급
              <input
                disabled={
                  busy || applicationStatus === 'unknown' || applicationStatus === 'not_applicable'
                }
                value={grade}
                onChange={(e) => setGrade(e.target.value)}
              />
            </label>
          </>
        ) : (
          <>
            {[
              ['공급 기술 측정 이름', measurementName, setMeasurementName],
              ['공급 기술 측정 값', measurementValue, setMeasurementValue],
              ['공급 기술 측정 단위', measurementUnit, setMeasurementUnit],
            ].map(([label, value, set]) => (
              <label className={styles.form} key={label as string}>
                {label as string}
                <input
                  disabled={
                    busy ||
                    applicationStatus === 'unknown' ||
                    applicationStatus === 'not_applicable'
                  }
                  value={value as string}
                  onChange={(e) => (set as (v: string) => void)(e.target.value)}
                />
              </label>
            ))}
          </>
        )}
        <ScreenAction
          unavailable={
            busy || !view || !reason.trim() || (applicationStatus !== 'unknown' && !evidenceValid)
          }
          unavailableReason={
            busy
              ? '요청을 처리하고 있습니다.'
              : !view
                ? '현재 자료를 먼저 확인하세요.'
                : !reason.trim()
                  ? '변경 이유를 먼저 확인하세요.'
                  : '적용 상태를 확인할 고정 근거를 입력하세요.'
          }
          onClick={() =>
            void command.run(async (signal) => {
              if (!view) return
              const hasValue = !['unknown', 'not_applicable'].includes(applicationStatus)
              const fields: ProviderApplicationFields = {
                channel,
                status: applicationStatus,
                reason,
                differences: differences.split('\n').filter((v) => v.trim()),
                evidence: applicationStatus === 'unknown' ? null : evidence,
                assessment:
                  channel === 'public_assessment' && hasValue && (score.trim() || grade.trim())
                    ? { score: score.trim() || null, grade: grade.trim() || null }
                    : null,
                measurement:
                  channel === 'technical_measurement' &&
                  hasValue &&
                  measurementName.trim() &&
                  measurementValue.trim() &&
                  measurementUnit.trim()
                    ? { name: measurementName, value: measurementValue, unit: measurementUnit }
                    : null,
              }
              await api.application(
                scope,
                view,
                fields,
                command.key(prefix + '-application', { fields, revision: view.revision.id }),
                signal,
              )
              const fresh = await api.read(scope, view.offering.id, view.revision.id, signal)
              signal.throwIfAborted()
              applyView(fresh)
              clearFixed()
            })
          }
        >
          공급 독립 판단 개정 저장
        </ScreenAction>
      </details>
      <ServerCommandRecovery
        error={command.error}
        errorDetails={command.errorDetails}
        busy={busy}
        onRead={() => void command.run(restore)}
        onRetry={command.retry}
      />
    </ScreenPanel>
  )
}
