'use client'
import { ServerCommandErrorView } from '@/presentation/enterprise/server-command-error-view'
import { useState } from 'react'
import type { EconomicEvaluationRevision } from '@/domain/enterprise/economic-evaluation'
import { EnterpriseObservationApiClient } from '@/infrastructure/api-client/enterprise-observation-api-client'
import { ServerEconomicEvaluationResult } from './server-economic-evaluation-result'
import { ServerReviewOutputPanel } from './server-review-output-client'
import type { EnterpriseCustomerReview } from '@/domain/enterprise/customer-review'
import type {
  CustomerReviewMaterialRevision,
  CustomerReviewEvaluationLink,
  CustomerReviewMaterialReference,
  CustomerReviewMaterialHead,
} from '@/domain/enterprise/customer-review-materials'
import { assertCustomerReviewMaterialReference } from '@/domain/enterprise/customer-review-materials'
import type { TcaEvaluationView } from '@/application/tca/evaluations'
import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import { EnterpriseCustomerReviewApiClient } from '@/infrastructure/api-client/enterprise-customer-review-api-client'
import {
  EnterpriseCustomerMaterialApiClient,
  type CustomerMaterialReviseBody,
  type CustomerMaterialEvaluateBody,
} from '@/infrastructure/api-client/enterprise-customer-material-api-client'
import { EnterpriseTcaApiClient } from '@/infrastructure/api-client/enterprise-tca-api-client'
import { PlatformApiError } from '@/infrastructure/api-client/platform-api-client'
import {
  ScreenPanel,
  ScreenNotice,
  ScreenAction,
} from '@/presentation/enterprise/screen-primitives'
import { ScreenDialog } from '@/presentation/enterprise/screen-dialog'
import {
  serverWorkspaceApi,
  serverRef,
  rememberServerRef,
  localSyntheticToken,
  useServerCommand,
  useServerInitialLoad,
} from './server-workspace-session'
import type { ServerWorkspaceBootstrap } from './server-workspace-types'
const client = new EnterpriseCustomerMaterialApiClient(serverWorkspaceApi),
  initialClient = new EnterpriseCustomerReviewApiClient(serverWorkspaceApi),
  tcaClient = new EnterpriseTcaApiClient(serverWorkspaceApi),
  observationClient = new EnterpriseObservationApiClient(serverWorkspaceApi)
type Draft = {
  mode: 'keep' | 'replace' | 'remove'
  references: readonly CustomerReviewMaterialReference[]
  referenceText?: string
}
function draftReferences(draft: Draft): readonly CustomerReviewMaterialReference[] | null {
  try {
    const refs: CustomerReviewMaterialReference[] =
      draft.referenceText === undefined ? [...draft.references] : JSON.parse(draft.referenceText)
    if (!Array.isArray(refs) || refs.length > 16) return null
    refs.forEach(assertCustomerReviewMaterialReference)
    return refs
  } catch {
    return null
  }
}
type Intent =
  | { kind: 'material'; body: CustomerMaterialReviseBody; key: string }
  | { kind: 'evaluation'; body: CustomerMaterialEvaluateBody; key: string }
export function ServerCustomerReviewMaterialsPanel() {
  const [scope, setScope] = useState<EnterpriseScopeDto | null>(null),
    [initial, setInitial] = useState<EnterpriseCustomerReview | null>(null),
    [sources, setSources] = useState<ServerWorkspaceBootstrap['customerMaterials']>(undefined),
    [serviceId, setServiceId] = useState(''),
    [period, setPeriod] = useState({ start: '', end: '', timeZone: 'UTC' }),
    [drafts, setDrafts] = useState<Record<string, Draft>>({}),
    [head, setHead] = useState<CustomerReviewMaterialHead>({ revisionId: null, generation: 0 }),
    [material, setMaterial] = useState<CustomerReviewMaterialRevision | null>(null),
    [evaluation, setEvaluation] = useState<CustomerReviewEvaluationLink | null>(null),
    [native, setNative] = useState<TcaEvaluationView | null>(null),
    [economic, setEconomic] = useState<EconomicEvaluationRevision | null>(null),
    [pastMaterial, setPastMaterial] = useState<CustomerReviewMaterialRevision | null>(null),
    [pastEvaluation, setPastEvaluation] = useState<CustomerReviewEvaluationLink | null>(null),
    [conflictHead, setConflictHead] = useState<CustomerReviewMaterialHead | null>(null),
    [pending, setPending] = useState<Intent | null>(null),
    [kind, setKind] = useState<'tca' | 'economic'>('tca'),
    [blockedFields, setBlockedFields] = useState<readonly string[]>([]),
    [confirm, setConfirm] = useState<Intent['kind'] | null>(null)
  const command = useServerCommand(() => {
    setMaterial(null)
    setEvaluation(null)
    setNative(null)
    setEconomic(null)
    setPastMaterial(null)
    setPastEvaluation(null)
    setConfirm(null)
  })
  const storeKey = (reviewId: string, org: string, suffix: string) =>
    `enterprise-customer-material:${org}:${reviewId}:${suffix}`
  const saveDraft = (next: Record<string, Draft>) => {
    setDrafts(next)
    if (initial && scope)
      sessionStorage.setItem(
        storeKey(initial.id, scope.organizationId, 'draft'),
        JSON.stringify(next),
      )
  }
  const readNative = async (
    next: EnterpriseScopeDto,
    fixed: CustomerReviewEvaluationLink,
    signal: AbortSignal,
  ) => {
    setNative(null)
    setEconomic(null)
    if (fixed.run.evaluationKind === 'tca') {
      const view = await tcaClient.read(next, fixed.run.runId, signal)
      signal.throwIfAborted()
      setNative(view)
    } else {
      const view = await observationClient.readEconomic(next, fixed.run.runId, signal)
      signal.throwIfAborted()
      const revision = view.revision
      if (
        revision.recordKind !== 'economic_evaluation' ||
        revision.id !== fixed.run.runId ||
        revision.organizationId !== next.organizationId ||
        revision.dataMode !== next.dataMode ||
        revision.document.inputHash !== fixed.run.inputHash ||
        revision.document.resultHash !== fixed.run.resultHash ||
        revision.serviceId !== fixed.run.serviceId ||
        revision.document.period.start !== fixed.run.period.start ||
        revision.document.period.end !== fixed.run.period.end ||
        revision.document.period.timeZone !== fixed.run.period.timeZone
      )
        throw new Error('고정 평가 link와 native Economic 계보가 다릅니다.')
      setEconomic(revision)
    }
  }
  const load = async (signal: AbortSignal) => {
    if (!(await localSyntheticToken())) throw new Error('전용 합성 서버가 필요합니다.')
    const response = await fetch('/__ui-fixture/bootstrap', { signal, cache: 'no-store' })
    if (!response.ok) throw new Error('서버 범위 조회 필요')
    const b = (await response.json()) as ServerWorkspaceBootstrap,
      next = { organizationId: b.scenario.tca.organizationId, dataMode: 'customer' as const }
    signal.throwIfAborted()
    setScope(next)
    setSources(b.customerMaterials)
    // 새 초기 입력서에는 이전 입력서의 고정 자료·평가를 표시하지 않는다. 과거 서버 개정은 삭제하지 않는다.
    setMaterial(null)
    setEvaluation(null)
    setNative(null)
    setEconomic(null)
    setPastMaterial(null)
    setPastEvaluation(null)
    setConflictHead(null)
    setBlockedFields([])
    const reviewId = serverRef('customerReview')
    if (!reviewId) {
      setInitial(null)
      return
    }
    const review = await initialClient.read(next, reviewId, signal).catch((e) => {
      setInitial(null)
      throw e
    })
    signal.throwIfAborted()
    setInitial(review)
    const prefix = (suffix: string) => storeKey(review.id, next.organizationId, suffix)
    const stored = sessionStorage.getItem(prefix('draft'))
    setDrafts(stored ? JSON.parse(stored) : {})
    const intent = sessionStorage.getItem(prefix('intent'))
    setPending(intent ? JSON.parse(intent) : null)
    const savedHead = sessionStorage.getItem(prefix('head')),
      h: CustomerReviewMaterialHead = savedHead
        ? JSON.parse(savedHead)
        : { revisionId: null, generation: 0 }
    setHead(h)
    if (h.revisionId) {
      const fixed = await client.read(next, review.id, h.revisionId, signal)
      signal.throwIfAborted()
      setMaterial(fixed)
      setServiceId(fixed.serviceId)
      setPeriod(fixed.period)
    } else if (b.customerMaterials) {
      setServiceId(b.customerMaterials.serviceId)
      setPeriod(b.customerMaterials.period)
    }
    const link = sessionStorage.getItem(prefix('evaluation'))
    if (link) {
      const fixed = await client.readEvaluation(next, review.id, link, signal)
      signal.throwIfAborted()
      setEvaluation(fixed)
      await readNative(next, fixed, signal)
    }
  }
  useServerInitialLoad(load, command.run)
  const requireScope = () => {
    if (!scope || !initial) throw new Error('초기 입력서를 먼저 저장·조회해야 합니다.')
    return { scope, review: initial }
  }
  const intent = (
    next:
      | Omit<Extract<Intent, { kind: 'material' }>, 'key'>
      | Omit<Extract<Intent, { kind: 'evaluation' }>, 'key'>,
  ): Intent => {
    const { scope, review } = requireScope(),
      saved =
        pending &&
        pending.kind === next.kind &&
        JSON.stringify(pending.body) === JSON.stringify(next.body)
          ? pending
          : { ...next, key: crypto.randomUUID() }
    sessionStorage.setItem(
      storeKey(review.id, scope.organizationId, 'intent'),
      JSON.stringify(saved),
    )
    setPending(saved)
    return saved
  }
  const finish = () => {
    const { scope, review } = requireScope()
    sessionStorage.removeItem(storeKey(review.id, scope.organizationId, 'intent'))
    setPending(null)
    setConfirm(null)
    setConflictHead(null)
  }
  const execute = (
    candidate:
      | Intent
      | Omit<Extract<Intent, { kind: 'material' }>, 'key'>
      | Omit<Extract<Intent, { kind: 'evaluation' }>, 'key'>,
  ) =>
    command.run(async (signal) => {
      const saved = 'key' in candidate ? candidate : intent(candidate)
      const { scope, review } = requireScope()
      setBlockedFields([])
      try {
        if (saved.kind === 'material') {
          const v = await client.revise(scope, review.id, saved.body, saved.key, signal)
          signal.throwIfAborted()
          const h = { revisionId: v.id, generation: v.generation }
          sessionStorage.setItem(
            storeKey(review.id, scope.organizationId, 'head'),
            JSON.stringify(h),
          )
          rememberServerRef('customerMaterial', v.id)
          if (
            !sessionStorage.getItem(storeKey(review.id, scope.organizationId, 'originalMaterial'))
          )
            sessionStorage.setItem(
              storeKey(review.id, scope.organizationId, 'originalMaterial'),
              v.id,
            )
          setHead(h)
          setMaterial(await client.read(scope, review.id, v.id, signal))
          setEvaluation(null)
          setNative(null)
          setEconomic(null)
          sessionStorage.removeItem(storeKey(review.id, scope.organizationId, 'evaluation'))
          saveDraft({})
        } else {
          const v = await client.evaluate(scope, review.id, saved.body, saved.key, signal)
          signal.throwIfAborted()
          sessionStorage.setItem(storeKey(review.id, scope.organizationId, 'evaluation'), v.id)
          if (
            !sessionStorage.getItem(storeKey(review.id, scope.organizationId, 'originalEvaluation'))
          )
            sessionStorage.setItem(
              storeKey(review.id, scope.organizationId, 'originalEvaluation'),
              v.id,
            )
          rememberServerRef('customerEvaluation', v.id)
          setEvaluation(await client.readEvaluation(scope, review.id, v.id, signal))
          await readNative(scope, v, signal)
        }
        signal.throwIfAborted()
        finish()
      } catch (e) {
        if (e instanceof PlatformApiError && Array.isArray(e.details?.missingFields))
          setBlockedFields(
            e.details.missingFields.filter((x): x is string => typeof x === 'string'),
          )
        if (e instanceof PlatformApiError && [403, 404].includes(e.status)) setInitial(null)
        if (e instanceof PlatformApiError && e.code === 'STALE_REVISION') {
          const h = e.details?.currentHead
          if (
            h &&
            typeof h === 'object' &&
            'revisionId' in h &&
            'generation' in h &&
            typeof h.revisionId === 'string' &&
            typeof h.generation === 'number'
          )
            setConflictHead({ revisionId: h.revisionId, generation: h.generation })
        }
        throw e
      }
    })
  const submit = () => {
    const changes = Object.entries(drafts)
      .filter(([, v]) => v.mode !== 'keep')
      .map(([requirementKey, v]) => ({
        requirementKey,
        references: v.mode === 'remove' ? [] : (draftReferences(v) ?? []),
      }))
    const next: Omit<Extract<Intent, { kind: 'material' }>, 'key'> = {
      kind: 'material',
      body: {
        serviceId,
        period,
        expectedRevisionId: head.revisionId,
        expectedGeneration: head.generation,
        changes,
      },
    }
    void execute(next)
  }
  const evaluate = () => {
    if (!head.revisionId) return
    void execute({
      kind: 'evaluation',
      body: {
        materialRevisionId: head.revisionId,
        expectedGeneration: head.generation,
        evaluationKind: kind,
      },
    })
  }
  const readPast = () =>
    command.run(async (signal) => {
      const { scope, review } = requireScope(),
        a = sessionStorage.getItem(storeKey(review.id, scope.organizationId, 'originalMaterial')),
        b = sessionStorage.getItem(storeKey(review.id, scope.organizationId, 'originalEvaluation'))
      if (a) setPastMaterial(await client.read(scope, review.id, a, signal))
      if (b) setPastEvaluation(await client.readEvaluation(scope, review.id, b, signal))
    })
  return (
    <ScreenPanel title="고정 자료 부분 교체·새 평가">
      <ScreenNotice title="합성 typed 자료 · 고객 연결 보류">
        초기 원본은 audit_only입니다. 고정 자료 참조만 제출하고 금액·승인·브라우저 mock 값을
        복사하지 않습니다. 제출하지 않은 요구는 유지하며 자료 제거는 명시적으로 선택합니다.
        미입수·합성 의존·not_approved를 보존합니다.
      </ScreenNotice>
      <ServerCommandErrorView error={command.error} details={command.errorDetails} />
      {!!blockedFields.length && (
        <p data-testid="customer-material-blocked">
          새 평가에 필요한 미입수 typed 입력 {blockedFields.join(' / ')} · 금액 미생성
        </p>
      )}
      <ScreenAction
        unavailable={command.busy}
        unavailableReason={'요청을 처리하고 있습니다.'}
        onClick={() => void command.run(load)}
      >
        초기 입력서·고정 자료 다시 조회
      </ScreenAction>
      {!initial && <p>서버 초기 입력서 저장 후 다시 조회하면 자료를 연결할 수 있습니다.</p>}
      {pending && (
        <ScreenAction
          unavailable={command.busy}
          unavailableReason={'요청을 처리하고 있습니다.'}
          onClick={() => void execute(pending)}
        >
          같은 자료·평가 명령 재시도
        </ScreenAction>
      )}
      {conflictHead && (
        <>
          <p>
            서버 현재 head {conflictHead.revisionId} · generation {conflictHead.generation} · 초안
            유지
          </p>
          <ScreenAction
            unavailable={command.busy}
            unavailableReason={'요청을 처리하고 있습니다.'}
            onClick={() =>
              void command.run(async (signal) => {
                const { scope, review } = requireScope()
                sessionStorage.setItem(
                  storeKey(review.id, scope.organizationId, 'head'),
                  JSON.stringify(conflictHead),
                )
                setHead(conflictHead)
                setMaterial(await client.read(scope, review.id, conflictHead.revisionId!, signal))
                setConflictHead(null)
              })
            }
          >
            현재 head 채택·초안 유지
          </ScreenAction>
        </>
      )}
      {initial && (
        <>
          <p>
            입력서 {initial.id} · 고객 연결 CUSTOMER-01~05 보류 · 현재 자료 generation{' '}
            {head.generation}
          </p>
          <fieldset disabled={command.busy}>
            <legend>같은 업무·기간</legend>
            <label>
              자료 업무 ID
              <input
                aria-label="자료 업무 ID"
                value={serviceId}
                onChange={(e) => setServiceId(e.target.value)}
              />
            </label>
            {(['start', 'end', 'timeZone'] as const).map((k) => (
              <label key={k}>
                자료 기간 {k}
                <input
                  aria-label={`자료 기간 ${k}`}
                  value={period[k]}
                  onChange={(e) => setPeriod({ ...period, [k]: e.target.value })}
                />
              </label>
            ))}
          </fieldset>
          {initial.requirements.map((need) => {
            const draft = drafts[need.key] ?? { mode: 'keep' as const, references: [] }
            return (
              <fieldset key={need.key} disabled={command.busy}>
                <legend>
                  {need.question} · {need.ownerRole}
                </legend>
                <p>
                  필요 필드 {need.requiredFields.join(' / ')} · {need.key}
                </p>
                <label>
                  자료 변경 · {need.key}
                  <select
                    aria-label={`자료 변경 · ${need.key}`}
                    value={draft.mode}
                    onChange={(e) =>
                      saveDraft({
                        ...drafts,
                        [need.key]: { ...draft, mode: e.target.value as Draft['mode'] },
                      })
                    }
                  >
                    <option value="keep">미제출 · 기존 유지</option>
                    <option value="replace">고정 자료 교체</option>
                    <option value="remove">이 요구의 자료 제거</option>
                  </select>
                </label>
                {draft.mode === 'replace' && (
                  <>
                    <p>
                      고정 종류·개정 ID·hash를 제출합니다. 필드 충족과 근거 권리는 서버가
                      확인합니다.
                    </p>
                    {sources?.candidates.map((c) => (
                      <label key={c.reference.revisionId}>
                        <input
                          type="checkbox"
                          aria-label={`${need.key} · ${c.reference.kind === 'measurement_dataset' ? '합성 측정 자료 · 서버 필드 확인' : c.label}`}
                          checked={draft.references.some(
                            (x) => x.revisionId === c.reference.revisionId,
                          )}
                          onChange={(e) =>
                            saveDraft({
                              ...drafts,
                              [need.key]: {
                                ...draft,
                                referenceText: undefined,
                                references: e.target.checked
                                  ? [...draft.references, c.reference]
                                  : draft.references.filter(
                                      (x) => x.revisionId !== c.reference.revisionId,
                                    ),
                              },
                            })
                          }
                        />
                        {c.reference.kind === 'measurement_dataset'
                          ? '합성 측정 자료 · 서버 필드 확인'
                          : c.label}{' '}
                        · {c.reference.kind} · {c.reference.revisionId}
                      </label>
                    ))}
                    <label>
                      고정 참조 JSON · {need.key}
                      <textarea
                        aria-label={`고정 참조 JSON · ${need.key}`}
                        value={draft.referenceText ?? JSON.stringify(draft.references)}
                        onChange={(e) =>
                          saveDraft({
                            ...drafts,
                            [need.key]: { ...draft, referenceText: e.target.value },
                          })
                        }
                      />
                    </label>
                    {draftReferences(draft) === null && (
                      <p>
                        자료 참조 JSON의 종류·UUID·hash를 확인해야 저장할 수 있습니다. 입력 초안은
                        보존합니다.
                      </p>
                    )}
                  </>
                )}
              </fieldset>
            )
          })}
          <ScreenAction
            unavailable={
              command.busy ||
              !Object.values(drafts).some((x) => x.mode !== 'keep') ||
              Object.values(drafts).some((x) => x.mode === 'replace' && !draftReferences(x)?.length)
            }
            unavailableReason={
              command.busy
                ? '요청을 처리하고 있습니다.'
                : !Object.values(drafts).some((x) => x.mode !== 'keep')
                  ? '변경할 자료를 먼저 선택하세요.'
                  : '교체할 자료의 고정 참조를 입력하세요.'
            }
            onClick={() => setConfirm('material')}
          >
            자료 개정 저장 확인
          </ScreenAction>
          <label>
            새 평가 종류
            <select
              aria-label="새 평가 종류"
              value={kind}
              onChange={(e) => setKind(e.target.value as 'tca' | 'economic')}
            >
              <option value="tca">TC Result3</option>
              <option value="economic">Economic1</option>
            </select>
          </label>
          <ScreenAction
            unavailable={command.busy || !head.revisionId}
            unavailableReason={
              command.busy
                ? '요청을 처리하고 있습니다.'
                : '자료의 현재 고정 개정을 먼저 확인하세요.'
            }
            onClick={() => setConfirm('evaluation')}
          >
            현재 자료로 새 평가 확인
          </ScreenAction>
          <ScreenAction
            unavailable={command.busy}
            unavailableReason={'요청을 처리하고 있습니다.'}
            onClick={() => void readPast()}
          >
            처음 고정 자료·평가 조회
          </ScreenAction>
        </>
      )}
      {material && (
        <div data-testid="customer-material-fixed">
          <p>
            자료 {material.id} · generation {material.generation} · hash {material.payloadHash}
          </p>
          <p>
            {material.dataMode} · 완전성 {material.completeness} · 합성 의존{' '}
            {String(material.syntheticDependency)} · {material.approvalState}
          </p>
          <p>
            미입수 {material.missingFields.join(' / ') || '없음'} · 남은 합성 의존{' '}
            {material.remainingSyntheticDependencies.join(' / ') || '없음'}
          </p>
          <p>
            미제출 요구 {material.unsubmittedRequirementKeys.join(' / ') || '없음'} · 원본{' '}
            {material.derivedFrom.relationship}
          </p>
          {material.requirements.map((n) => (
            <p key={n.key}>
              {n.key} · {n.status} · 제공 {n.providedFields.join(' / ') || '없음'} · 미입수{' '}
              {n.missingFields.join(' / ') || '없음'}
            </p>
          ))}
        </div>
      )}
      {evaluation && (
        <div data-testid="customer-evaluation-fixed">
          <p>
            평가 link {evaluation.id} · 새 run {evaluation.run.runId} ·{' '}
            {evaluation.run.evaluationKind} · {evaluation.run.format}/{evaluation.run.version}
          </p>
          <p>
            {evaluation.resultLabel} · {evaluation.approvalState} · 상태{' '}
            {evaluation.run.resultState} · 합성 의존 {String(evaluation.run.syntheticDependency)}
          </p>
          <p>
            입력 hash {evaluation.run.inputHash} · 결과 hash {evaluation.run.resultHash} · material
            manifest {evaluation.materialManifestHash}
          </p>
          <p>
            미입수 {evaluation.run.missingFields.join(' / ') || '없음'} · 다음 입력{' '}
            {evaluation.run.nextInput.join(' / ') || '없음'}
          </p>
          {native?.document && (
            <p data-testid="customer-native-tca">
              서버 TC 전체 {native.document.result.total.status} ·{' '}
              {native.document.result.total.status === 'calculated'
                ? `${native.document.result.total.value.amount} ${native.document.result.total.value.currency}`
                : native.document.result.total.status === 'unknown'
                  ? `${native.document.result.total.reasonCode} · 알려진 부분 ${native.document.result.total.knownPartial?.amount ?? '없음'} ${native.document.result.total.knownPartial?.currency ?? ''}`
                  : native.document.result.total.reasonCode}{' '}
              · 단위 비용 {native.document.result.unitCost.status}
            </p>
          )}
        </div>
      )}
      {scope && economic && (
        <ServerEconomicEvaluationResult
          key={economic.id}
          revision={economic}
          returnPath="/enterprise/synthetic-server/prepare-customer-review"
        />
      )}
      {scope && native?.document && (
        <ServerReviewOutputPanel
          key={`tca:${native.runId}`}
          target={{
            scope,
            kind: 'tca',
            runId: native.runId,
            expectedFingerprint: native.fingerprint,
            returnPath: '/enterprise/synthetic-server/prepare-customer-review',
            returnPeriod: period,
          }}
        />
      )}
      {pastMaterial && (
        <p data-testid="customer-material-past">
          처음 자료 {pastMaterial.id} · generation {pastMaterial.generation} · hash{' '}
          {pastMaterial.payloadHash}
        </p>
      )}
      {pastEvaluation && (
        <p data-testid="customer-evaluation-past">
          처음 평가 {pastEvaluation.id} · run {pastEvaluation.run.runId} · 입력{' '}
          {pastEvaluation.run.inputHash} · 결과 {pastEvaluation.run.resultHash} ·{' '}
          {pastEvaluation.approvalState}
        </p>
      )}
      <ScreenDialog
        open={!!confirm}
        title={confirm === 'material' ? '자료 개정 저장 확인' : '새 평가 고정 확인'}
        onCancel={() => setConfirm(null)}
      >
        <p>
          {confirm === 'material'
            ? '선택한 요구만 교체·제거합니다. 미제출 요구는 유지합니다.'
            : '현재 자료 manifest로 새 평가를 생성합니다. 과거 평가·초기 원본을 변경하지 않습니다.'}{' '}
          고객 연결·승인·지급은 보류합니다.
        </p>
        <ScreenAction onClick={() => setConfirm(null)}>자료·평가 저장 취소</ScreenAction>
        <ScreenAction
          unavailable={command.busy}
          unavailableReason={'요청을 처리하고 있습니다.'}
          onClick={() => (confirm === 'material' ? submit() : evaluate())}
        >
          {confirm === 'material' ? '고정 자료 개정 저장' : '새 평가 서버 고정'}
        </ScreenAction>
      </ScreenDialog>
    </ScreenPanel>
  )
}
