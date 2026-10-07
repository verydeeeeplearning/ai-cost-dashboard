import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import { applyDemandPolicy } from '@/domain/enterprise/demand-policy'
import { validateRedeploymentPlan } from '@/domain/enterprise/redeployment-plan'
import {
  compareContractCashSchedules,
  remainingContractObligations,
  expenseToSignedCash,
  type CashEvent,
} from '@/domain/enterprise/contract-cash-schedule'
import { recognizeCostLine } from '@/domain/tca/recognition'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type {
  DemoTransitionFields,
  DemoTransitionPreview,
  DemoDemandFields,
  DemoDemandPreview,
  DemoRedeploymentEvent,
  DemoRedeploymentPreview,
} from './dtos/demo-planning'

export const DEFAULT_TRANSITION: DemoTransitionFields = {
  transitionMonth: '2026-10',
  termination: 'non_cancellable',
  renewal: 'no_auto_renewal',
  cancellationFee: '0',
  overlap: '1',
}
export const DEFAULT_DEMAND: DemoDemandFields = {
  requested: '20000',
  limit: '15000',
  disposition: 'rejected',
  alternativeQuality: null,
}
const uid = (n: number) => `77777777-7777-4777-8777-${String(n).padStart(12, '0')}`
const scope = { organizationId: uid(1), dataMode: 'demo' as const }
const quarter = { start: '2026-10-01T00:00:00Z', end: '2027-01-01T00:00:00Z', timeZone: 'UTC' }
const month = { ...quarter, end: '2026-11-01T00:00:00Z' }
const evidence = [
  {
    scope: 'public' as const,
    dataType: 'synthetic_fixture' as const,
    revisionId: 'DEMO-CONTRACT-TRANSITION-r1',
    applicabilityRevisionId: 'CONTRACT-TRANSITION',
  },
]
const won = (v: string) => Money.of(Decimal.parse(v), 'KRW')
function nonnegative(v: string): Decimal {
  if (typeof v !== 'string' || !/^\d{1,12}(\.\d{1,6})?$/.test(v))
    throw new Error('0 이상의 유효한 숫자를 입력해 주세요.')
  return Decimal.parse(v)
}
export function previewDemoTransition(fields: DemoTransitionFields): DemoTransitionPreview {
  const months = ['2026-10', '2026-11', '2026-12'],
    start = months.indexOf(fields.transitionMonth)
  if (
    start < 0 ||
    !['non_cancellable', 'cancellable', 'unknown'].includes(fields.termination) ||
    !['no_auto_renewal', 'unknown'].includes(fields.renewal) ||
    !['0', '1'].includes(fields.overlap)
  )
    throw new Error('전환 시점과 해지·갱신·중복 운영 조건을 확인해 주세요.')
  const fee = nonnegative(fields.cancellationFee)
  const empty: DemoTransitionPreview = {
    fixtureId: 'DEMO-CONTRACT-TRANSITION-r1',
    fields: { ...fields },
    status: 'unknown',
    keepCash: '3000000',
    switchCash: null,
    incrementalCash: null,
    periodCost: null,
    remainingObligation: null,
    overlapMonths: null,
    rows: [],
    missing: [],
  }
  if (fields.termination === 'unknown' || fields.renewal === 'unknown')
    return {
      ...empty,
      missing: [
        ...(fields.termination === 'unknown' ? ['해지 조건'] : []),
        ...(fields.renewal === 'unknown' ? ['갱신 조건'] : []),
      ],
    }
  const payment = (id: string, value: string, m: string): CashEvent => ({
    ...scope,
    id,
    at: `${m}-01T00:00:00Z`,
    amount: expenseToSignedCash(won(value)),
    kind: 'payment',
    paymentStatus: 'due',
    confidence: 'hypothesis',
    originRevision: { entityId: uid(2), revisionId: uid(3) },
    evidence,
  })
  const keep = months.map((m, i) => payment(`old-${i}`, '1000000', m))
  const old = keep.filter(
    (_, i) => fields.termination === 'non_cancellable' || i < start + Number(fields.overlap),
  )
  const fresh = months.slice(start).map((m, i) => payment(`new-${i}`, '700000', m))
  const change = [
    ...old,
    ...fresh,
    payment('transition', '1000000', fields.transitionMonth),
    ...(fields.termination === 'cancellable' && !fee.isZero()
      ? [payment('cancellation', fee.toString(), fields.transitionMonth)]
      : []),
  ]
  const compared = compareContractCashSchedules(scope, quarter, 'KRW', keep, change)
  const obligations = remainingContractObligations(
    scope,
    'KRW',
    old,
    `${fields.transitionMonth}-01T00:00:00Z`,
  )
  // 고정 합성 계약은 해당 분기 전액 인식 정책을 명시한다. 현금 합계를 기간 원가로 복사하지 않는다.
  const boundary: CostBoundaryRevision = {
    ...scope,
    id: uid(10),
    entityId: uid(11),
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: 'a'.repeat(64),
    createdAt: quarter.start,
    createdBy: uid(4),
    target: { type: 'service', serviceId: uid(5), serviceRevisionId: uid(6) },
    period: quarter,
    reportingCurrency: 'KRW',
    recognitionBasis: 'period_cost',
    taxonomyVersion: 'tca-taxonomy/1',
    taxPolicy: 'reported',
    fxPolicyRevisionId: null,
    allocationPolicyRevisionId: null,
    categoryScope: [],
    expectedInputs: [],
  }
  let cost = Money.zero('KRW')
  for (const [i, event] of change.entries()) {
    const line: CostLineRevision = {
      ...boundary,
      id: uid(100 + i),
      entityId: uid(200 + i),
      boundaryRevisionId: boundary.id,
      economicEventId: uid(300 + i),
      sourceLineKey: event.id,
      categoryId: 'model_api',
      legacyComponent: 'compute',
      tags: [],
      origin: 'manual_assumption',
      provenance: { sourceKind: 'synthetic_fixture', syntheticDependency: true },
      evidenceLevel: 'assumed',
      chargeType: 'charge',
      originalAmount: calculatedCost(Money.zero('KRW').minus(event.amount)),
      fx: null,
      quantity: null,
      rate: null,
      rateUnitQuantity: null,
      servicePeriod: quarter,
      cashDate: event.at,
      recognitionPolicy: 'as_reported',
      recurrence: 'one_time',
      inclusion: 'separate',
      includedInLineId: null,
      scope: { kind: 'unallocated' },
      ownerRole: '계약 검토 담당',
      taxRecoverable: null,
      evidence,
      assumptions: ['별도 분기 전액 인식 합성 정책'],
    }
    const recognized = recognizeCostLine(line, boundary)
    if (recognized.status === 'calculated') cost = cost.plus(recognized.value)
  }
  return {
    ...empty,
    status: 'ready',
    keepCash: compared.keepOutflow.amount.toString(),
    switchCash: compared.switchOutflow.amount.toString(),
    incrementalCash: compared.incrementalOutflow.amount.toString(),
    periodCost: cost.amount.toString(),
    remainingObligation: obligations.futureHypothetical.amount.toString(),
    overlapMonths: String(
      old.filter((e) => e.at >= `${fields.transitionMonth}-01T00:00:00Z`).length,
    ),
    rows: months.map((m) => ({
      month: m,
      keep: compareContractCashSchedules(
        scope,
        {
          ...quarter,
          start: `${m}-01T00:00:00Z`,
          end: m === '2026-12' ? quarter.end : `2026-${Number(m.slice(5)) + 1}-01T00:00:00Z`,
        },
        'KRW',
        keep,
        change,
      ).keepOutflow.amount.toString(),
      change: compareContractCashSchedules(
        scope,
        {
          ...quarter,
          start: `${m}-01T00:00:00Z`,
          end: m === '2026-12' ? quarter.end : `2026-${Number(m.slice(5)) + 1}-01T00:00:00Z`,
        },
        'KRW',
        keep,
        change,
      ).switchOutflow.amount.toString(),
    })),
  }
}
export function previewDemoDemand(fields: DemoDemandFields): DemoDemandPreview {
  for (const value of [fields.requested, fields.limit])
    if (!/^\d{1,12}$/.test(value))
      throw new Error('수요 수량과 한도는 0 이상의 정수로 입력해 주세요.')
  const p = applyDemandPolicy(
    scope,
    {
      value: fields.requested,
      unit: 'request',
      period: month,
      populationId: 'DEMO-OPS-MONTH-requests',
    },
    {
      scope,
      period: month,
      populationId: 'DEMO-OPS-MONTH-requests',
      unit: 'request',
      limit: fields.limit,
      overflowDisposition: fields.disposition,
      alternativeQuality: fields.alternativeQuality,
    },
  )
  return {
    fixtureId: 'DEMO-OPS-DEMAND-r1',
    fields: { ...fields },
    requested: p.requested.toString(),
    served: p.served.toString(),
    rejected: p.rejected.toString(),
    queued: p.queued.toString(),
    alternative: p.alternative.toString(),
    qualityImpact: p.qualityImpact,
    servedBaselineMinutes: p.served.times(Decimal.fromInteger(8)).toString(),
  }
}
export function previewDemoRedeployment(
  events: readonly DemoRedeploymentEvent[],
): DemoRedeploymentPreview {
  if (events.length > 100) throw new Error('합성 사건은 100개까지 기록합니다.')
  for (const event of events) {
    for (const v of [
      event.sourceService,
      event.targetService,
      event.ownerRole,
      event.completionRule,
    ])
      if (typeof v !== 'string' || !v.trim() || v.length > 200)
        throw new Error('출발·대상 업무·책임 역할·완료 기준을 입력해 주세요.')
    if (event.sourceService !== '문의 처리')
      throw new Error('같은 출발 업무의 고정 원천 용량을 사용해 주세요.')
    if (
      typeof event.syntheticObservation !== 'boolean' ||
      (event.stage === 'observed' && !event.syntheticObservation) ||
      (event.stage !== 'observed' && event.syntheticObservation)
    )
      throw new Error('관측은 별도의 합성 관측 확인이 필요합니다.')
    if (event.stage === 'planned' && event.evidenceRevisionId !== null)
      throw new Error('계획에 실행·관측 근거를 넣을 수 없습니다.')
    if (event.previousEventId !== null) {
      const before = events.find((p) => p.id === event.previousEventId)
      if (
        !before ||
        before.ownerRole !== event.ownerRole ||
        before.completionRule !== event.completionRule ||
        before.sourceService !== event.sourceService
      )
        throw new Error('이전 사건의 책임·완료 기준·출발 업무를 유지해 주세요.')
    }
    nonnegative(event.minutes)
  }
  const result = validateRedeploymentPlan({
    scope,
    period: month,
    sources: [
      {
        capacitySourceId: 'DEMO-OPS-CAPACITY-100H-r1',
        roleId: 'operator',
        availableMinutes: '6000',
        evidenceState: events.some((e) => e.stage === 'observed') ? 'observed' : 'planned',
      },
    ],
    events: events.map((e) => ({
      ...e,
      targetServiceId: e.targetService,
      capacitySourceId: 'DEMO-OPS-CAPACITY-100H-r1',
    })),
  })
  return {
    fixtureId: 'DEMO-OPS-CAPACITY-100H-r1',
    availableMinutes: '6000',
    events: events.map((e) => ({ ...e })),
    totals: {
      planned: result.stageMinutes.planned.toString(),
      assignment_confirmed: result.stageMinutes.assignment_confirmed.toString(),
      executed: result.stageMinutes.executed.toString(),
      observed: result.stageMinutes.observed.toString(),
    },
  }
}
