'use client'

import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type { InvestmentCommandOptions } from '@/application/enterprise/dtos/investment-command-options'
import type { PortfolioEvaluationSelection } from '@/infrastructure/api-client/decision-portfolio-api-client'
import { InvestmentCommandOptionsApiClient } from '@/infrastructure/api-client/investment-command-options-api-client'
import { EnterpriseInvestmentApiClient } from '@/infrastructure/api-client/enterprise-investment-api-client'
import { EnterpriseInvestmentWorkflowsApiClient } from '@/infrastructure/api-client/enterprise-investment-workflows-api-client'
import {
  PlatformApiClient,
  PlatformApiError,
} from '@/infrastructure/api-client/platform-api-client'
import { ConfirmDialog } from '@/presentation/components/platform/confirm-dialog'
import {
  ScreenAction,
  ScreenNotice,
  ScreenPanel,
  formatScreenAmount,
} from '@/presentation/enterprise/screen-primitives'
import editor from '@/presentation/enterprise/enterprise-editor.module.css'
import shared from '@/presentation/enterprise/screens.module.css'

export interface DecisionInvestmentCommandsProps {
  readonly api: PlatformApiClient
  readonly scope: EnterpriseScopeDto
  readonly identityKey: string
  readonly portfolioId: string
  readonly evaluation: PortfolioEvaluationSelection
  readonly onDenied: (error: unknown) => void
  readonly onSaved?: () => void
}
type Pending = { readonly key: string } & (
  | {
      readonly kind: 'select'
      readonly body: Parameters<EnterpriseInvestmentApiClient['select']>[2]
    }
  | {
      readonly kind: 'approve'
      readonly body: Parameters<EnterpriseInvestmentWorkflowsApiClient['authorize']>[2]
    }
  | {
      readonly kind: 'reserve' | 'link' | 'release'
      readonly body: Parameters<EnterpriseInvestmentWorkflowsApiClient['budget']>[2]
    }
)
const labels = {
  select: '선택',
  approve: '한도 승인',
  reserve: '예약',
  link: '연결',
  release: '해제',
}
const basisLabels = { cash: '현금 지출', period_cost: '기간 비용', commitment: '계약 약정' }
const money = (value: { amount: string; currency: string }) =>
  `${formatScreenAmount(value.amount)} ${value.currency}`
const amountPattern = /^[0-9]{1,200}(?:\.[0-9]{1,12})?$/
const canonicalAmount = (value: string) => {
  const [integer, fraction] = value.split('.')
  const decimal = fraction?.replace(/0+$/, '')
  return `${integer!.replace(/^0+(?=[0-9])/, '')}${decimal ? `.${decimal}` : ''}`
}
const actionReasons: Readonly<Record<string, string>> = {
  CURRENT_INVESTMENT_SELECTION_REQUIRED: '이 고정 투자 평가를 먼저 선택하세요.',
  CURRENT_INVESTMENT_AUTHORIZATION_REQUIRED: '이 고정 평가의 현재 한도 승인이 필요합니다.',
  FULL_FEASIBLE_TCA_REQUIRED: '전체 TCA와 필수 제약을 확인한 평가가 필요합니다.',
  CALCULATED_COST_REQUIRED: '선택한 기준의 비용을 확인해야 합니다.',
  ACTIVE_BUDGET_LINKS: '현재 배정을 해제한 뒤 한도를 다시 승인하세요.',
  BASELINE_MAPPING_REQUIRED: '프로젝트 승인 예산의 기간 매핑이 필요합니다.',
  BASELINE_ALREADY_LINKED: '이미 연결된 예산입니다. 저장된 배정에서 연결 상태를 확인하세요.',
  AUTHORIZATION_REMAINING_INSUFFICIENT: '남은 승인 한도보다 프로젝트 예산이 큽니다.',
  COMPARISON_SCOPE_MISMATCH: '프로젝트 예산과 승인 한도의 기간·통화·원가 기준을 확인하세요.',
  FORBIDDEN: '현재 권한으로 이 명령을 저장할 수 없습니다.',
}
const actionReason = (code: string | null, fallback: string) =>
  actionReasons[code ?? ''] ?? fallback
export function DecisionInvestmentCommands(props: DecisionInvestmentCommandsProps) {
  return (
    <CommandsTarget
      key={`${props.identityKey}:${props.scope.organizationId}:${props.scope.dataMode}:${props.portfolioId}:${props.evaluation.id}:${props.evaluation.fingerprint}`}
      {...props}
    />
  )
}
function CommandsTarget({
  api,
  scope,
  portfolioId,
  evaluation,
  onDenied,
  onSaved,
}: DecisionInvestmentCommandsProps) {
  const optionsClient = useMemo(() => new InvestmentCommandOptionsApiClient(api), [api]),
    investment = useMemo(() => new EnterpriseInvestmentApiClient(api), [api]),
    workflow = useMemo(() => new EnterpriseInvestmentWorkflowsApiClient(api), [api])
  const [options, setOptions] = useState<InvestmentCommandOptions | null>(null),
    [busy, setBusy] = useState(true),
    [blocked, setBlocked] = useState(false),
    [uncertain, setUncertain] = useState(false),
    [message, setMessage] = useState(''),
    [dialog, setDialog] = useState<Pending | null>(null)
  const [selectionReason, setSelectionReason] = useState(''),
    [approvalReason, setApprovalReason] = useState(''),
    [conditions, setConditions] = useState(''),
    [limit, setLimit] = useState(''),
    [basis, setBasis] = useState<'cash' | 'period_cost' | 'commitment'>('cash'),
    [targetId, setTargetId] = useState(''),
    [allocationId, setAllocationId] = useState('')
  const pending = useRef<Pending | null>(null),
    request = useRef<AbortController | null>(null),
    active = useRef(true)
  const clear = (error: unknown) => {
    setOptions(null)
    setDialog(null)
    setSelectionReason('')
    setApprovalReason('')
    setConditions('')
    setLimit('')
    setTargetId('')
    setAllocationId('')
    setUncertain(false)
    setBlocked(true)
    pending.current = null
    onDenied(error)
  }
  const fail = (error: unknown, writing: boolean) => {
    if (
      !writing ||
      (error instanceof PlatformApiError && [401, 403, 404].includes(error.status)) ||
      (error instanceof Error && error.message === 'INVESTMENT_COMMAND_CONTEXT')
    ) {
      clear(error)
      setMessage('현재 권한과 고정 평가를 확인하지 못해 승인·배정 자료와 초안을 지웠습니다.')
      return
    }
    if (!(error instanceof PlatformApiError) || error.status >= 500) {
      setUncertain(true)
      setMessage('저장 결과를 확인하지 못했습니다. 같은 요청으로 결과를 확인하세요.')
      return
    }
    pending.current = null
    setUncertain(false)
    setBlocked(true)
    setMessage(
      error.status === 409
        ? '선택·승인·배정 기록이 변경되었습니다. 초안을 보존했습니다. 현재 기록을 다시 조회한 뒤 확인하세요.'
        : error.message,
    )
  }
  const read = async () => {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    try {
      const value = await optionsClient.read(scope, portfolioId, evaluation, controller.signal)
      controller.signal.throwIfAborted()
      if (!active.current || request.current !== controller) return
      setOptions(value)
      setBlocked(false)
      setMessage('')
      setDialog(null)
      if (!value.approvalBases.some((row) => row.basis === basis && row.allowed))
        setBasis(
          value.approvalBases.find((row) => row.allowed)?.basis ??
            value.portfolio.current.authorization?.budgetBasis ??
            'cash',
        )
    } catch (error) {
      if (!controller.signal.aborted && active.current) fail(error, false)
    } finally {
      if (active.current && request.current === controller) {
        setBusy(false)
        request.current = null
      }
    }
  }
  const initialRead = useEffectEvent(() => void read())
  useEffect(() => {
    active.current = true
    let mounted = true
    queueMicrotask(() => {
      if (mounted) initialRead()
    })
    return () => {
      mounted = false
      active.current = false
      request.current?.abort()
      request.current = null
    }
  }, [])
  const current = options?.portfolio.current,
    authorization = current?.authorization
  const target = options?.budgetTargets.find((row) => row.baselineId === targetId)
  const links =
    current?.budget?.links.filter((row) => row.status === 'reserved' || row.status === 'linked') ??
    []
  const allocation = links.find((row) => row.allocationId === allocationId)
  const chosenBasis = options?.approvalBases.find((row) => row.basis === basis)
  const conditionLines = conditions
    .split('\n')
    .map((row) => row.trim())
    .filter(Boolean)
  const validConditions =
    conditionLines.length <= 32 && conditionLines.every((row) => row.length <= 2000)
  const allowed = (kind: keyof InvestmentCommandOptions['actions']) =>
    !busy && !blocked && !uncertain && Boolean(options?.actions[kind].allowed)
  const targetMatches = Boolean(
    target?.allowed &&
    target.amount &&
    target.periodMappingRevisionId &&
    authorization &&
    target.budgetBasis === authorization.budgetBasis &&
    target.amount.currency === authorization.limit.currency &&
    target.period?.start === authorization.period.start &&
    target.period?.end === authorization.period.end &&
    target.period?.timeZone === authorization.period.timeZone,
  )
  const canLink = Boolean(
    targetMatches &&
    allocation?.status === 'reserved' &&
    allocation.amount.amount === target?.amount?.amount &&
    allocation.amount.currency === target?.amount?.currency,
  )
  const prepare = (kind: Pending['kind']) => {
    if (!options || !allowed(kind) || pending.current) return
    let command: Pending
    const key = crypto.randomUUID(),
      fixed = { evaluationRunId: evaluation.id, fingerprint: evaluation.fingerprint }
    if (kind === 'select') {
      if (!selectionReason.trim()) return
      command = {
        key,
        kind,
        body: {
          ...fixed,
          reason: selectionReason.trim(),
          disposition: 'selected',
          expectedCurrentDecisionId: current?.decision?.id ?? null,
          followUpConditions: [],
        },
      }
    } else if (kind === 'approve') {
      if (
        !amountPattern.test(limit) ||
        !approvalReason.trim() ||
        !current?.decision ||
        !current.matchesSelectedEvaluation ||
        !options.approvalBases.some((row) => row.basis === basis && row.allowed)
      )
        return
      if (!validConditions) return
      command = {
        key,
        kind,
        body: {
          ...fixed,
          decisionRecordId: current.decision.id,
          expectedCurrentAuthorizationId: authorization?.id ?? null,
          limit: { amount: limit, currency: options.portfolio.portfolio.revision.currency },
          budgetBasis: basis,
          reason: approvalReason.trim(),
          conditions: conditionLines,
        },
      }
    } else {
      if (
        !authorization ||
        (kind !== 'release' && !current?.matchesAuthorizedEvaluation) ||
        (kind === 'reserve' ? !targetMatches : !allocation) ||
        (kind === 'link' && !canLink)
      )
        return
      command = {
        key,
        kind,
        body: {
          command: kind,
          expectedAuthorizationId: authorization.id,
          allocationId: kind === 'reserve' ? crypto.randomUUID() : allocation!.allocationId,
          expectedCurrentLinkId: kind === 'reserve' ? null : allocation!.id,
          ...(kind === 'reserve' ? { amount: target!.amount! } : {}),
          ...(kind === 'link'
            ? {
                baselineId: target!.baselineId,
                projectId: target!.projectId,
                periodMappingRevisionId: target!.periodMappingRevisionId!,
              }
            : {}),
        },
      }
    }
    setDialog(command)
  }
  const send = async (command: Pending) => {
    if (request.current || !active.current) return
    pending.current = command
    setDialog(null)
    setBusy(true)
    setMessage(`${labels[command.kind]} 요청을 저장하고 현재 상태를 확인하고 있습니다.`)
    const controller = new AbortController()
    request.current = controller
    let writing = command.kind !== 'link'
    try {
      if (command.kind === 'link') {
        const mapping = await workflow.readBaselineMapping(
          scope,
          command.body.periodMappingRevisionId!,
          controller.signal,
        )
        if (
          mapping.organizationId !== scope.organizationId ||
          mapping.dataMode !== scope.dataMode ||
          mapping.id !== command.body.periodMappingRevisionId ||
          mapping.baselineId !== command.body.baselineId ||
          mapping.projectId !== command.body.projectId
        )
          throw new Error('INVESTMENT_COMMAND_CONTEXT')
      }
      writing = true
      const response =
        command.kind === 'select'
          ? await investment.select(
              scope,
              portfolioId,
              command.body,
              command.key,
              controller.signal,
            )
          : command.kind === 'approve'
            ? await workflow.authorize(
                scope,
                portfolioId,
                command.body,
                command.key,
                controller.signal,
              )
            : await workflow.budget(
                scope,
                portfolioId,
                command.body,
                command.key,
                controller.signal,
              )
      if (!response || typeof response !== 'object') throw new Error('INVESTMENT_COMMAND_CONTEXT')
      const saved = 'link' in response ? response.link : response
      if (!saved || typeof saved !== 'object' || typeof saved.id !== 'string')
        throw new Error('INVESTMENT_COMMAND_CONTEXT')
      controller.signal.throwIfAborted()
      if (!active.current || request.current !== controller) return
      if (
        saved.organizationId !== scope.organizationId ||
        saved.dataMode !== scope.dataMode ||
        saved.portfolioRevisionId !==
          (command.kind === 'release'
            ? options?.portfolio.current.authorization?.portfolioRevisionId
            : options?.portfolio.evaluation?.portfolioRevisionId) ||
        ('evaluationRunId' in saved &&
          (saved.evaluationRunId !== evaluation.id || saved.fingerprint !== evaluation.fingerprint))
      )
        throw new Error('INVESTMENT_COMMAND_CONTEXT')
      if (
        command.kind === 'select'
          ? !('reason' in saved) || saved.reason !== command.body.reason
          : command.kind === 'approve'
            ? !('limit' in saved) ||
              typeof saved.limit?.amount !== 'string' ||
              canonicalAmount(saved.limit.amount) !== canonicalAmount(command.body.limit.amount) ||
              saved.limit.currency !== command.body.limit.currency ||
              saved.budgetBasis !== command.body.budgetBasis
            : !('allocationId' in saved) ||
              !('authorizationId' in saved) ||
              !('status' in saved) ||
              saved.allocationId !== command.body.allocationId ||
              saved.authorizationId !== command.body.expectedAuthorizationId ||
              saved.status !==
                (command.kind === 'reserve'
                  ? 'reserved'
                  : command.kind === 'link'
                    ? 'linked'
                    : 'released')
      )
        throw new Error('INVESTMENT_COMMAND_CONTEXT')
      if (
        command.kind === 'reserve' &&
        (!command.body.amount ||
          !('amount' in saved) ||
          typeof saved.amount?.amount !== 'string' ||
          saved.amount.amount !== command.body.amount?.amount ||
          saved.amount.currency !== command.body.amount.currency)
      )
        throw new Error('INVESTMENT_COMMAND_CONTEXT')
      if (
        command.kind === 'link' &&
        (!('baseline' in saved) ||
          !saved.baseline ||
          saved.baseline?.id !== command.body.baselineId ||
          saved.baseline.projectId !== command.body.projectId)
      )
        throw new Error('INVESTMENT_COMMAND_CONTEXT')
      if (command.kind === 'release') {
        const prior = options?.portfolio.current.budget?.links.find(
          (row) =>
            row.allocationId === command.body.allocationId &&
            row.id === command.body.expectedCurrentLinkId,
        )
        if (
          !prior ||
          !('amount' in saved) ||
          saved.amount?.amount !== prior.amount.amount ||
          saved.amount.currency !== prior.amount.currency
        )
          throw new Error('INVESTMENT_COMMAND_CONTEXT')
      }
      writing = false
      const fresh = await optionsClient.read(scope, portfolioId, evaluation, controller.signal)
      controller.signal.throwIfAborted()
      if (!active.current || request.current !== controller) return
      const storedId =
        command.kind === 'select'
          ? fresh.portfolio.current.decision?.id
          : command.kind === 'approve'
            ? fresh.portfolio.current.authorization?.id
            : fresh.portfolio.current.budget?.links.find(
                (row) => row.allocationId === command.body.allocationId,
              )?.id
      if (storedId !== saved.id) throw new Error('INVESTMENT_COMMAND_CONTEXT')
      setOptions(fresh)
      pending.current = null
      setUncertain(false)
      setBlocked(false)
      setMessage(`${labels[command.kind]} 기록을 저장하고 같은 고정 평가를 다시 조회했습니다.`)
      if (command.kind === 'reserve') setAllocationId(command.body.allocationId)
      onSaved?.()
    } catch (error) {
      if (!controller.signal.aborted && active.current) fail(error, writing)
    } finally {
      if (active.current && request.current === controller) {
        request.current = null
        setBusy(false)
      }
    }
  }
  const frozen = busy || uncertain || dialog !== null
  const confirmation =
    dialog?.kind === 'approve'
      ? `${basisLabels[dialog.body.budgetBasis]} 기준의 한도 ${money(dialog.body.limit)}을 승인합니다.`
      : dialog?.kind === 'reserve'
        ? `${target?.projectName ?? '선택한 프로젝트'}의 고정 배정액 ${money(dialog.body.amount!)}을 예약합니다.`
        : dialog?.kind === 'link'
          ? `${target?.projectName ?? '선택한 프로젝트'}의 현재 승인 예산에 저장 배정을 연결합니다.`
          : dialog?.kind === 'release'
            ? `저장 배정 ${allocation ? money(allocation.amount) : ''}을 해제합니다.`
            : `${options?.portfolio.portfolio.revision.name ?? '고정 투자안'}의 명시적으로 고른 평가를 선택합니다.`
  return (
    <ScreenPanel title="투자 선택·한도 승인·예산 배정">
      <p>
        저장 명령은 실제 송금·구매·계약을 실행하지 않습니다. 선택, 한도 승인, 예산 연결은 각각 별도
        기록입니다.
      </p>
      {message && <div role="status">{message}</div>}
      <ScreenAction
        onClick={() => void read()}
        unavailable={busy || uncertain}
        unavailableReason={
          busy
            ? '요청을 처리하고 있습니다.'
            : '처리 결과를 확인하지 못했습니다. 같은 요청으로 다시 확인하세요.'
        }
      >
        현재 승인·배정 다시 조회
      </ScreenAction>
      {uncertain && (
        <ScreenAction
          onClick={() => pending.current && void send(pending.current)}
          unavailable={busy}
          unavailableReason={'요청을 처리하고 있습니다.'}
        >
          같은 요청으로 결과 확인
        </ScreenAction>
      )}
      {options && (
        <div className={`${editor.stack} ${shared.form}`}>
          <p>
            고정 투자 평가: {options.portfolio.portfolio.revision.name} ·{' '}
            {options.portfolio.evaluation!.createdAt}
          </p>
          <fieldset className={editor.fieldset} disabled={frozen}>
            <legend>1. 투자안 선택</legend>
            <p>
              {current?.matchesSelectedEvaluation
                ? '이 고정 평가의 선택 기록이 있습니다.'
                : '이 고정 평가의 투자안을 명시적으로 선택합니다.'}
            </p>
            <label>
              투자 선택 사유
              <textarea
                value={selectionReason}
                onChange={(event) => setSelectionReason(event.target.value)}
                maxLength={2000}
              />
            </label>
            <ScreenAction
              onClick={() => prepare('select')}
              unavailable={!allowed('select') || !selectionReason.trim()}
              unavailableReason={actionReason(
                options.actions.select.reasonCode,
                '현재 기록을 확인해야 합니다.',
              )}
            >
              투자안 선택
            </ScreenAction>
          </fieldset>
          <fieldset className={editor.fieldset} disabled={frozen}>
            <legend>2. 의사결정 한도 승인</legend>
            <label>
              승인 예산 기준
              <select
                value={basis}
                onChange={(event) => setBasis(event.target.value as typeof basis)}
              >
                {options.approvalBases.map((row) => (
                  <option key={row.basis} value={row.basis} disabled={!row.allowed}>
                    {basisLabels[row.basis]}
                    {!row.allowed ? ' · 확인 필요' : ''}
                  </option>
                ))}
              </select>
            </label>
            <p>
              고정 평가 비용(선택 기준):{' '}
              {chosenBasis?.cost.status === 'calculated'
                ? money(chosenBasis.cost.value)
                : '비용 자료 확인 필요'}
            </p>
            <label>
              승인 한도
              <input
                value={limit}
                onChange={(event) => setLimit(event.target.value)}
                inputMode="decimal"
                maxLength={213}
                aria-invalid={limit !== '' && !amountPattern.test(limit)}
              />
            </label>
            <p>
              한도는 사용자 결정 금액입니다. 고정 평가 비용을 다시 입력하거나 합산하지 않습니다.
              통화: {options.portfolio.portfolio.revision.currency}
            </p>
            <label>
              한도 승인 사유
              <textarea
                value={approvalReason}
                onChange={(event) => setApprovalReason(event.target.value)}
                maxLength={2000}
              />
            </label>
            <label>
              승인 조건(줄마다 하나)
              <textarea
                value={conditions}
                onChange={(event) => setConditions(event.target.value)}
                maxLength={64000}
              />
            </label>
            <ScreenAction
              onClick={() => prepare('approve')}
              unavailable={
                !allowed('approve') ||
                !current?.matchesSelectedEvaluation ||
                !approvalReason.trim() ||
                !amountPattern.test(limit) ||
                !validConditions ||
                !chosenBasis?.allowed
              }
              unavailableReason={actionReason(
                options.actions.approve.reasonCode,
                '고정 평가 선택과 현재 승인 한도를 확인하세요.',
              )}
            >
              한도 승인
            </ScreenAction>
            {authorization && (
              <p>
                저장 승인 한도: {money(authorization.limit)} ·{' '}
                {basisLabels[authorization.budgetBasis]}
                {!current?.matchesAuthorizedEvaluation && ' · 이 고정 평가와 다른 승인입니다.'}
              </p>
            )}
          </fieldset>
          <fieldset className={editor.fieldset} disabled={frozen}>
            <legend>3. 승인 프로젝트 예산에 배정</legend>
            <label>
              연결할 승인 프로젝트 예산
              <select value={targetId} onChange={(event) => setTargetId(event.target.value)}>
                <option value="">프로젝트 예산을 선택하세요</option>
                {options.budgetTargets.map((row) => (
                  <option key={row.baselineId} value={row.baselineId} disabled={!row.allowed}>
                    {row.projectName}
                    {row.amount ? ` · ${money(row.amount)}` : ' · 금액 확인 필요'}
                    {!row.allowed ? ' · 연결 불가' : ''}
                  </option>
                ))}
              </select>
            </label>
            {target?.amount && (
              <p>
                서버 고정 배정액: {money(target.amount)} ·{' '}
                {target.budgetBasis ? basisLabels[target.budgetBasis] : '기준 확인 필요'}
              </p>
            )}
            <ScreenAction
              onClick={() => prepare('reserve')}
              unavailable={
                !allowed('reserve') || !targetMatches || !current?.matchesAuthorizedEvaluation
              }
              unavailableReason={actionReason(
                options.actions.reserve.reasonCode,
                '승인과 같은 금액·기간·통화·기준의 프로젝트 예산을 선택하세요.',
              )}
            >
              예산 배정 예약
            </ScreenAction>
            <label>
              저장된 배정
              <select
                value={allocationId}
                onChange={(event) => setAllocationId(event.target.value)}
              >
                <option value="">배정을 선택하세요</option>
                {links.map((row, index) => (
                  <option key={row.allocationId} value={row.allocationId}>
                    {index + 1}. {row.status === 'reserved' ? '예약' : '연결'} · {money(row.amount)}
                  </option>
                ))}
              </select>
            </label>
            <ScreenAction
              onClick={() => prepare('link')}
              unavailable={!allowed('link') || !canLink}
              unavailableReason={actionReason(
                options.actions.link.reasonCode,
                '같은 승인 예산과 저장 배정을 선택하세요.',
              )}
            >
              승인 예산에 연결
            </ScreenAction>
            <ScreenAction
              onClick={() => prepare('release')}
              unavailable={!allowed('release') || !allocation}
              unavailableReason={actionReason(
                options.actions.release.reasonCode,
                '해제할 저장 배정을 선택하세요.',
              )}
            >
              배정 해제
            </ScreenAction>
            {current?.budget?.summary && (
              <p>
                남은 승인 한도: {money(current.budget.summary.remaining)} · 배정 사용액:{' '}
                {money(current.budget.summary.limitUsed)}
              </p>
            )}
          </fieldset>
          {!options.budgetTargets.some((row) => row.allowed) && (
            <ScreenNotice title="추가 연결 후보 확인">
              {actionReason(
                options.actions.reserve.allowed
                  ? (options.budgetTargets[0]?.reasonCode ?? null)
                  : options.actions.reserve.reasonCode,
                '프로젝트 승인 예산의 기간 매핑과 현재 연결 상태를 확인하세요.',
              )}
            </ScreenNotice>
          )}
        </div>
      )}
      {dialog && (
        <ConfirmDialog
          title={`${labels[dialog.kind]} 확정`}
          message={`${confirmation} 기록을 저장하며 실제 지급·계약을 실행하지 않습니다.`}
          confirmLabel={`${labels[dialog.kind]} 확정`}
          pending={busy}
          onConfirm={() => void send(dialog)}
          onCancel={() => setDialog(null)}
        />
      )}
    </ScreenPanel>
  )
}
