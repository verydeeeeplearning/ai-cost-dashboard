import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  assertEnterpriseScope,
  assertEnterpriseTimestamp,
  assertEnterpriseUuid,
  type EnterpriseScope,
} from './context'
import {
  assertReviewCondition,
  evaluateReviewCondition,
  type ReviewCondition,
} from './review-condition'
export interface DecisionWorkSignalPolicy {
  readonly revisionId: string
  readonly payloadHash: string
  readonly version: string
  readonly clearAfterMs: number
  readonly reopenAfterMs: number
  readonly maxNormalGapMs: number
}
export interface DecisionWorkSignalSource {
  readonly revisionId: string
  readonly payloadHash: string
}
export type DecisionWorkSignalMatch = 'matched' | 'not_matched' | 'undetermined'
export type DecisionWorkSignalSeverity = 'minor' | 'major'
/** 기존 원천·review_signal의 고정 ref를 사용하며 별도 alert 엔터티를 만들지 않습니다. */
export interface DecisionWorkSignal extends EnterpriseScope {
  readonly serviceId: string
  readonly targetRevisionId: string
  readonly causeType:
    'deadline' | 'contract_renewal' | 'cost_change' | 'quality_change' | 'evidence_correction'
  readonly causeRevisionId: string | null
  readonly source: DecisionWorkSignalSource
  readonly observedAt: string
  readonly syntheticDependency: boolean
  readonly access: 'accessible' | 'restricted' | 'unknown'
  readonly severity: DecisionWorkSignalSeverity
  readonly condition: ReviewCondition
  readonly data: Omit<Parameters<typeof evaluateReviewCondition>[1], 'now'>
  readonly contractRenewalAt: string | null
}
const fail = (field: string): never => {
  throw new InvalidInputError(field, '고정 원천·정책·시각과 같은 업무 범위를 확인해야 합니다.')
}
function source(value: DecisionWorkSignalSource) {
  assertEnterpriseUuid(value.revisionId)
  if (!/^[a-f0-9]{64}$/.test(value.payloadHash)) fail('source.payloadHash')
}
function policy(value: DecisionWorkSignalPolicy) {
  source(value)
  if (!value.version.trim() || value.version.length > 80) fail('policy.version')
  for (const n of [value.clearAfterMs, value.reopenAfterMs, value.maxNormalGapMs])
    if (!Number.isSafeInteger(n) || n < 0 || n > 366 * 86400000) fail('policy.duration')
  if (value.maxNormalGapMs === 0) fail('policy.maxNormalGapMs')
}
export function bundleDecisionWorkSignals(
  scope: EnterpriseScope,
  fixedPolicy: DecisionWorkSignalPolicy,
  signals: readonly DecisionWorkSignal[],
  now: string,
) {
  assertEnterpriseScope(scope)
  policy(fixedPolicy)
  assertEnterpriseTimestamp(now, 'now')
  if (signals.length > 1024) fail('signals')
  const groups = new Map<
    string,
    {
      naturalKey: string
      serviceId: string
      targetRevisionId: string
      causeType: DecisionWorkSignal['causeType']
      causeRevisionId: string
      sources: DecisionWorkSignalSource[]
      match: DecisionWorkSignalMatch
      observedAt: string
      severity: DecisionWorkSignalSeverity
      syntheticDependency: boolean
    }
  >()
  const undeterminedSources: DecisionWorkSignalSource[] = []
  const seen = new Map<string, string>()
  for (const signal of signals) {
    assertEnterpriseScope(signal)
    if (signal.organizationId !== scope.organizationId || signal.dataMode !== scope.dataMode)
      fail('signal.scope')
    if (!['accessible', 'restricted', 'unknown'].includes(signal.access)) fail('signal.access')
    // 숨겨진 원천의 ID·개수·원인도 응답에 포함하지 않습니다. 현재 권한 판정은 호출자 책임입니다.
    if (signal.access !== 'accessible') continue
    source(signal.source)
    assertEnterpriseUuid(signal.serviceId)
    assertEnterpriseUuid(signal.targetRevisionId)
    assertEnterpriseTimestamp(signal.observedAt, 'observedAt')
    if (
      Date.parse(signal.observedAt) > Date.parse(now) ||
      typeof signal.syntheticDependency !== 'boolean' ||
      !['minor', 'major'].includes(signal.severity) ||
      ![
        'deadline',
        'contract_renewal',
        'cost_change',
        'quality_change',
        'evidence_correction',
      ].includes(signal.causeType)
    )
      fail('signal')
    assertReviewCondition(signal.condition)
    if (
      signal.condition.kind === 'metric' &&
      !['gt', 'gte', 'lt', 'lte'].includes(signal.condition.operator)
    )
      fail('condition.operator')
    if (signal.contractRenewalAt !== null)
      assertEnterpriseTimestamp(signal.contractRenewalAt, 'contractRenewalAt')
    if (
      signal.causeRevisionId === null ||
      ((signal.causeType === 'deadline' || signal.causeType === 'contract_renewal') &&
        signal.condition.kind !== 'deadline') ||
      ((signal.causeType === 'cost_change' || signal.causeType === 'quality_change') &&
        signal.condition.kind !== 'metric') ||
      (signal.causeType === 'evidence_correction' &&
        (signal.condition.kind !== 'evidence_event' || signal.condition.event !== 'corrected')) ||
      (signal.causeType === 'contract_renewal' &&
        (signal.contractRenewalAt === null || signal.condition.kind !== 'deadline'))
    ) {
      undeterminedSources.push(signal.source)
      continue
    }
    assertEnterpriseUuid(signal.causeRevisionId)
    const key = JSON.stringify([
      'decision-work-signal/1',
      scope.organizationId.toLowerCase(),
      scope.dataMode,
      signal.serviceId.toLowerCase(),
      signal.targetRevisionId.toLowerCase(),
      signal.causeType,
      signal.causeRevisionId.toLowerCase(),
      fixedPolicy.revisionId.toLowerCase(),
      fixedPolicy.payloadHash,
      fixedPolicy.version,
    ])
    if (key.length > 512) fail('naturalKey')
    const refKey = key + ':' + signal.source.revisionId.toLowerCase()
    const previous = seen.get(refKey)
    if (previous !== undefined) {
      if (previous !== signal.source.payloadHash) fail('source.immutable')
      continue
    }
    seen.set(refKey, signal.source.payloadHash)
    const match = evaluateReviewCondition(signal.condition, { ...signal.data, now })
    const group = groups.get(key)
    if (group) {
      if (group.sources.length >= 128) fail('group.sources')
      group.sources.push(signal.source)
      if (Date.parse(signal.observedAt) > Date.parse(group.observedAt)) {
        group.observedAt = signal.observedAt
        group.match = match
        group.severity = match === 'matched' ? signal.severity : 'minor'
      } else if (Date.parse(signal.observedAt) === Date.parse(group.observedAt)) {
        if (group.match !== match) group.match = 'undetermined'
        if (match === 'matched' && signal.severity === 'major') group.severity = 'major'
      }
      group.syntheticDependency ||= signal.syntheticDependency
    } else
      groups.set(key, {
        naturalKey: key,
        serviceId: signal.serviceId,
        targetRevisionId: signal.targetRevisionId,
        causeType: signal.causeType,
        causeRevisionId: signal.causeRevisionId,
        sources: [signal.source],
        match,
        observedAt: signal.observedAt,
        severity: match === 'matched' ? signal.severity : 'minor',
        syntheticDependency: scope.dataMode === 'demo' || signal.syntheticDependency,
      })
  }
  return {
    policyVersion: fixedPolicy.version,
    bundles: [...groups.values()]
      .sort((a, b) => a.naturalKey.localeCompare(b.naturalKey))
      .map((group) => ({
        ...group,
        sources: group.sources.sort((a, b) => a.revisionId.localeCompare(b.revisionId)),
      })),
    undeterminedSources,
    accessValidation: 'required_at_caller' as const,
  }
}
export interface DecisionWorkSignalSample {
  readonly source: DecisionWorkSignalSource
  readonly observedAt: string
  readonly match: DecisionWorkSignalMatch
  readonly severity: DecisionWorkSignalSeverity
}
export interface DecisionWorkSignalOccurrence {
  readonly bundleKey: string
  readonly policyRevisionId: string
  readonly policyHash: string
  readonly policyVersion: string
  readonly occurrence: number
  readonly status: 'active' | 'deferred' | 'cleared'
  readonly openedAt: string
  readonly clearedAt: string | null
  readonly normalSince: string | null
  readonly deferUntil: string | null
  readonly lastSample: DecisionWorkSignalSample
}
/** 수집 확정·상태 명령의 결정만 반환합니다. GET·원천신호 reopen·DB 쓰기는 수행하지 않습니다. */
export function reduceDecisionWorkSignalOccurrence(
  bundleKey: string,
  fixedPolicy: DecisionWorkSignalPolicy,
  prior: DecisionWorkSignalOccurrence | null,
  sample: DecisionWorkSignalSample,
) {
  policy(fixedPolicy)
  source(sample.source)
  assertEnterpriseTimestamp(sample.observedAt, 'sample.observedAt')
  if (
    !bundleKey.trim() ||
    bundleKey.length > 512 ||
    !['matched', 'not_matched', 'undetermined'].includes(sample.match) ||
    !['minor', 'major'].includes(sample.severity)
  )
    fail('sample')
  const result = (
    action:
      | 'create'
      | 'merge'
      | 'clear'
      | 'resume'
      | 'suppressed'
      | 'undetermined'
      | 'replayed'
      | 'ignored',
    state: DecisionWorkSignalOccurrence | null,
    notify = false,
  ) => ({ action, state, notify })
  const create = (occurrence: number): DecisionWorkSignalOccurrence => ({
    bundleKey,
    policyRevisionId: fixedPolicy.revisionId,
    policyHash: fixedPolicy.payloadHash,
    policyVersion: fixedPolicy.version,
    occurrence,
    status: 'active',
    openedAt: sample.observedAt,
    clearedAt: null,
    normalSince: null,
    deferUntil: null,
    lastSample: sample,
  })
  if (!prior)
    return sample.match === 'matched'
      ? result('create', create(1), true)
      : result(sample.match === 'undetermined' ? 'undetermined' : 'ignored', null)
  if (
    prior.bundleKey !== bundleKey ||
    prior.policyRevisionId !== fixedPolicy.revisionId ||
    prior.policyHash !== fixedPolicy.payloadHash ||
    prior.policyVersion !== fixedPolicy.version ||
    !Number.isSafeInteger(prior.occurrence) ||
    prior.occurrence < 1 ||
    !['active', 'deferred', 'cleared'].includes(prior.status)
  )
    fail('prior')
  source(prior.lastSample.source)
  for (const at of [
    prior.openedAt,
    prior.lastSample.observedAt,
    prior.clearedAt,
    prior.normalSince,
    prior.deferUntil,
  ])
    if (at !== null) assertEnterpriseTimestamp(at, 'prior.timestamp')
  if (
    (prior.status === 'cleared') !== (prior.clearedAt !== null) ||
    (prior.status !== 'deferred' && prior.deferUntil !== null) ||
    Date.parse(prior.openedAt) > Date.parse(prior.lastSample.observedAt) ||
    (prior.normalSince !== null &&
      Date.parse(prior.normalSince) > Date.parse(prior.lastSample.observedAt))
  )
    fail('prior.timeline')
  if (sample.source.revisionId.toLowerCase() === prior.lastSample.source.revisionId.toLowerCase()) {
    if (
      sample.source.payloadHash !== prior.lastSample.source.payloadHash ||
      sample.observedAt !== prior.lastSample.observedAt ||
      sample.match !== prior.lastSample.match ||
      sample.severity !== prior.lastSample.severity
    )
      fail('sample.immutable')
    return result('replayed', prior)
  }
  const time = Date.parse(sample.observedAt),
    previousTime = Date.parse(prior.lastSample.observedAt)
  if (time < previousTime) return result('ignored', prior)
  const state = { ...prior, lastSample: sample }
  if (sample.match === 'undetermined')
    return result('undetermined', { ...state, normalSince: null })
  if (sample.match === 'not_matched') {
    if (prior.status === 'cleared') return result('merge', { ...state, normalSince: null })
    const normalSince =
      prior.normalSince !== null &&
      prior.lastSample.match === 'not_matched' &&
      time - previousTime <= fixedPolicy.maxNormalGapMs
        ? prior.normalSince
        : sample.observedAt
    if (time - Date.parse(normalSince) >= fixedPolicy.clearAfterMs)
      return result('clear', {
        ...state,
        status: 'cleared',
        clearedAt: sample.observedAt,
        normalSince: null,
        deferUntil: null,
      })
    return result('merge', { ...state, normalSince })
  }
  if (prior.status === 'cleared') {
    if (time - Date.parse(prior.clearedAt!) < fixedPolicy.reopenAfterMs)
      return result('suppressed', { ...state, normalSince: null })
    if (prior.occurrence >= Number.MAX_SAFE_INTEGER) fail('occurrence')
    return result('create', create(prior.occurrence + 1), true)
  }
  if (prior.status === 'deferred') {
    if (
      sample.severity === 'major' ||
      (prior.deferUntil !== null && time >= Date.parse(prior.deferUntil))
    )
      return result(
        'resume',
        { ...state, status: 'active', normalSince: null, deferUntil: null },
        true,
      )
    return result('suppressed', { ...state, normalSince: null })
  }
  return result('merge', { ...state, normalSince: null })
}
