import { InvalidInputError } from '@/domain/errors/domain-error'
import { assertEnterpriseTimestamp } from './context'
export const DECISION_WORK_ITEM_STATES = [
  'open',
  'in_progress',
  'waiting',
  'resolved',
  'dismissed',
] as const
export type DecisionWorkItemState = (typeof DECISION_WORK_ITEM_STATES)[number]
export type DecisionWorkItemCommand =
  | { readonly kind: 'assign'; readonly ownerRole: string; readonly assigneeUserId: string | null }
  | { readonly kind: 'state'; readonly state: Exclude<DecisionWorkItemState, 'waiting'> }
  | { readonly kind: 'due'; readonly dueAt: string | null }
  | { readonly kind: 'defer'; readonly deferUntil: string }
export interface WorkItemManagement {
  readonly stateOverride: DecisionWorkItemState | null
  readonly occurrence: number
  readonly commandId: string
  readonly commandHash: string
}
export function validateWorkItemTransition(
  prior: DecisionWorkItemState,
  command: DecisionWorkItemCommand,
  now: string,
) {
  const fail = () => {
    throw new InvalidInputError('workItem', '현재 작업 상태와 사유·기한을 확인해야 합니다.')
  }
  if (command.kind === 'state') {
    const next = command.state
    if (!DECISION_WORK_ITEM_STATES.includes(next) || String(next) === 'waiting' || next === prior)
      fail()
    if (['resolved', 'dismissed'].includes(prior) && !['open', 'in_progress'].includes(next)) fail()
  }
  if (command.kind === 'defer') {
    assertEnterpriseTimestamp(command.deferUntil, 'deferUntil')
    if (
      ['resolved', 'dismissed'].includes(prior) ||
      Date.parse(command.deferUntil) <= Date.parse(now)
    )
      fail()
  }
  if (command.kind === 'due' && command.dueAt !== null)
    assertEnterpriseTimestamp(command.dueAt, 'dueAt')
}
export function workItemPriority(input: {
  id: string
  state: DecisionWorkItemState
  dueAt: string | null
  policyRisk: boolean | null
  now: string
}) {
  const active = !['resolved', 'dismissed'].includes(input.state),
    due = input.dueAt ? Date.parse(input.dueAt) : null
  const overdue = active && due !== null && due < Date.parse(input.now)
  const tier = !active ? 5 : overdue ? 0 : input.policyRisk === true ? 1 : due !== null ? 2 : 4
  return {
    tier,
    reasonCodes: [
      !active
        ? 'TERMINAL'
        : overdue
          ? 'OVERDUE'
          : input.policyRisk === true
            ? 'POLICY_RISK'
            : due !== null
              ? 'UPCOMING_DUE'
              : 'IMPACT_UNCONFIRMED',
    ],
    impact: null,
    dueOrder: due ?? Number.MAX_SAFE_INTEGER,
    id: input.id,
  }
}

export function advanceWorkItemManagement(
  prior: WorkItemManagement,
  occurrence: number,
  resumed: boolean,
): WorkItemManagement {
  return {
    ...prior,
    occurrence,
    stateOverride:
      occurrence !== prior.occurrence || (resumed && prior.stateOverride === 'waiting')
        ? null
        : prior.stateOverride,
  }
}
