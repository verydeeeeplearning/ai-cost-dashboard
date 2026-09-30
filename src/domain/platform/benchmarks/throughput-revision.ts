import type { ReferenceScope } from '@/domain/platform/catalog/price-revision'
import type { ValidationIssue } from '@/domain/platform/publication/price-changes'
import { Decimal } from '@/domain/value-objects/decimal'
import { createThroughputCurve } from '@/domain/value-objects/throughput-curve'
import { benchmarkGroupId, type BenchmarkGroupKey } from './benchmark-group'

/** 성능 항목의 논리 키 접두어다. 가격 항목의 논리 키(채널:모델:과금 항목)와 겹치지 않는다. */
export const THROUGHPUT_KEY_PREFIX = 'benchmark:'

export function isThroughputKey(logicalKey: string): boolean {
  return logicalKey.startsWith(THROUGHPUT_KEY_PREFIX)
}

export interface ThroughputPointValue {
  /** 평균 사용자당 초당 토큰(mean_intvty)이다. */
  readonly interactivity: string
  /** 입력·출력을 합한 물리 GPU 1개의 초당 토큰(tput_per_gpu)이다. */
  readonly throughput: string
  readonly concurrency: number
  readonly runUrl?: string
}

/** throughput 항목의 값이다(payloadVersion 1). 원본 초당 측정값만 기록하고, 월 환산은 선택할 때 계산한다. */
export interface ThroughputCurveValue extends BenchmarkGroupKey {
  readonly payloadVersion: 1
  readonly curveId: string
  readonly metrics: {
    readonly interactivity: 'mean_intvty'
    readonly throughput: 'tput_per_gpu'
    readonly unit: 'tokens_per_second_per_gpu'
  }
  readonly selectionRule: string
  readonly points: readonly ThroughputPointValue[]
  readonly sourceRowCount: number
  readonly dominatedCount: number
  readonly reducedCount: number
  readonly runUrl?: string
  readonly image?: string
  readonly evidenceIds: readonly string[]
}

/** 발행한 throughput 개정이다. */
export interface ThroughputRevision extends ThroughputCurveValue {
  readonly id: string
  readonly scope: ReferenceScope
  readonly logicalKey: string
  readonly contentHash: string
}

/** 후보로 성능 곡선을 추가하거나 바꾼다. 성능 곡선은 수동 보정을 지원하지 않는다. */
export interface ThroughputUpsert {
  readonly action: 'upsert_throughput'
  readonly logicalKey: string
  readonly candidateId: string
  readonly reason: string | null
  readonly curve: ThroughputCurveValue
}

/** 성능 항목의 제외다. 가격 제외와 같은 형식이며, 논리 키의 접두어로 구분한다. */
export interface ThroughputRemoval {
  readonly action: 'remove'
  readonly logicalKey: string
  readonly reason: string
}

export type ThroughputChange = ThroughputUpsert | ThroughputRemoval

/** 변경 전후 곡선의 요약이다. */
export interface ThroughputSummary {
  readonly points: number
  /** 측정한 최대 응답 속도다. 이보다 빠른 목표는 측정 범위 밖이다. */
  readonly maxInteractivity: string
}

export interface ThroughputChangeItem {
  readonly logicalKey: string
  readonly action: 'added' | 'changed' | 'removed' | 'unchanged'
  readonly before: ThroughputSummary | null
  readonly after: ThroughputSummary | null
}

export interface ThroughputValidation {
  readonly issues: readonly ValidationIssue[]
  readonly items: readonly ThroughputChangeItem[]
  readonly counts: {
    readonly added: number
    readonly changed: number
    readonly removed: number
    readonly unchanged: number
  }
}

/** 개정에서 변경할 수 있는 값만 꺼낸다. */
export function throughputValueOf(revision: ThroughputRevision): ThroughputCurveValue {
  return {
    payloadVersion: revision.payloadVersion,
    curveId: revision.curveId,
    model: revision.model,
    hardwareId: revision.hardwareId,
    framework: revision.framework,
    precision: revision.precision,
    specDecoding: revision.specDecoding,
    disaggregated: revision.disaggregated,
    benchmarkType: revision.benchmarkType,
    isl: revision.isl,
    osl: revision.osl,
    date: revision.date,
    metrics: revision.metrics,
    selectionRule: revision.selectionRule,
    points: revision.points,
    sourceRowCount: revision.sourceRowCount,
    dominatedCount: revision.dominatedCount,
    reducedCount: revision.reducedCount,
    ...(revision.runUrl === undefined ? {} : { runUrl: revision.runUrl }),
    ...(revision.image === undefined ? {} : { image: revision.image }),
    evidenceIds: revision.evidenceIds,
  }
}

function summaryOf(value: ThroughputCurveValue): ThroughputSummary {
  return {
    points: value.points.length,
    maxInteractivity: value.points.at(-1)?.interactivity ?? '0',
  }
}

/** 속성 순서와 관계없이 같은 값이면 같은 문자열을 만든다. */
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  if (value !== null && typeof value === 'object')
    return `{${Object.keys(value)
      .sort()
      .filter((key) => (value as Record<string, unknown>)[key] !== undefined)
      .map((key) => `${JSON.stringify(key)}:${stableJson((value as Record<string, unknown>)[key])}`)
      .join(',')}}`
  return JSON.stringify(value)
}

/** 원문 근거를 제외한 곡선 내용이다. 같은 곡선을 새 원문에서 다시 확인한 후보는 변경 없음이다. */
const curveContentOf = (value: ThroughputCurveValue) =>
  stableJson({ ...value, evidenceIds: undefined })

/** 곡선 ID가 조건과 논리 키에 맞는지 확인한다. */
function keyMatches(logicalKey: string, value: ThroughputCurveValue): boolean {
  const { model, hardwareId, framework, precision, specDecoding, disaggregated } = value
  const { benchmarkType, isl, osl, date } = value
  const id = benchmarkGroupId({
    model,
    hardwareId,
    framework,
    precision,
    specDecoding,
    disaggregated,
    benchmarkType,
    isl,
    osl,
    date,
  })
  return value.curveId === id && logicalKey === `${THROUGHPUT_KEY_PREFIX}${id}`
}

/** 측정점이 기존 처리량 곡선 규칙(양수, 응답 속도 오름차순, 처리량 비증가)을 통과하는지 확인한다. */
function curveValid(value: ThroughputCurveValue): boolean {
  try {
    createThroughputCurve(
      value.points.map((point) => ({
        interactivity: Decimal.parse(point.interactivity),
        throughput: Decimal.parse(point.throughput),
      })),
    )
    return true
  } catch {
    return false
  }
}

/**
 * 성능 곡선 변경을 검증한다. 근거 누락, 곡선 ID와 조건·논리 키의 불일치, 곡선 규칙 위반, 같은 키의 중복 변경,
 * 없는 항목의 제외는 발행을 막는다. 새 곡선, 같은 조건의 값 변경, 제외는 승인할 때 확인할 경고다.
 */
export function validateThroughputChanges(input: {
  readonly base: readonly ThroughputRevision[]
  readonly changes: readonly ThroughputChange[]
}): ThroughputValidation {
  const issues: ValidationIssue[] = []
  const items: ThroughputChangeItem[] = []
  const counts = { added: 0, changed: 0, removed: 0, unchanged: 0 }
  const block = (code: string, logicalKey: string) =>
    issues.push({ code, severity: 'blocking', logicalKey })
  const warn = (code: string, logicalKey: string) =>
    issues.push({ code, severity: 'warning', logicalKey })
  const baseByKey = new Map(input.base.map((revision) => [revision.logicalKey, revision]))
  const seen = new Set<string>()

  for (const change of input.changes) {
    const key = change.logicalKey
    if (seen.has(key)) {
      block('CHANGE_DUPLICATE', key)
      continue
    }
    seen.add(key)
    const before = baseByKey.get(key)
    if (change.action === 'remove') {
      if (before === undefined) {
        block('REMOVE_TARGET_MISSING', key)
        continue
      }
      warn('THROUGHPUT_REMOVED', key)
      counts.removed += 1
      items.push({ logicalKey: key, action: 'removed', before: summaryOf(before), after: null })
      continue
    }
    const value = change.curve
    if (
      before !== undefined &&
      curveContentOf(throughputValueOf(before)) === curveContentOf(value)
    ) {
      counts.unchanged += 1
      items.push({
        logicalKey: key,
        action: 'unchanged',
        before: summaryOf(value),
        after: summaryOf(value),
      })
      continue
    }
    if (value.evidenceIds.length === 0) block('EVIDENCE_MISSING', key)
    if (!keyMatches(key, value)) block('THROUGHPUT_KEY_MISMATCH', key)
    if (!curveValid(value)) block('THROUGHPUT_CURVE_INVALID', key)
    if (before === undefined) {
      warn('NEW_THROUGHPUT_ITEM', key)
      counts.added += 1
    } else {
      warn('THROUGHPUT_CHANGED', key)
      counts.changed += 1
    }
    items.push({
      logicalKey: key,
      action: before === undefined ? 'added' : 'changed',
      before: before === undefined ? null : summaryOf(before),
      after: summaryOf(value),
    })
  }
  return { issues, items, counts }
}

/** 적용 결과의 항목이다. kept는 바꾸지 않은 기존 항목이다. */
export interface AppliedThroughputItem {
  readonly logicalKey: string
  readonly kind: 'kept' | 'changed' | 'added'
  readonly value: ThroughputCurveValue
  readonly baseRevisionId: string | null
  readonly candidateId: string | null
}

/** 기존 곡선에 변경을 적용한 다음 버전의 곡선 목록이다. 기존 순서를 유지하고, 새 곡선은 뒤에 추가한다. */
export function applyThroughputChanges(
  base: readonly ThroughputRevision[],
  changes: readonly ThroughputChange[],
): AppliedThroughputItem[] {
  const byKey = new Map(changes.map((change) => [change.logicalKey, change]))
  const result: AppliedThroughputItem[] = []
  for (const revision of base) {
    const change = byKey.get(revision.logicalKey)
    if (change?.action === 'remove') continue
    result.push(
      change === undefined
        ? {
            logicalKey: revision.logicalKey,
            kind: 'kept',
            value: throughputValueOf(revision),
            baseRevisionId: revision.id,
            candidateId: null,
          }
        : {
            logicalKey: revision.logicalKey,
            kind: 'changed',
            value: change.curve,
            baseRevisionId: revision.id,
            candidateId: change.candidateId,
          },
    )
  }
  const baseKeys = new Set(base.map((revision) => revision.logicalKey))
  for (const change of byKey.values())
    if (change.action === 'upsert_throughput' && !baseKeys.has(change.logicalKey))
      result.push({
        logicalKey: change.logicalKey,
        kind: 'added',
        value: change.curve,
        baseRevisionId: null,
        candidateId: change.candidateId,
      })
  return result
}
