import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  assertEnterpriseScope,
  assertEnterpriseTimestamp,
  assertSameEnterpriseScope,
  type EnterpriseScope,
} from './context'
import type { DecisionFact } from './decision-fact'

/** 초과 사슬을 일부만 읽어 최신 값을 확정하지 않도록 둔 서버 조회 한도입니다. */
export const MAX_DECISION_FACT_LINEAGE_NODES = 256
export interface DecisionFactIdentity {
  readonly sourceRecordKey: string
  readonly sourceRevision: string
}
export type DecisionFactLineageIssueCode =
  | 'MISSING_PARENT'
  | 'REVISION_BRANCH'
  | 'UNLINKED_ROOTS'
  | 'REVISION_CYCLE'
  | 'KIND_CHANGED'
  | 'OBSERVATION_TIME_REVERSED'
  | 'CANCELLED_PARENT'
  | 'SYNTHETIC_DEPENDENCY_LOST'
export interface DecisionFactLineage extends EnterpriseScope {
  readonly sourceId: string
  readonly anchor: DecisionFactIdentity
  readonly state: 'current' | 'cancelled' | 'pending' | 'conflicted'
  readonly current: DecisionFact | null
  readonly head: DecisionFactIdentity | null
  readonly chain: readonly DecisionFactIdentity[]
  readonly revisions: readonly DecisionFact[]
  readonly missingParents: readonly DecisionFactIdentity[]
  readonly issues: readonly {
    readonly code: DecisionFactLineageIssueCode
    readonly refs: readonly DecisionFactIdentity[]
  }[]
  readonly syntheticDependency: boolean
}

export function assertDecisionFactIdentity(value: DecisionFactIdentity): void {
  if (
    !value ||
    [value.sourceRecordKey, value.sourceRevision].some(
      (v) =>
        typeof v !== 'string' ||
        !v.trim() ||
        v.length > 512 ||
        v.includes('\0') ||
        !v.isWellFormed(),
    )
  )
    throw new InvalidInputError('factIdentity', '고정 원천 키와 개정이 필요합니다.')
}
const keyOf = (value: DecisionFactIdentity) =>
  JSON.stringify([value.sourceRecordKey, value.sourceRevision])
const refOf = (value: DecisionFactIdentity): DecisionFactIdentity => ({
  sourceRecordKey: value.sourceRecordKey,
  sourceRevision: value.sourceRevision,
})
const compareKey = (left: string, right: string) => (left < right ? -1 : left > right ? 1 : 0)

/** 완전한 관련 사슬에서 명시적 대체 관계만 해석합니다. 날짜나 개정 문자열로 우선순위를 만들지 않습니다. */
export function resolveDecisionFactLineage(
  scope: EnterpriseScope,
  sourceId: string,
  anchor: DecisionFactIdentity,
  input: readonly DecisionFact[],
): DecisionFactLineage {
  assertEnterpriseScope(scope)
  assertDecisionFactIdentity(anchor)
  if (
    !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(sourceId) ||
    input.length > MAX_DECISION_FACT_LINEAGE_NODES
  )
    throw new InvalidInputError('lineage', '등록 원천과 허용한 개정 수 안에서 조회해야 합니다.')
  const records = new Map<string, DecisionFact>(),
    refs = new Map<string, DecisionFactIdentity>()
  const sameRecord = new Map<string, Set<string>>(),
    children = new Map<string, Set<string>>()
  for (const record of input) {
    assertSameEnterpriseScope(scope, record)
    assertDecisionFactIdentity(record)
    assertEnterpriseTimestamp(record.observedAt, 'observedAt')
    if (
      record.sourceId !== sourceId ||
      !/^[a-f0-9]{64}$/.test(record.payloadHash) ||
      !['upsert', 'correct', 'cancel'].includes(record.operation) ||
      (record.operation === 'upsert') !== (record.supersedes === null)
    )
      throw new InvalidInputError(
        'record',
        '같은 원천의 고정 hash와 명시적 정정 관계가 필요합니다.',
      )
    const key = keyOf(record),
      prior = records.get(key)
    if (prior && prior.payloadHash !== record.payloadHash)
      throw new InvalidInputError('record', '동일 개정의 내용이 충돌합니다.')
    records.set(key, record)
    refs.set(key, refOf(record))
    const group = sameRecord.get(record.sourceRecordKey) ?? new Set<string>()
    group.add(key)
    sameRecord.set(record.sourceRecordKey, group)
    if (record.supersedes) {
      assertDecisionFactIdentity(record.supersedes)
      const parent = keyOf(record.supersedes),
        descendants = children.get(parent) ?? new Set<string>()
      refs.set(parent, refOf(record.supersedes))
      descendants.add(key)
      children.set(parent, descendants)
    }
  }
  const anchorKey = keyOf(anchor)
  if (!records.has(anchorKey))
    throw new InvalidInputError('anchor', '기준이 되는 원천 개정이 없습니다.')
  const connected = new Set<string>(),
    queue = [anchorKey]
  for (let i = 0; i < queue.length; i++) {
    const key = queue[i]!
    if (connected.has(key)) continue
    connected.add(key)
    if (connected.size > MAX_DECISION_FACT_LINEAGE_NODES)
      throw new InvalidInputError('lineage', '정정 사슬의 조회 한도를 넘었습니다.')
    const record = records.get(key),
      ref = refs.get(key)!
    if (record?.supersedes) queue.push(keyOf(record.supersedes))
    queue.push(...(children.get(key) ?? []), ...(sameRecord.get(ref.sourceRecordKey) ?? []))
  }
  const keys = [...connected].sort(compareKey),
    present = keys.filter((key) => records.has(key))
  const missing = keys.filter((key) => !records.has(key))
  const issues: { code: DecisionFactLineageIssueCode; refs: DecisionFactIdentity[] }[] = []
  const add = (code: DecisionFactLineageIssueCode, keys: readonly string[]) =>
    issues.push({ code, refs: keys.map((key) => refs.get(key)!) })
  if (missing.length) add('MISSING_PARENT', missing)
  for (const key of keys)
    if ((children.get(key)?.size ?? 0) > 1)
      add('REVISION_BRANCH', [key, ...[...children.get(key)!].sort(compareKey)])
  const roots = present.filter((key) => records.get(key)!.supersedes === null)
  if (roots.length > 1) add('UNLINKED_ROOTS', roots)
  const colors = new Map<string, 'visiting' | 'visited'>()
  function visit(key: string): void {
    if (colors.get(key) === 'visiting') {
      add('REVISION_CYCLE', [key])
      return
    }
    if (colors.has(key) || !records.has(key)) return
    colors.set(key, 'visiting')
    const parent = records.get(key)!.supersedes
    if (parent) visit(keyOf(parent))
    colors.set(key, 'visited')
  }
  for (const key of present) {
    visit(key)
    const record = records.get(key)!,
      parentKey = record.supersedes ? keyOf(record.supersedes) : null,
      parent = parentKey ? records.get(parentKey) : null
    if (record.kind !== records.get(anchorKey)!.kind) add('KIND_CHANGED', [key])
    if (parent && parentKey) {
      if (Date.parse(record.observedAt) < Date.parse(parent.observedAt))
        add('OBSERVATION_TIME_REVERSED', [parentKey, key])
      if (parent.operation === 'cancel') add('CANCELLED_PARENT', [parentKey, key])
      if (parent.syntheticDependency && !record.syntheticDependency)
        add('SYNTHETIC_DEPENDENCY_LOST', [parentKey, key])
    }
  }
  const blocked = issues.some((issue) => issue.code !== 'MISSING_PARENT')
  const chain: DecisionFactIdentity[] = []
  if (!blocked && !missing.length) {
    let key: string | undefined = roots[0]
    while (key !== undefined) {
      chain.push(refs.get(key)!)
      key = children.get(key)?.values().next().value
    }
    if (chain.length !== present.length)
      throw new InvalidInputError('lineage', '완전한 단일 정정 사슬이 필요합니다.')
  }
  const head = chain.at(-1) ?? null,
    terminal = head ? records.get(keyOf(head))! : null
  const state = blocked
    ? 'conflicted'
    : missing.length
      ? 'pending'
      : terminal?.operation === 'cancel'
        ? 'cancelled'
        : 'current'
  return {
    ...scope,
    sourceId,
    anchor: refOf(anchor),
    state,
    current: state === 'current' ? terminal : null,
    head,
    chain,
    revisions: present.map((key) => records.get(key)!),
    missingParents: missing.map((key) => refs.get(key)!),
    issues,
    syntheticDependency: present.some((key) => records.get(key)!.syntheticDependency),
  }
}

/** 고정 평가의 값을 바꾸지 않고 그 입력 개정의 현재 사용 상태만 설명합니다. */
export function decisionFactChangeFrom(
  fixed: EnterpriseScope &
    DecisionFactIdentity & { readonly sourceId: string; readonly payloadHash: string },
  lineage: DecisionFactLineage,
): 'unchanged' | 'replaced' | 'withdrawn' | 'unresolved' | 'conflicted' {
  assertSameEnterpriseScope(fixed, lineage)
  const record = lineage.revisions.find((v) => keyOf(v) === keyOf(fixed))
  if (fixed.sourceId !== lineage.sourceId || !record || record.payloadHash !== fixed.payloadHash)
    throw new InvalidInputError('fixed', '고정한 원천 개정과 hash가 조회 사슬에 있어야 합니다.')
  if (lineage.state === 'pending') return 'unresolved'
  if (lineage.state === 'conflicted') return 'conflicted'
  if (lineage.state === 'cancelled') return 'withdrawn'
  return lineage.current && keyOf(lineage.current) === keyOf(fixed) ? 'unchanged' : 'replaced'
}
