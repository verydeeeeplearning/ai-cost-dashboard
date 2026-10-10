import { expect, it } from 'vitest'
import {
  bundleDecisionWorkSignals,
  reduceDecisionWorkSignalOccurrence,
  type DecisionWorkSignal,
  type DecisionWorkSignalPolicy,
} from '@/domain/enterprise/decision-work-signal'
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const scope = { organizationId: id(1), dataMode: 'demo' as const }
const policy: DecisionWorkSignalPolicy = {
  revisionId: id(2),
  payloadHash: 'a'.repeat(64),
  version: 'test-signal-policy/1',
  clearAfterMs: 60000,
  reopenAfterMs: 120000,
  maxNormalGapMs: 60000,
}
const at = (seconds: number) =>
  new Date(Date.parse('2026-10-11T00:00:00Z') + seconds * 1000).toISOString()
const signal = (n: number): DecisionWorkSignal => ({
  ...scope,
  serviceId: id(3),
  targetRevisionId: id(4),
  causeType: 'cost_change',
  causeRevisionId: id(5),
  source: { revisionId: id(n), payloadHash: 'b'.repeat(64) },
  observedAt: at(n),
  access: 'accessible',
  syntheticDependency: true,
  severity: 'minor',
  condition: {
    kind: 'metric',
    metric: 'direct_cost_change',
    period: { start: at(0), end: at(86400), timeZone: 'UTC' },
    operator: 'gt',
    threshold: '10',
    unit: 'KRW',
  },
  data: {
    metric: {
      metric: 'direct_cost_change',
      period: { start: at(0), end: at(86400), timeZone: 'UTC' },
      value: '20',
      unit: 'KRW',
    },
  },
  contractRenewalAt: null,
})
it('같은 업무 원인 정책의 열 신호를 한 묶음으로 보존하고 다른 모드·원천 위조를 거부한다', () => {
  const values = Array.from({ length: 10 }, (_, i) => signal(10 + i))
  const result = bundleDecisionWorkSignals(scope, policy, [...values, values[0]!], at(100))
  expect(result.bundles).toHaveLength(1)
  expect(result.bundles[0]!.sources).toHaveLength(10)
  expect(result.bundles[0]!.match).toBe('matched')
  expect(() =>
    bundleDecisionWorkSignals(scope, policy, [{ ...values[0]!, dataMode: 'customer' }], at(100)),
  ).toThrow()
  expect(() =>
    bundleDecisionWorkSignals(
      scope,
      policy,
      [
        values[0]!,
        { ...values[0]!, source: { ...values[0]!.source, payloadHash: 'c'.repeat(64) } },
      ],
      at(100),
    ),
  ).toThrow()
  expect(
    bundleDecisionWorkSignals(scope, policy, [{ ...values[0]!, access: 'restricted' }], at(100))
      .bundles,
  ).toEqual([])
})
it('계약 날짜와 고정 원인 개정이 없는 업무는 갱신 신호를 생성하지 않는다', () => {
  const input = {
    ...signal(10),
    causeType: 'contract_renewal' as const,
    condition: { kind: 'deadline' as const, dueAt: at(9) },
  }
  expect(
    bundleDecisionWorkSignals(scope, policy, [input], at(100)).undeterminedSources,
  ).toHaveLength(1)
  expect(
    bundleDecisionWorkSignals(scope, policy, [{ ...input, contractRenewalAt: at(9) }], at(100))
      .bundles[0]!.match,
  ).toBe('matched')
  expect(
    bundleDecisionWorkSignals(scope, policy, [{ ...signal(10), causeRevisionId: null }], at(100))
      .bundles,
  ).toEqual([])
})
const sample = (
  seconds: number,
  match: 'matched' | 'not_matched' | 'undetermined',
  severity: 'minor' | 'major' = 'minor',
) => ({
  source: { revisionId: id(1000 + seconds), payloadHash: 'd'.repeat(64) },
  observedAt: at(seconds),
  match,
  severity,
})
it('짧은 정상은 회차를 늘리지 않고 연속 정상 유지 뒤 재발 대기 정책을 적용한다', () => {
  let state = reduceDecisionWorkSignalOccurrence(
    'test-group',
    policy,
    null,
    sample(0, 'matched'),
  ).state!
  expect(state.occurrence).toBe(1)
  state = reduceDecisionWorkSignalOccurrence(
    'test-group',
    policy,
    state,
    sample(10, 'not_matched'),
  ).state!
  const recurrence = reduceDecisionWorkSignalOccurrence(
    'test-group',
    policy,
    state,
    sample(20, 'matched'),
  )
  expect(recurrence.action).toBe('merge')
  expect(recurrence.notify).toBe(false)
  expect(recurrence.state!.occurrence).toBe(1)
  state = reduceDecisionWorkSignalOccurrence(
    'test-group',
    policy,
    recurrence.state,
    sample(30, 'not_matched'),
  ).state!
  state = reduceDecisionWorkSignalOccurrence(
    'test-group',
    policy,
    state,
    sample(90, 'not_matched'),
  ).state!
  expect(state.status).toBe('cleared')
  expect(
    reduceDecisionWorkSignalOccurrence('test-group', policy, state, sample(100, 'matched')).action,
  ).toBe('suppressed')
  state = reduceDecisionWorkSignalOccurrence(
    'test-group',
    policy,
    state,
    sample(210, 'matched'),
  ).state!
  expect(state.occurrence).toBe(2)
  expect(state.status).toBe('active')
})
it('보류 중 경미 변화와 재전송은 알리지 않고 새 중대 변화나 기한만 보류를 해제한다', () => {
  const active = reduceDecisionWorkSignalOccurrence(
    'test-group',
    policy,
    null,
    sample(0, 'matched'),
  ).state!
  const deferred = { ...active, status: 'deferred' as const, deferUntil: at(200) }
  const minor = reduceDecisionWorkSignalOccurrence(
    'test-group',
    policy,
    deferred,
    sample(10, 'matched'),
  )
  expect(minor.action).toBe('suppressed')
  expect(minor.notify).toBe(false)
  const major = reduceDecisionWorkSignalOccurrence(
    'test-group',
    policy,
    minor.state,
    sample(20, 'matched', 'major'),
  )
  expect(major.action).toBe('resume')
  expect(major.notify).toBe(true)
  expect(
    reduceDecisionWorkSignalOccurrence(
      'test-group',
      policy,
      major.state,
      sample(20, 'matched', 'major'),
    ).action,
  ).toBe('replayed')
  expect(
    reduceDecisionWorkSignalOccurrence('test-group', policy, deferred, sample(200, 'matched'))
      .action,
  ).toBe('resume')
  expect(
    reduceDecisionWorkSignalOccurrence('test-group', policy, deferred, sample(200, 'undetermined'))
      .notify,
  ).toBe(false)
})

it('최신 정상 관측과 같은 시각의 상충을 구분하고 customer 합성 의존도 보존한다', () => {
  const first = signal(10),
    second = { ...signal(11), data: { metric: { ...signal(11).data.metric!, value: '5' } } }
  for (const input of [
    [first, second],
    [second, first],
  ])
    expect(bundleDecisionWorkSignals(scope, policy, input, at(100)).bundles[0]!.match).toBe(
      'not_matched',
    )
  expect(
    bundleDecisionWorkSignals(
      scope,
      policy,
      [first, { ...second, observedAt: first.observedAt }],
      at(100),
    ).bundles[0]!.match,
  ).toBe('undetermined')
  const customer = { ...scope, dataMode: 'customer' as const }
  expect(
    bundleDecisionWorkSignals(customer, policy, [{ ...first, ...customer }], at(100)).bundles[0]!
      .syntheticDependency,
  ).toBe(true)
})
it('관측 간격 누락이나 미확인은 정상 유지 시간을 다시 시작하고 오래된 재전송은 상태를 바꾸지 않는다', () => {
  let state = reduceDecisionWorkSignalOccurrence(
    'test-group',
    policy,
    null,
    sample(0, 'matched'),
  ).state!
  state = reduceDecisionWorkSignalOccurrence(
    'test-group',
    policy,
    state,
    sample(10, 'not_matched'),
  ).state!
  const gap = reduceDecisionWorkSignalOccurrence(
    'test-group',
    policy,
    state,
    sample(100, 'not_matched'),
  )
  expect(gap.state!.status).toBe('active')
  expect(gap.state!.normalSince).toBe(at(100))
  const unknown = reduceDecisionWorkSignalOccurrence(
    'test-group',
    policy,
    gap.state,
    sample(110, 'undetermined'),
  )
  expect(unknown.state!.normalSince).toBeNull()
  const stale = reduceDecisionWorkSignalOccurrence(
    'test-group',
    policy,
    unknown.state,
    sample(10, 'not_matched'),
  )
  expect(stale.action).toBe('ignored')
  expect(stale.state).toEqual(unknown.state)
})

it('수동 요청이나 없는 지표를 비용 변화의 확정 근거로 승격하지 않는다', () => {
  expect(
    bundleDecisionWorkSignals(
      scope,
      policy,
      [{ ...signal(10), condition: { kind: 'manual' }, data: { manual: true } }],
      at(100),
    ).bundles,
  ).toEqual([])
  expect(
    bundleDecisionWorkSignals(scope, policy, [{ ...signal(10), data: {} }], at(100)).bundles[0]!
      .match,
  ).toBe('undetermined')
})
