'use client'
import { ServerCommandErrorView } from '@/presentation/enterprise/server-command-error-view'
import { ServerBaselineMappingEditor } from './server-baseline-mapping-editor'
import { ServerContractTransitionPanel } from './server-contract-transition-panel'
import { ServerContractPrepaymentPanel } from './server-contract-prepayment-panel'
import { ServerSharedResourceLedgerPanel } from './server-shared-resource-ledger-panel'
import { useState, useRef } from 'react'
import { usePresentationNavigation } from '@/presentation/enterprise/presentation-navigation-context'
import { editorNonNegative } from '@/application/enterprise/ui-number-input'
import {
  EnterpriseInvestmentWorkflowsApiClient,
  type InvestmentAllocation,
  type InvestmentComparison,
  type InvestmentDependencyPreview,
  type InvestmentAuthorization,
  type InvestmentBudget,
  type InvestmentBudgetState,
  type InvestmentBusinessServices,
} from '@/infrastructure/api-client/enterprise-investment-workflows-api-client'
import type {
  InvestmentServerView,
  PortfolioServerEvaluation,
} from '@/infrastructure/api-client/enterprise-investment-api-client'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import {
  serverWorkspaceApi,
  useServerCommand,
  useServerInitialLoad,
  serverRef,
  rememberServerRef,
} from './server-workspace-session'
import {
  ScreenAction,
  ScreenNotice,
  ScreenPanel,
  ScreenTable,
} from '@/presentation/enterprise/screen-primitives'
import { ScreenDialog } from '@/presentation/enterprise/screen-dialog'
import { ServerCommandRecovery } from '@/presentation/enterprise/server-command-recovery'
import { InvestmentComparisonResult } from '@/presentation/enterprise/investment-comparison-result'
import styles from '@/presentation/enterprise/screens.module.css'
import type { InvestmentBudgetTarget } from '@/application/enterprise/dtos/investment-command-options'
import { usePresentationEditGuard } from '@/presentation/enterprise/presentation-edit-guard'
const api = new EnterpriseInvestmentWorkflowsApiClient(serverWorkspaceApi)
const approvalBasisLabels = {
  cash: '현금 지출',
  period_cost: '기간 원가',
  commitment: '잔여 의무',
} as const
const approvalScopeLabels = {
  full_tca: '전체원가(TCA) 범위',
  direct_only: '직접비 범위',
  unknown: '비용 범위 미확인',
} satisfies Record<PortfolioServerEvaluation['document']['result']['costScope'], string>
type Selection = Awaited<ReturnType<EnterpriseInvestmentWorkflowsApiClient['currentDecision']>>
type BaselineMapping = Awaited<
  ReturnType<EnterpriseInvestmentWorkflowsApiClient['readBaselineMapping']>
>
export function ServerInvestmentWorkflowsPanel({
  bootstrap: b,
  view,
  kind,
  evaluation,
  selection,
  onRevision,
  parentBusy,
  budgetTargets,
}: {
  readonly parentBusy: boolean
  readonly budgetTargets?: readonly InvestmentBudgetTarget[]
  readonly bootstrap: {
    readonly scenario: { readonly tca: EnterpriseScope }
    readonly operatingService: { readonly revision: { readonly id: string } }
    readonly projectId?: string
    readonly contractChoices?: readonly InvestmentServerView[]
    readonly transitionAsOf?: string
    readonly initialAllocation?: InvestmentAllocation
    readonly ledgerScenario?: import('@/application/tca/documents').ScenarioInput7
  }
  readonly view: InvestmentServerView
  readonly kind: 'resource' | 'contract' | 'portfolio'
  readonly evaluation: PortfolioServerEvaluation | null
  readonly selection: Selection
  readonly onRevision: (view: InvestmentServerView) => void
}) {
  const presentation = usePresentationNavigation()
  const scope = b.scenario.tca,
    revision = view.revision
  const [allocation, setAllocation] = useState<InvestmentAllocation | null>(null),
    [beforeAllocation, setBeforeAllocation] = useState(''),
    [resourceResult, setResourceResult] = useState<InvestmentComparison | null>(null),
    [dependency, setDependency] = useState<InvestmentDependencyPreview | null>(null),
    [authorization, setAuthorization] = useState<InvestmentAuthorization | null>(null),
    [budget, setBudget] = useState<InvestmentBudget | null>(null),
    [budgetState, setBudgetState] = useState<InvestmentBudgetState | null>(null)
  const [recipientA, setRecipientA] = useState(b.operatingService.revision.id),
    [recipientB, setRecipientB] = useState(''),
    [services, setServices] = useState<InvestmentBusinessServices>([]),
    [weightA, setWeightA] = useState('0.6'),
    [weightB, setWeightB] = useState('0.4'),
    [sourceChoices, setSourceChoices] = useState<
      Record<string, { kind: 'direct' | 'shared'; removed: boolean; removable: boolean | null }>
    >({})
  const [allocationPolicy, setAllocationPolicy] = useState<'fixed_ratio' | 'weighted'>(
      'fixed_ratio',
    ),
    [extraRecipients, setExtraRecipients] = useState<
      { serviceRevisionId: string; weight: string }[]
    >([])
  const [approvalLimit, setApprovalLimit] = useState(''),
    [approvalReason, setApprovalReason] = useState(''),
    [approvalConditions, setApprovalConditions] = useState(''),
    [approvalBasis, setApprovalBasis] = useState<'cash' | 'period_cost' | 'commitment'>('cash'),
    [approvalDialog, setApprovalDialog] = useState(false),
    [previousAuthorization, setPreviousAuthorization] = useState('')
  const intendedAllocation = useRef<string | null>(null)
  const [reserveAmount, setReserveAmount] = useState(''),
    [allocationId, setAllocationId] = useState(''),
    [baselineId, setBaselineId] = useState(''),
    [projectId, setProjectId] = useState(b.projectId ?? ''),
    [mappingId, setMappingId] = useState(''),
    [mapping, setMapping] = useState<BaselineMapping | null>(null)
  const command = useServerCommand(() => {
    setAllocation(null)
    setServices([])
    setResourceResult(null)
    setDependency(null)
    setAuthorization(null)
    setPreviousAuthorization('')
    setAllocationId('')
    setBudget(null)
    setBudgetState(null)
    setMapping(null)
  })
  const readPortfolioState = async (signal: AbortSignal, preferredAllocation?: string) => {
    setAuthorization(null)
    setBudget(null)
    setBudgetState(null)
    const [head, current] = await Promise.all([
      api.currentAuthorization(scope, view.identity.id, signal),
      api.budgetLinks(scope, view.identity.id, signal),
    ])
    signal.throwIfAborted()
    if (
      head?.id !== current.authorization?.id ||
      head?.fingerprint !== current.authorization?.fingerprint ||
      head?.portfolioRevisionId !== current.authorization?.portfolioRevisionId
    )
      throw new Error(
        '현재 승인 참조가 조회 중 바뀌었습니다. 현재 승인·예산 상태를 다시 읽어 주세요.',
      )
    setAuthorization(head)
    setPreviousAuthorization(head?.id ?? '')
    setBudgetState(current)
    const remembered = preferredAllocation ?? serverRef(`budgetAllocation-${view.identity.id}`),
      heads = current.links.filter((link) => link.status !== 'superseded'),
      selected =
        remembered === 'new'
          ? undefined
          : (heads.find((link) => link.allocationId === remembered) ??
            (heads.length === 1 ? heads[0] : undefined))
    setAllocationId(selected?.allocationId ?? '')
    if (selected) rememberServerRef(`budgetAllocation-${view.identity.id}`, selected.allocationId)
    intendedAllocation.current = null
    if (head) rememberServerRef(`authorization-${view.identity.id}`, head.id)
    if (selected?.mappingRevision) {
      const fixed = selected.mappingRevision
      setMapping(fixed)
      setMappingId(fixed.id)
      setBaselineId(fixed.baselineId)
      setProjectId(fixed.projectId)
    }
  }
  const read = async (signal: AbortSignal) => {
    if (kind === 'resource' && 'period' in revision) {
      const items = await api.services(scope, signal)
      signal.throwIfAborted()
      setServices(
        items.filter(
          (item) =>
            Date.parse(item.revision.effectivePeriod.start) <= Date.parse(revision.period.start) &&
            Date.parse(item.revision.effectivePeriod.end) >= Date.parse(revision.period.end),
        ),
      )
    }
    const id =
      serverRef(`allocationRevision-${view.identity.id}`) ?? b.initialAllocation?.revision.id
    if (kind === 'resource' && id) {
      const v = await api.readAllocation(scope, id, signal)
      signal.throwIfAborted()
      setAllocation(v)
      setAllocationPolicy(v.revision.policy.kind)
      setExtraRecipients(v.revision.recipients.slice(2).map((r) => ({ ...r })))
      if (v.revision.recipients[0]) {
        setRecipientA(v.revision.recipients[0].serviceRevisionId)
        setWeightA(v.revision.recipients[0].weight)
      }
      if (v.revision.recipients[1]) {
        setRecipientB(v.revision.recipients[1].serviceRevisionId)
        setWeightB(v.revision.recipients[1].weight)
      }
    }
    if (kind === 'portfolio') await readPortfolioState(signal)
    const rememberedMapping = serverRef(`baselineMapping-${view.identity.id}`)
    if (kind === 'portfolio' && rememberedMapping) {
      const fixed = await api.readBaselineMapping(scope, rememberedMapping, signal)
      signal.throwIfAborted()
      setMapping(fixed)
      setMappingId(fixed.id)
      setBaselineId(fixed.baselineId)
      setProjectId(fixed.projectId)
    }
  }
  useServerInitialLoad(read, command.run)
  const blocked = parentBusy || command.busy
  usePresentationEditGuard(
    !!(approvalLimit || approvalReason || approvalConditions || reserveAmount),
    command.busy,
  )
  const selectedBudgetLink = budgetState
      ? (budgetState.links.find(
          (link) => link.allocationId === allocationId && link.status !== 'superseded',
        ) ?? null)
      : (budget?.link ?? null),
    budgetSummary = budgetState?.summary ?? budget?.summary ?? null
  const eligible =
    evaluation?.portfolioRevisionId === revision.id &&
    evaluation?.document.result.status === 'feasible' &&
    evaluation.document.result.costScope === 'full_tca' &&
    !!selection &&
    selection.evaluationRunId === evaluation?.id &&
    selection.fingerprint === evaluation?.document.fingerprint &&
    (selection.disposition === undefined || selection.disposition === 'selected')
  const approvalCost = evaluation?.document.result.costs[approvalBasis]
  const approvalAmountReady =
    editorNonNegative(approvalLimit) &&
    approvalCost?.status === 'calculated' &&
    approvalCost.value.currency === revision.currency
  return (
    <ScreenPanel
      title={
        kind === 'resource'
          ? '공유 배부·한 업무 중단 검토'
          : kind === 'contract'
            ? '지급·기간 원가·전환 검토'
            : '선행 검토·독립 투자 승인·예산 연결'
      }
    >
      <ServerCommandErrorView error={command.error} details={command.errorDetails} />
      <ServerCommandRecovery
        error={command.error}
        errorDetails={command.errorDetails}
        busy={blocked}
        onRead={() => void command.run(read)}
        onRetry={command.retry}
      />
      {kind === 'resource' && 'costLines' in revision && (
        <>
          <ScreenNotice title="배부와 조직 비용을 구분합니다">
            같은 공유 원천의 배부를 정정합니다. 한 업무 배부가 감소해도 공유 원천 총비용을 절감으로
            표시하지 않습니다.
          </ScreenNotice>
          {revision.costLines.length === 0 && (
            <p>확인할 공유 원천 비용 행을 편집하고 자원 개정을 먼저 저장해 주세요.</p>
          )}
          <>
            <label className={styles.form}>
              배부 방식
              <select
                value={allocationPolicy}
                disabled={blocked}
                onChange={(e) => {
                  setAllocationPolicy(e.target.value as typeof allocationPolicy)
                  setResourceResult(null)
                }}
              >
                <option value="fixed_ratio">고정 비율 · 남은 금액은 미배분</option>
                <option value="weighted">가중치 · 원천 금액 전체 배부</option>
              </select>
            </label>
            <label className={styles.form}>
              배부 업무 A 고정 개정
              <select value={recipientA} onChange={(event) => setRecipientA(event.target.value)}>
                <option value="">같은 기간 업무 선택</option>
                {services.map((item) => (
                  <option key={item.revision.id} value={item.revision.id}>
                    {item.revision.name}
                    {!presentation && ` · ${item.revision.id}`}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.form}>
              배부 비율 · 업무 A
              <input value={weightA} onChange={(event) => setWeightA(event.target.value)} />
            </label>
            <label className={styles.form}>
              배부 업무 B 고정 개정
              <select value={recipientB} onChange={(event) => setRecipientB(event.target.value)}>
                <option value="">같은 기간의 다른 업무 선택</option>
                {services
                  .filter((item) => item.revision.id !== recipientA)
                  .map((item) => (
                    <option key={item.revision.id} value={item.revision.id}>
                      {item.revision.name}
                      {!presentation && ` · ${item.revision.id}`}
                    </option>
                  ))}
              </select>
            </label>
            <label className={styles.form}>
              배부 비율 · 업무 B
              <input value={weightB} onChange={(event) => setWeightB(event.target.value)} />
            </label>
            {extraRecipients.map((recipient, index) => (
              <fieldset key={index}>
                <legend>추가 배부 업무 {index + 3}</legend>
                <label className={styles.form}>
                  배부 업무 · {index + 3}
                  <select
                    value={recipient.serviceRevisionId}
                    disabled={blocked}
                    onChange={(e) => {
                      setExtraRecipients(
                        extraRecipients.map((r, i) =>
                          i === index ? { ...r, serviceRevisionId: e.target.value } : r,
                        ),
                      )
                      setResourceResult(null)
                    }}
                  >
                    <option value="">업무 선택</option>
                    {services.map((s) => (
                      <option key={s.revision.id} value={s.revision.id}>
                        {s.revision.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={styles.form}>
                  배부 값 · {index + 3}
                  <input
                    value={recipient.weight}
                    disabled={blocked}
                    onChange={(e) => {
                      setExtraRecipients(
                        extraRecipients.map((r, i) =>
                          i === index ? { ...r, weight: e.target.value } : r,
                        ),
                      )
                      setResourceResult(null)
                    }}
                  />
                </label>
                <button
                  type="button"
                  disabled={blocked}
                  onClick={() => setExtraRecipients(extraRecipients.filter((_, i) => i !== index))}
                >
                  배부 업무 제거
                </button>
              </fieldset>
            ))}
            <button
              type="button"
              disabled={blocked || extraRecipients.length >= 10}
              onClick={() =>
                setExtraRecipients([...extraRecipients, { serviceRevisionId: '', weight: '1' }])
              }
            >
              배부 업무 추가
            </button>
            <ScreenAction
              unavailable={
                blocked ||
                !revision.costLines.length ||
                !recipientA ||
                !recipientB ||
                recipientA === recipientB
              }
              unavailableReason="같은 자원 기간을 포함하는 서로 다른 고정 업무 개정 두 개를 선택해 주세요."
              onClick={() =>
                void command.run(async (signal) => {
                  const fields = {
                    poolRevisionId: revision.id,
                    sourceCostLineId: revision.costLines[0]!.id,
                    policy: { kind: allocationPolicy, minorUnit: '1' },
                    recipients: [
                      { serviceRevisionId: recipientA, weight: weightA },
                      { serviceRevisionId: recipientB, weight: weightB },
                      ...extraRecipients,
                    ],
                  }
                  const current =
                    allocation?.revision.poolRevisionId === revision.id ? allocation : null
                  const v = await api.allocate(
                    scope,
                    fields,
                    current,
                    command.key('allocate', { fields, revision: current?.revision.id }),
                    signal,
                  )
                  signal.throwIfAborted()
                  if (current) setBeforeAllocation(current.revision.id)
                  setAllocation(v)
                  setResourceResult(null)
                  rememberServerRef(`allocationRevision-${view.identity.id}`, v.revision.id)
                })
              }
            >
              공유 비용 배부 개정 저장
            </ScreenAction>
            <ScreenAction
              unavailable={blocked}
              unavailableReason={'요청을 처리하고 있습니다.'}
              onClick={() => {
                setWeightA('0')
                // 다른 업무 배부를 자동으로 증가시키지 않습니다.
                setResourceResult(null)
              }}
            >
              업무 중단 · A 가정 배부 초안 변경
            </ScreenAction>
            <ScreenAction
              unavailable={blocked}
              unavailableReason={'요청을 처리하고 있습니다.'}
              onClick={() => {
                setWeightB('0')
                setResourceResult(null)
              }}
            >
              업무 중단 · B 가정 배부 초안 변경
            </ScreenAction>
            {allocation && (
              <>
                <p data-testid="allocation-revision">
                  배부 고정 개정 {allocation.revision.id} · 세대 {allocation.revision.revisionNo}
                </p>
                <ScreenTable label="고정 공유 비용 배부" headings={['업무 고정 개정', '배부 금액']}>
                  {allocation.result.allocations.map((row) => (
                    <tr key={row.id}>
                      <th scope="row">
                        {services.find((s) => s.revision.id === row.id)?.revision.name ?? row.id}
                      </th>
                      <td>
                        {row.amount.amount} {row.amount.currency}
                      </td>
                    </tr>
                  ))}
                </ScreenTable>
                <p>
                  원천 합계 {allocation.result.total.amount} {allocation.result.total.currency} ·
                  미배분 {allocation.result.unallocated.amount}
                </p>
                {b.ledgerScenario && (
                  <ServerSharedResourceLedgerPanel
                    bootstrap={{ scenario: b.ledgerScenario }}
                    poolId={view.identity.id}
                    poolRevisionId={revision.id}
                    allocationRevisionId={allocation.revision.id}
                    parentBusy={blocked}
                  />
                )}
              </>
            )}
            {revision.costLines.map((line, index) => {
              const value = sourceChoices[line.id] ?? {
                kind: 'shared' as const,
                removed: false,
                removable: null,
              }
              return (
                <fieldset key={line.id}>
                  <legend>
                    조직 비용 비교 원천 {index + 1} · {line.sourceLineKey}
                  </legend>
                  <label className={styles.form}>
                    원천 범위 · {index + 1}
                    <select
                      value={value.kind}
                      onChange={(event) => {
                        setSourceChoices({
                          ...sourceChoices,
                          [line.id]: {
                            kind: event.target.value as 'direct' | 'shared',
                            removed: false,
                            removable: null,
                          },
                        })
                        setResourceResult(null)
                      }}
                    >
                      <option value="shared">공유 원천 유지</option>
                      <option value="direct">직접비</option>
                    </select>
                  </label>
                  {value.kind === 'direct' && (
                    <>
                      <label>
                        <input
                          type="checkbox"
                          checked={value.removed}
                          onChange={(event) => {
                            setSourceChoices({
                              ...sourceChoices,
                              [line.id]: { ...value, removed: event.target.checked },
                            })
                            setResourceResult(null)
                          }}
                        />{' '}
                        직접비 제거 가정 · {index + 1}
                      </label>
                      <label className={styles.form}>
                        제거 가능성 가정 · {index + 1}
                        <select
                          value={
                            value.removable === null ? 'unknown' : value.removable ? 'yes' : 'no'
                          }
                          onChange={(event) => {
                            setSourceChoices({
                              ...sourceChoices,
                              [line.id]: {
                                ...value,
                                removable:
                                  event.target.value === 'unknown'
                                    ? null
                                    : event.target.value === 'yes',
                              },
                            })
                            setResourceResult(null)
                          }}
                        >
                          <option value="unknown">미확인</option>
                          <option value="yes">
                            {presentation ? '제거 가능 가정' : '제거 가능 합성 가정'}
                          </option>
                          <option value="no">제거 불가</option>
                        </select>
                      </label>
                    </>
                  )}
                </fieldset>
              )
            })}
            <ScreenAction
              unavailable={blocked || !allocation}
              unavailableReason={
                blocked ? '요청을 처리하고 있습니다.' : '공유 배부 결과를 먼저 확인하세요.'
              }
              onClick={() =>
                void command.run(async (signal) => {
                  const p = await api.resourceChange(
                    scope,
                    {
                      currency: revision.currency,
                      period: revision.period,
                      basis: revision.costLines[0]!.recognitionBasis,
                      sources: revision.costLines
                        .filter((line) => line.inclusion === 'included')
                        .map((line) => ({
                          resourceId: view.identity.id,
                          resourceRevisionId: revision.id,
                          costLineId: line.id,
                          ...(sourceChoices[line.id] ?? {
                            kind: 'shared' as const,
                            removed: false,
                            removable: null,
                          }),
                        })),
                      ...(beforeAllocation && allocation
                        ? {
                            allocationChanges: [
                              {
                                beforeRevisionId: beforeAllocation,
                                afterRevisionId: allocation.revision.id,
                              },
                            ],
                          }
                        : {}),
                    },
                    signal,
                  )
                  signal.throwIfAborted()
                  setResourceResult(p)
                })
              }
            >
              공유 원천 유지·배부 변화 미리보기
            </ScreenAction>
            {resourceResult && <InvestmentComparisonResult document={resourceResult} />}
          </>
        </>
      )}
      {kind === 'contract' && 'paymentEvents' in revision && (
        <>
          <ServerContractPrepaymentPanel
            scope={scope}
            contract={revision}
            parentBusy={parentBusy || command.busy}
          />
          <ServerContractTransitionPanel
            key={`${scope.organizationId}:${scope.dataMode}:${revision.id}`}
            scope={scope}
            contract={revision}
            parentBusy={parentBusy || command.busy}
            options={b.contractChoices?.map((v) => v.revision).filter((v) => 'paymentEvents' in v)}
            initialAsOf={b.transitionAsOf}
          />
        </>
      )}
      {kind === 'portfolio' && 'choices' in revision && (
        <>
          <ScreenAction
            unavailable={blocked}
            unavailableReason={'요청을 처리하고 있습니다.'}
            onClick={() =>
              void command.run(async (signal) => {
                const p = await api.dependencies(
                  scope,
                  view.identity.id,
                  { revisionId: revision.id, selectedChoiceIds: revision.selectedChoiceIds },
                  signal,
                )
                signal.throwIfAborted()
                setDependency(p)
              })
            }
          >
            누락 선행 후보 포함 미리보기
          </ScreenAction>
          {dependency && (
            <>
              <p>
                추가될 선행 후보 {dependency.addedChoiceIds.join(', ') || '없음'} · 미리보기 지문{' '}
                {dependency.fingerprint} · 자원 예약·승인 없음
              </p>
              <ScreenAction
                unavailable={blocked || !dependency.addedChoiceIds.length}
                unavailableReason={
                  blocked ? '요청을 처리하고 있습니다.' : '추가할 후보를 먼저 선택하세요.'
                }
                onClick={() =>
                  void command.run(async (signal) => {
                    const v = await api.includeDependencies(
                      scope,
                      view.identity.id,
                      {
                        revisionId: revision.id,
                        selectedChoiceIds: revision.selectedChoiceIds,
                        previewFingerprint: dependency.fingerprint,
                        expectedGeneration: view.identity.generation,
                      },
                      command.key('include-dependencies', {
                        revision: revision.id,
                        preview: dependency.fingerprint,
                      }),
                      signal,
                    )
                    signal.throwIfAborted()
                    onRevision(v)
                    setDependency(null)
                  })
                }
              >
                선행 후보 명시적 포함 저장
              </ScreenAction>
            </>
          )}
          <ScreenNotice title="선택과 승인·예산은 별도입니다">
            미확인·직접비만 확인한 고정 평가를 승인하지 않습니다.{' '}
            {presentation ? '승인·예산 기록은 실제' : '합성 승인·예산 기록은 실제'}
            집행·지급·고객 효과가 아닙니다.
          </ScreenNotice>
          <label className={styles.form}>
            투자 승인 비용 기준
            <select
              value={approvalBasis}
              onChange={(event) => setApprovalBasis(event.target.value as typeof approvalBasis)}
            >
              <option value="cash">{approvalBasisLabels.cash}</option>
              <option value="period_cost">{approvalBasisLabels.period_cost}</option>
              <option value="commitment">{approvalBasisLabels.commitment}</option>
            </select>
          </label>
          <label className={styles.form}>
            투자 승인 한도 가정
            <input
              value={approvalLimit}
              onChange={(event) => setApprovalLimit(event.target.value)}
            />
          </label>
          <p data-testid="investment-approval-amount-preview">
            승인 한도 입력 {editorNonNegative(approvalLimit) ? approvalLimit : '미확인'}{' '}
            {revision.currency} · 기준 {approvalBasisLabels[approvalBasis]} · 평가 비용{' '}
            {approvalCost?.status === 'calculated'
              ? `${approvalCost.value.amount} ${approvalCost.value.currency}`
              : '미산정'}{' '}
            · 평가 범위{' '}
            {evaluation ? approvalScopeLabels[evaluation.document.result.costScope] : '미확인'}
          </p>
          <details>
            <summary>승인 조건 원문</summary>
            <p>
              기준 <code>{approvalBasis}</code> · 평가 상태{' '}
              <code>{evaluation?.document.result.status ?? 'null'}</code>
            </p>
            <p>
              평가 범위 <code>{evaluation?.document.result.costScope ?? 'null'}</code>
            </p>
            <p>
              필요한 판정 <code>feasible</code> · 필요한 범위 <code>full_tca</code>
            </p>
            <p>
              현재 승인 참조 <code>head</code> · <code>{authorization?.id ?? 'null'}</code>
            </p>
          </details>
          <label className={styles.form}>
            투자 승인 이유
            <textarea
              value={approvalReason}
              onChange={(event) => setApprovalReason(event.target.value)}
            />
          </label>
          <label className={styles.form}>
            투자 승인 후속 조건
            <textarea
              value={approvalConditions}
              onChange={(event) => setApprovalConditions(event.target.value)}
            />
          </label>
          <ScreenAction
            unavailable={
              blocked ||
              !eligible ||
              !budgetState ||
              !approvalAmountReady ||
              !approvalReason.trim() ||
              (!!previousAuthorization && !authorization)
            }
            unavailableReason="조건이 충족된 고정 평가를 선택하고, 전체원가(TCA) 범위와 현재 승인·예산 상태를 확인하세요. 미확인 상태이거나 직접비만 확인한 평가는 승인할 수 없습니다."
            onClick={() => setApprovalDialog(true)}
          >
            독립 투자 승인 확인
          </ScreenAction>
          {!eligible && (
            <p>
              승인 보류 · 선택한 고정 평가의 필수 조건과 전체 비용 범위를 확인해야 합니다. 미확인
              상태와 직접비 범위는 전체원가(TCA)로 간주하지 않습니다.
            </p>
          )}
          {previousAuthorization && !authorization && (
            <p>
              기존 승인 참조 {previousAuthorization} · 현재 권한으로 승인·예산 조회가 필요합니다.
              확인 전에는 금액 표시·재승인을 보류합니다.
            </p>
          )}
          <ScreenDialog
            open={approvalDialog}
            title={presentation ? '투자 승인 저장 확인' : '합성 투자 승인 저장 확인'}
            onCancel={() => setApprovalDialog(false)}
          >
            <p>
              같은 고정 평가·선택·현재 승인 참조를 서버에서 다시 확인합니다. 실제 지급 승인이
              아닙니다.
            </p>
            <p data-testid="investment-approval-confirm-amount">
              저장할 승인 한도 {approvalLimit} {revision.currency} ·{' '}
              {approvalBasisLabels[approvalBasis]} · 평가 {evaluation?.id ?? '없음'} · 지문{' '}
              {evaluation?.document.fingerprint ?? '없음'}
            </p>
            <ScreenAction onClick={() => setApprovalDialog(false)}>투자 승인 취소</ScreenAction>
            <ScreenAction
              unavailable={blocked || !eligible || !approvalAmountReady}
              unavailableReason={
                blocked
                  ? '요청을 처리하고 있습니다.'
                  : !eligible
                    ? '현재 승인에 필요한 조건을 먼저 확인하세요.'
                    : '승인 금액과 통화를 먼저 확인하세요.'
              }
              onClick={() => {
                setApprovalDialog(false)
                void command.run(async (signal) => {
                  if (!evaluation || !selection) return
                  const input = {
                    evaluationRunId: evaluation.id,
                    fingerprint: evaluation.document.fingerprint,
                    decisionRecordId: selection.id,
                    expectedCurrentAuthorizationId: authorization?.id ?? null,
                    limit: { amount: approvalLimit, currency: revision.currency },
                    reason: approvalReason,
                    conditions: approvalConditions.split('\n').filter((text) => text.trim()),
                    budgetBasis: approvalBasis,
                  }
                  await api.authorize(
                    scope,
                    view.identity.id,
                    input,
                    command.key('authorize', {
                      input,
                      currentBudgetLinks: budgetState?.links.map(({ id, status }) => ({
                        id,
                        status,
                      })),
                    }),
                    signal,
                  )
                  signal.throwIfAborted()
                  await readPortfolioState(signal)
                  setApprovalLimit('')
                  setApprovalReason('')
                  setApprovalConditions('')
                })
              }}
            >
              {presentation ? '투자 승인 저장' : '합성 투자 승인 저장'}
            </ScreenAction>
          </ScreenDialog>
          {authorization && (
            <section aria-label="현재 고정 투자 승인">
              <p data-testid="investment-authorization">
                {presentation ? '투자 승인' : '합성 투자 승인'} {authorization.id} ·{' '}
                {authorization.budgetBasis} · {authorization.limit.amount}{' '}
                {authorization.limit.currency} · {authorization.reason}
              </p>
              <p data-testid="investment-authorization-target">
                승인 대상 조합 개정 {authorization.portfolioRevisionId} · 평가{' '}
                {authorization.evaluationRunId} · 지문 {authorization.fingerprint}
              </p>
              <p>
                승인 기간 {authorization.period.start} ~ {authorization.period.end} ·{' '}
                {authorization.period.timeZone} · 후속 조건{' '}
                {authorization.conditions.join(' · ') || '없음'}
              </p>
            </section>
          )}
          <ScreenAction
            unavailable={blocked}
            unavailableReason={'요청을 처리하고 있습니다.'}
            onClick={() => void command.run((signal) => readPortfolioState(signal))}
          >
            현재 권한으로 승인·예산 다시 조회
          </ScreenAction>
          {budgetState && (
            <section aria-label="현재 투자 승인·예산 상태">
              <p>현재 서버 조회 · 조직/모드와 고정 평가·근거의 현재 읽기 권리를 확인했습니다.</p>
              {!authorization && (
                <p>현재 투자 승인 없음 · 예산 배정과 한도 합계를 생성하지 않습니다.</p>
              )}
              {budgetSummary && (
                <p data-testid="investment-budget-summary">
                  승인 한도 {budgetSummary.limit.amount} {budgetSummary.limit.currency} · 한도 사용{' '}
                  {budgetSummary.limitUsed.amount} {budgetSummary.limitUsed.currency} · 실제 지급
                  기록 {budgetSummary.cashPaid.amount} {budgetSummary.cashPaid.currency} · 남은 한도{' '}
                  {budgetSummary.remaining.amount} {budgetSummary.remaining.currency}
                </p>
              )}
              <ScreenTable
                label="고정 예산 사건과 현재 배정"
                headings={['고정 사건', '배정', '상태', '금액', '원래 기준선', '고정 기간 매핑']}
              >
                {budgetState.links.map((link) => (
                  <tr key={link.id}>
                    {[
                      link.id,
                      link.allocationId,
                      link.status,
                      `${link.amount.amount} ${link.amount.currency}`,
                      link.baseline?.id ?? '연결 없음',
                      link.baselineMappingRevisionId ?? '매핑 없음',
                    ].map((cell, index) => (
                      <td key={index}>{cell}</td>
                    ))}
                  </tr>
                ))}
                {budgetState.links.length === 0 && (
                  <tr>
                    <td colSpan={6}>현재 투자 승인에 저장된 예산 사건이 없습니다.</td>
                  </tr>
                )}
              </ScreenTable>
              <label className={styles.form}>
                현재 예산 배정 선택
                <select
                  disabled={blocked}
                  value={allocationId}
                  onChange={(event) => {
                    const id = event.target.value
                    setAllocationId(id)
                    setBudget(null)
                    rememberServerRef(`budgetAllocation-${view.identity.id}`, id || 'new')
                    intendedAllocation.current = null
                  }}
                >
                  <option value="">새 배정 준비 · 기존 사건 변경 없음</option>
                  {budgetState.links
                    .filter((link) => link.status !== 'superseded')
                    .map((link) => (
                      <option key={link.id} value={link.allocationId}>
                        {link.allocationId} · {link.status} · {link.amount.amount}{' '}
                        {link.amount.currency}
                      </option>
                    ))}
                </select>
              </label>
              <p>
                superseded 사건은 이력으로 남습니다. 현재 reserved·linked만 한도 사용에 반영하며
                지급은 별도로 표시합니다.
              </p>
            </section>
          )}
          <label className={styles.form}>
            예산 예약 가정 금액
            <input
              value={reserveAmount}
              onChange={(event) => setReserveAmount(event.target.value)}
            />
          </label>
          <ScreenAction
            unavailable={
              blocked ||
              !budgetState ||
              !authorization ||
              !!selectedBudgetLink ||
              !reserveAmount.trim()
            }
            unavailableReason={
              blocked
                ? '요청을 처리하고 있습니다.'
                : !budgetState
                  ? '현재 예산를 먼저 확인하세요.'
                  : !authorization
                    ? '투자 한도 승인를 먼저 확인하세요.'
                    : !!selectedBudgetLink
                      ? '이미 연결한 예산 예약이 있습니다. 현재 연결을 확인하세요.'
                      : '예산 예약 금액를 먼저 확인하세요.'
            }
            onClick={() =>
              void command.run(async (signal) => {
                if (!authorization) return
                const input = {
                  expectedAuthorizationId: authorization.id,
                  allocationId:
                    allocationId || (intendedAllocation.current ??= crypto.randomUUID()),
                  expectedCurrentLinkId: null,
                  command: 'reserve' as const,
                  amount: { amount: reserveAmount, currency: revision.currency },
                }
                const v = await api.budget(
                  scope,
                  view.identity.id,
                  input,
                  command.key('reserve', input),
                  signal,
                )
                signal.throwIfAborted()
                await readPortfolioState(signal, v.link.allocationId)
                signal.throwIfAborted()
                setBudget(v)
                setReserveAmount('')
              })
            }
          >
            승인 한도에서 예산 가정 예약
          </ScreenAction>
          {presentation && budgetTargets && (
            <label className={styles.form}>
              예산 연결 대상
              <select
                disabled={blocked}
                value={String(
                  budgetTargets.findIndex(
                    (target) => target.baselineId === baselineId && target.projectId === projectId,
                  ),
                )}
                onChange={(e) => {
                  const target = budgetTargets[Number(e.target.value)]
                  if (!target) return
                  setBaselineId(target.baselineId)
                  setProjectId(target.projectId)
                  setMappingId(target.periodMappingRevisionId ?? '')
                  setMapping(null)
                }}
              >
                <option value="-1">예산 원본을 선택하세요</option>
                {budgetTargets.map((target, index) => (
                  <option
                    key={target.baselineId + ':' + target.periodMappingRevisionId}
                    value={index}
                  >
                    {target.projectName} · {target.amount?.amount ?? '금액 미확인'}{' '}
                    {target.amount?.currency ?? ''}
                  </option>
                ))}
              </select>
            </label>
          )}
          <details open={!presentation}>
            <summary>예산 원본·기간 매핑·고정 참조</summary>
            <label className={styles.form}>
              예산 기준선 ID
              <input value={baselineId} onChange={(event) => setBaselineId(event.target.value)} />
            </label>
            <label className={styles.form}>
              예산 프로젝트 ID
              <input value={projectId} onChange={(event) => setProjectId(event.target.value)} />
            </label>
            {(!presentation || !!projectId) && (
              <ServerBaselineMappingEditor
                scope={scope}
                projectId={projectId}
                period={authorization?.period ?? revision.period}
                currency={revision.currency}
                budgetBasis={authorization?.budgetBasis ?? 'period_cost'}
                parentBusy={blocked}
                onSaved={(fixed) => {
                  setMapping(fixed)
                  setMappingId(fixed.id)
                  setBaselineId(fixed.baselineId)
                  setProjectId(fixed.projectId)
                  rememberServerRef(`baselineMapping-${view.identity.id}`, fixed.id)
                }}
              />
            )}
            <label className={styles.form}>
              기간·비용 기준 매핑 고정 개정
              <input
                disabled={blocked}
                value={mappingId}
                onChange={(event) => {
                  setMappingId(event.target.value)
                  setMapping(null)
                }}
              />
            </label>
          </details>
          <ScreenAction
            unavailable={blocked || !mappingId.trim()}
            unavailableReason={
              blocked ? '요청을 처리하고 있습니다.' : '경제성 연결 ID를 먼저 확인하세요.'
            }
            onClick={() =>
              void command.run(async (signal) => {
                setMapping(null)
                const fixed = await api.readBaselineMapping(scope, mappingId, signal)
                signal.throwIfAborted()
                setMapping(fixed)
              })
            }
          >
            {presentation ? '선택한 예산 근거 확인' : '현재 권한으로 기간·비용 매핑 조회'}
          </ScreenAction>
          {mapping && (
            <section aria-label="고정 예산 기간·비용 매핑">
              <p data-testid="investment-baseline-mapping">
                고정 매핑 {mapping.id} · hash {mapping.payloadHash} · 개정 {mapping.revisionNo}
              </p>
              <p>
                기준선 {mapping.baselineId} · 프로젝트 {mapping.projectId} · 원래 snapshot hash{' '}
                {mapping.sourceSnapshotHash}
              </p>
              <p>
                선택 기간 {mapping.selectedPeriodIds.join(', ')} · {mapping.period.start} ~{' '}
                {mapping.period.end} · {mapping.period.timeZone} · {mapping.budgetBasis}
              </p>
              <p>
                {mapping.interpretation} · 고정 근거{' '}
                {mapping.evidence.map((item) => item.revisionId).join(', ')}
              </p>
              <ScreenAction
                unavailable={blocked}
                unavailableReason={'요청을 처리하고 있습니다.'}
                onClick={() => {
                  setBaselineId(mapping.baselineId)
                  setProjectId(mapping.projectId)
                  rememberServerRef(`baselineMapping-${view.identity.id}`, mapping.id)
                }}
              >
                조회한 매핑의 고정 기준선 참조 사용
              </ScreenAction>
              <p>
                참조 적용은 승인·예약·예산 연결을 저장하지 않습니다. 같은 금액·기간·기준 및 현재
                권리는 연결 시 서버가 다시 확인합니다.
              </p>
            </section>
          )}
          <ScreenAction
            unavailable={
              blocked ||
              !authorization ||
              !selectedBudgetLink ||
              selectedBudgetLink.status !== 'reserved' ||
              !baselineId ||
              !mapping ||
              mapping.id !== mappingId ||
              mapping.baselineId !== baselineId ||
              mapping.projectId !== projectId
            }
            unavailableReason={
              blocked
                ? '요청을 처리하고 있습니다.'
                : !authorization
                  ? '투자 한도 승인를 먼저 확인하세요.'
                  : !selectedBudgetLink
                    ? '예산 예약을 먼저 선택하세요.'
                    : selectedBudgetLink.status !== 'reserved'
                      ? '예약 상태의 예산 연결이 필요합니다.'
                      : !baselineId
                        ? '고정 예산 기준안를 먼저 확인하세요.'
                        : !mapping
                          ? '경제성 연결 자료를 먼저 확인하세요.'
                          : mapping.id !== mappingId
                            ? '경제성 연결의 ID·기준안·프로젝트가 현재 선택과 일치해야 합니다.'
                            : mapping.baselineId !== baselineId
                              ? '경제성 연결의 ID·기준안·프로젝트가 현재 선택과 일치해야 합니다.'
                              : '경제성 연결의 ID·기준안·프로젝트가 현재 선택과 일치해야 합니다.'
            }
            onClick={() =>
              void command.run(async (signal) => {
                if (!authorization || !selectedBudgetLink) return
                const input = {
                  expectedAuthorizationId: authorization.id,
                  allocationId: selectedBudgetLink.allocationId,
                  expectedCurrentLinkId: selectedBudgetLink.id,
                  command: 'link' as const,
                  baselineId,
                  projectId,
                  periodMappingRevisionId: mappingId,
                }
                const v = await api.budget(
                  scope,
                  view.identity.id,
                  input,
                  command.key('budget-link', input),
                  signal,
                )
                signal.throwIfAborted()
                await readPortfolioState(signal, v.link.allocationId)
                signal.throwIfAborted()
                setBudget(v)
              })
            }
          >
            예산 기준선 독립 연결
          </ScreenAction>
          <ScreenAction
            unavailable={
              blocked ||
              !authorization ||
              !selectedBudgetLink ||
              !['reserved', 'linked'].includes(selectedBudgetLink.status)
            }
            unavailableReason={
              blocked
                ? '요청을 처리하고 있습니다.'
                : !authorization
                  ? '투자 한도 승인를 먼저 확인하세요.'
                  : !selectedBudgetLink
                    ? '예산 예약을 먼저 선택하세요.'
                    : '예약 또는 연결 상태의 예산을 선택하세요.'
            }
            onClick={() =>
              void command.run(async (signal) => {
                if (!authorization || !selectedBudgetLink) return
                const input = {
                  expectedAuthorizationId: authorization.id,
                  allocationId: selectedBudgetLink.allocationId,
                  expectedCurrentLinkId: selectedBudgetLink.id,
                  command: 'release' as const,
                }
                const v = await api.budget(
                  scope,
                  view.identity.id,
                  input,
                  command.key('budget-release', input),
                  signal,
                )
                signal.throwIfAborted()
                await readPortfolioState(signal, v.link.allocationId)
                signal.throwIfAborted()
                setBudget(v)
              })
            }
          >
            예산 예약 해제
          </ScreenAction>
          {selectedBudgetLink && (
            <p data-testid="investment-budget-link">
              예산 기록 {selectedBudgetLink.id} · {selectedBudgetLink.status} · baseline 재승인{' '}
              {budget ? String(budget.baselineReapproved) : '현재 조회는 승인하지 않음'} · 실제 지급
              기록 별도
            </p>
          )}
        </>
      )}
    </ScreenPanel>
  )
}
