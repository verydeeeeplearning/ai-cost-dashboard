'use client'
import { ServerBaselineMappingEditor } from './server-baseline-mapping-editor'
import { ServerSharedResourceLedgerPanel } from './server-shared-resource-ledger-panel'
import { useState, useRef } from 'react'
import {
  EnterpriseInvestmentWorkflowsApiClient,
  type InvestmentAllocation,
  type InvestmentComparison,
  type InvestmentContractTransition,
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
import type { ServerWorkspaceBootstrap } from './server-workspace-types'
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
const api = new EnterpriseInvestmentWorkflowsApiClient(serverWorkspaceApi)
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
}: {
  readonly parentBusy: boolean
  readonly bootstrap: ServerWorkspaceBootstrap
  readonly view: InvestmentServerView
  readonly kind: 'resource' | 'contract' | 'portfolio'
  readonly evaluation: PortfolioServerEvaluation | null
  readonly selection: Selection
  readonly onRevision: (view: InvestmentServerView) => void
}) {
  const scope = b.scenario.tca,
    revision = view.revision
  const [allocation, setAllocation] = useState<InvestmentAllocation | null>(null),
    [beforeAllocation, setBeforeAllocation] = useState(''),
    [resourceResult, setResourceResult] = useState<InvestmentComparison | null>(null),
    [contractResult, setContractResult] = useState<InvestmentContractTransition | null>(null),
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
  const [keepId, setKeepId] = useState(view.identity.id),
    [keepRevision, setKeepRevision] = useState(revision.id),
    [changeId, setChangeId] = useState(view.identity.id),
    [changeRevision, setChangeRevision] = useState(revision.id),
    [retainKeep, setRetainKeep] = useState(false),
    [switchDate, setSwitchDate] = useState(
      'effectivePeriod' in revision ? revision.effectivePeriod.start : '',
    )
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
    [projectId, setProjectId] = useState(b.projectId),
    [mappingId, setMappingId] = useState(''),
    [mapping, setMapping] = useState<BaselineMapping | null>(null)
  const command = useServerCommand(() => {
    setAllocation(null)
    setServices([])
    setResourceResult(null)
    setContractResult(null)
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
      throw new Error('승인 head가 조회 중 바뀌었습니다. 현재 승인·예산 상태를 다시 읽어 주세요.')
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
    const id = serverRef(`allocationRevision-${view.identity.id}`)
    if (kind === 'resource' && id) {
      const v = await api.readAllocation(scope, id, signal)
      signal.throwIfAborted()
      setAllocation(v)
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
    (selection.disposition === undefined || selection.disposition === 'selected')
  return (
    <ScreenPanel
      title={
        kind === 'resource'
          ? '공유 배부·한 업무 중단 검토'
          : kind === 'contract'
            ? '유지·전환 시점 비교'
            : '선행 검토·독립 투자 승인·예산 연결'
      }
    >
      {command.error && <p role="alert">{command.error}</p>}
      <ServerCommandRecovery
        error={command.error}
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
              배부 업무 A 고정 개정
              <select value={recipientA} onChange={(event) => setRecipientA(event.target.value)}>
                <option value="">같은 기간 업무 선택</option>
                {services.map((item) => (
                  <option key={item.revision.id} value={item.revision.id}>
                    {item.revision.name} · {item.revision.id}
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
                      {item.revision.name} · {item.revision.id}
                    </option>
                  ))}
              </select>
            </label>
            <label className={styles.form}>
              배부 비율 · 업무 B
              <input value={weightB} onChange={(event) => setWeightB(event.target.value)} />
            </label>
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
                    policy: { kind: 'fixed_ratio' as const, minorUnit: '1' },
                    recipients: [
                      { serviceRevisionId: recipientA, weight: weightA },
                      { serviceRevisionId: recipientB, weight: weightB },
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
                      <th scope="row">{row.id}</th>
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
                <ServerSharedResourceLedgerPanel
                  bootstrap={b}
                  poolId={view.identity.id}
                  poolRevisionId={revision.id}
                  allocationRevisionId={allocation.revision.id}
                  parentBusy={blocked}
                />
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
                          <option value="yes">제거 가능 합성 가정</option>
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
      {kind === 'contract' && 'effectivePeriod' in revision && (
        <>
          <label className={styles.form}>
            전환 시점 (ISO)
            <input
              value={switchDate}
              onChange={(event) => {
                setSwitchDate(event.target.value)
                setContractResult(null)
              }}
            />
          </label>
          <label className={styles.form}>
            유지 계약 ID
            <input value={keepId} onChange={(event) => setKeepId(event.target.value)} />
          </label>
          <label className={styles.form}>
            유지 계약 고정 개정
            <input value={keepRevision} onChange={(event) => setKeepRevision(event.target.value)} />
          </label>
          <label className={styles.form}>
            전환 계약 ID
            <input value={changeId} onChange={(event) => setChangeId(event.target.value)} />
          </label>
          <label className={styles.form}>
            전환 계약 고정 개정
            <input
              value={changeRevision}
              onChange={(event) => setChangeRevision(event.target.value)}
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={retainKeep}
              onChange={(event) => {
                setRetainKeep(event.target.checked)
                setContractResult(null)
              }}
            />
            해지불가 기존 잔여 계약을 전환 조건에도 유지
          </label>
          <ScreenAction
            onClick={() => {
              setChangeId(view.identity.id)
              setChangeRevision(revision.id)
              setContractResult(null)
            }}
          >
            현재 고정 개정을 전환 조건으로 사용
          </ScreenAction>
          <ScreenAction
            unavailable={blocked || !switchDate || (retainKeep && keepId === changeId)}
            onClick={() =>
              void command.run(async (signal) => {
                const p = await api.contractTransition(
                  scope,
                  {
                    currency: revision.currency,
                    period: revision.effectivePeriod,
                    asOf: switchDate,
                    keep: [{ entityId: keepId, revisionId: keepRevision }],
                    change: [
                      ...(retainKeep ? [{ entityId: keepId, revisionId: keepRevision }] : []),
                      { entityId: changeId, revisionId: changeRevision },
                    ],
                  },
                  signal,
                )
                signal.throwIfAborted()
                setContractResult(p)
              })
            }
          >
            계약 유지·전환 잔여 의무 미리보기
          </ScreenAction>
          <p>
            전환 시점 뒤 잔여 지급·누락 의무·중복 지급을 고정 계약에서 계산합니다. 기간 비용 인식
            정책 미확인은 그대로 남깁니다.
          </p>
          {contractResult && <InvestmentComparisonResult document={contractResult} />}
        </>
      )}
      {kind === 'portfolio' && 'choices' in revision && (
        <>
          <ScreenAction
            unavailable={blocked}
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
            미확인·직접비만 확인한 고정 평가를 승인하지 않습니다. 합성 승인·예산 기록은 실제
            집행·지급·고객 효과가 아닙니다.
          </ScreenNotice>
          <label className={styles.form}>
            투자 승인 비용 기준
            <select
              value={approvalBasis}
              onChange={(event) => setApprovalBasis(event.target.value as typeof approvalBasis)}
            >
              <option value="cash">현금</option>
              <option value="period_cost">기간 비용</option>
              <option value="commitment">확정 지급 가정</option>
            </select>
          </label>
          <label className={styles.form}>
            투자 승인 한도 가정
            <input
              value={approvalLimit}
              onChange={(event) => setApprovalLimit(event.target.value)}
            />
          </label>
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
              !approvalLimit.trim() ||
              !approvalReason.trim() ||
              (!!previousAuthorization && !authorization)
            }
            unavailableReason="선택된 feasible/full_tca 고정 평가와 현재 승인 head 조회가 필요합니다. unknown/direct_only는 승인할 수 없습니다."
            onClick={() => setApprovalDialog(true)}
          >
            독립 투자 승인 확인
          </ScreenAction>
          {!eligible && (
            <p>
              승인 보류 · 선택된 완전 비용·필수 조건 확인 전입니다. unknown/direct_only를 full_tca로
              바꾸지 않습니다.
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
            title="합성 투자 승인 저장 확인"
            onCancel={() => setApprovalDialog(false)}
          >
            <p>
              같은 고정 평가·선택·현재 승인 head를 서버에서 다시 확인합니다. 실제 지급 승인이
              아닙니다.
            </p>
            <ScreenAction onClick={() => setApprovalDialog(false)}>투자 승인 취소</ScreenAction>
            <ScreenAction
              unavailable={blocked || !eligible}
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
                    command.key('authorize', input),
                    signal,
                  )
                  signal.throwIfAborted()
                  await readPortfolioState(signal)
                })
              }}
            >
              합성 투자 승인 저장
            </ScreenAction>
          </ScreenDialog>
          {authorization && (
            <section aria-label="현재 고정 투자 승인">
              <p data-testid="investment-authorization">
                합성 투자 승인 {authorization.id} · {authorization.budgetBasis} ·{' '}
                {authorization.limit.amount} {authorization.limit.currency} · {authorization.reason}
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
              })
            }
          >
            승인 한도에서 예산 가정 예약
          </ScreenAction>
          <label className={styles.form}>
            예산 기준선 ID
            <input value={baselineId} onChange={(event) => setBaselineId(event.target.value)} />
          </label>
          <label className={styles.form}>
            예산 프로젝트 ID
            <input value={projectId} onChange={(event) => setProjectId(event.target.value)} />
          </label>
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
          <ScreenAction
            unavailable={blocked || !mappingId.trim()}
            onClick={() =>
              void command.run(async (signal) => {
                setMapping(null)
                const fixed = await api.readBaselineMapping(scope, mappingId, signal)
                signal.throwIfAborted()
                setMapping(fixed)
              })
            }
          >
            현재 권한으로 기간·비용 매핑 조회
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
