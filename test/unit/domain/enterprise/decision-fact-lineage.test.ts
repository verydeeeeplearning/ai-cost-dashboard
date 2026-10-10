import { describe, expect, it } from 'vitest'
import {
  resolveDecisionFactLineage,
  decisionFactChangeFrom,
  MAX_DECISION_FACT_LINEAGE_NODES,
} from '@/domain/enterprise/decision-fact-lineage'
import {
  factScope as scope,
  makeDecisionFact,
  correctDecisionFact,
} from '../../../support/decision-facts'

describe('고정 원천 개정의 정정 사슬', () => {
  const original = makeDecisionFact()
  const resolve = (facts: readonly ReturnType<typeof makeDecisionFact>[], anchor = original) =>
    resolveDecisionFactLineage(scope, original.sourceId, anchor, facts)

  it('개정 문자열이나 입력 순서가 아니라 명시적 대체 관계로 현재 개정을 찾는다', () => {
    const next = correctDecisionFact(original, '10'),
      latest = correctDecisionFact(next, '2')
    const input = [latest, original, next],
      before = JSON.stringify(input)
    const result = resolve(input)
    expect(result.state).toBe('current')
    expect(result.current).toEqual(latest)
    expect(result.chain.map((ref) => ref.sourceRevision)).toEqual(['1', '10', '2'])
    expect(decisionFactChangeFrom(original, result)).toBe('replaced')
    expect(decisionFactChangeFrom(latest, result)).toBe('unchanged')
    expect(JSON.stringify(input)).toBe(before)
  })
  it('늦은 부모가 도착하기 전에는 부분 사슬의 끝을 현재 값으로 쓰지 않는다', () => {
    const child = correctDecisionFact(original, '2')
    const waiting = resolve([child], child)
    expect(waiting).toMatchObject({
      state: 'pending',
      current: null,
      missingParents: [{ sourceRecordKey: original.sourceRecordKey, sourceRevision: '1' }],
    })
    expect(resolve([child, original], child).current).toEqual(child)
  })
  it('같은 부모의 분기와 명시적으로 연결하지 않은 같은 원천 키 개정을 보류한다', () => {
    expect(
      resolve([original, correctDecisionFact(original, '2'), correctDecisionFact(original, '3')]),
    ).toMatchObject({ state: 'conflicted', current: null })
    expect(
      resolve([original, makeDecisionFact({ sourceRevision: '2' })]).issues.map((v) => v.code),
    ).toContain('UNLINKED_ROOTS')
    const left = correctDecisionFact(original, '2'),
      right = correctDecisionFact(original, '3')
    expect(resolve([left, right], left)).toMatchObject({ state: 'conflicted', current: null })
  })
  it('취소는0원이나 원본 복원이 아니라 명시적 철회 상태다', () => {
    const cancelled = correctDecisionFact(original, '2', { operation: 'cancel' })
    const result = resolve([original, cancelled])
    expect(result).toMatchObject({
      state: 'cancelled',
      current: null,
      head: { sourceRevision: '2' },
    })
    expect(decisionFactChangeFrom(original, result)).toBe('withdrawn')
    expect(
      resolve([original, cancelled, correctDecisionFact(cancelled, '3')]).issues.map((v) => v.code),
    ).toContain('CANCELLED_PARENT')
  })
  it('순환·자료군 변경·원천 관측 시각 역전은 임의로 해결하지 않는다', () => {
    const a = makeDecisionFact({
      operation: 'correct',
      supersedes: { sourceRecordKey: 'usage-1', sourceRevision: '2' },
    })
    const b = correctDecisionFact(a, '2')
    expect(resolve([a, b]).issues.map((v) => v.code)).toContain('REVISION_CYCLE')
    expect(
      resolve([
        original,
        correctDecisionFact(original, '2', {
          kind: 'labor',
          data: { roleKey: 'review', minutes: '20', basis: 'recorded' },
        }),
      ]).issues.map((v) => v.code),
    ).toContain('KIND_CHANGED')
    expect(
      resolve([
        original,
        correctDecisionFact(original, '2', { observedAt: '2026-10-01T00:00:00.000Z' }),
      ]).issues.map((v) => v.code),
    ).toContain('OBSERVATION_TIME_REVERSED')
  })
  it('다른 원천 키를 통한 정정은 연결하지만 무관한 업무 사건은 포함하지 않는다', () => {
    const child = correctDecisionFact(original, '2', { sourceRecordKey: 'new-key' })
    const result = resolve([original, child, makeDecisionFact({ sourceRecordKey: 'unrelated' })])
    expect(result.revisions).toHaveLength(2)
    expect(result.current).toEqual(child)
  })
  it('같은 개정의 다른 hash와 다른 조직·mode·source는 입력 무결성 오류다', () => {
    for (const changes of [
      { payloadHash: 'f'.repeat(64) },
      { organizationId: '00000000-0000-4000-8000-000000000299' },
      { dataMode: 'customer' as const },
      { sourceId: 'other' },
    ])
      expect(() => resolve([original, { ...original, ...changes }])).toThrow()
  })
  it('조회 한도를 넘거나 없는 고정 기준·다른 hash와 비교하면 값을 확정하지 않는다', () => {
    expect(() =>
      resolve(
        Array.from({ length: MAX_DECISION_FACT_LINEAGE_NODES + 1 }, (_, i) =>
          makeDecisionFact({ sourceRevision: String(i + 1) }),
        ),
      ),
    ).toThrow()
    expect(() =>
      decisionFactChangeFrom({ ...original, payloadHash: 'f'.repeat(64) }, resolve([original])),
    ).toThrow()
    expect(() => resolve([], original)).toThrow()
  })
  it('사슬의 조직·mode와 합성 의존을 고정 비교에서도 유지한다', () => {
    const result = resolve([original])
    expect(result).toMatchObject(scope)
    expect(() => decisionFactChangeFrom({ ...original, dataMode: 'customer' }, result)).toThrow()
    const realMode = { ...scope, dataMode: 'customer' as const }
    const parent = makeDecisionFact(realMode),
      child = correctDecisionFact(parent, '2', {
        sourceKind: 'telemetry',
        syntheticDependency: false,
      })
    expect(
      resolveDecisionFactLineage(realMode, parent.sourceId, parent, [parent, child]).issues.map(
        (v) => v.code,
      ),
    ).toContain('SYNTHETIC_DEPENDENCY_LOST')
  })
})
