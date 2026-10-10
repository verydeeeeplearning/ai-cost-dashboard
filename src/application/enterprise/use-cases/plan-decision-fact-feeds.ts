import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import { assertEnterpriseText } from '@/domain/enterprise/business-service'
import {
  assertEnterpriseScope,
  assertSameEnterpriseScope,
  parseEnterpriseDecimal,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import { DECISION_FACT_KINDS, type DecisionFactKind } from '@/domain/enterprise/decision-fact'
import { compareText, canonicalJson } from '@/application/mappers/canonical-json'
import type { DecisionFeedCatalog } from '../dtos/decision-fact-feed'
import type { DecisionFactFeed } from '../ports/decision-fact-feed'

export async function describeDecisionFactFeeds(
  scope: EnterpriseScope,
  feeds: readonly DecisionFactFeed[],
): Promise<DecisionFeedCatalog> {
  const fixedScope = { ...scope }
  assertEnterpriseScope(fixedScope)
  if (feeds.length > 128 || feeds.some((feed) => feed.adapterKind !== 'synthetic'))
    throw new InvalidInputError('adapterKind', '실제 고객 연결은 보류 중입니다.')
  const descriptions = await Promise.all(feeds.map((feed) => feed.describe({ ...fixedScope })))
  const connections = new Map<string, DecisionFeedCatalog['connections'][number]>()
  for (const item of descriptions) {
    if (item.source.connectionId !== item.connection.id)
      throw new InvalidInputError('source', '원천과 물리 연결의 식별자가 다릅니다.')
    if (item.connection.adapterKind !== 'synthetic')
      throw new InvalidInputError('adapterKind', '실제 고객 연결은 보류 중입니다.')
    const previous = connections.get(item.connection.id)
    if (previous && canonicalJson(previous) !== canonicalJson(item.connection))
      throw new InvalidInputError('connection', '같은 물리 연결의 공수·상태 계약이 다릅니다.')
    connections.set(item.connection.id, item.connection)
  }
  return {
    scope: fixedScope,
    connections: [...connections.values()].toSorted((a, b) => compareText(a.id, b.id)),
    sources: descriptions.map((d) => d.source).toSorted((a, b) => compareText(a.id, b.id)),
  }
}

export const DECISION_FEED_REQUIREMENTS = {
  cost_review: ['usage', 'billing'],
  quality_review: ['usage', 'billing', 'outcome'],
  contract_review: ['usage', 'billing', 'contract'],
  portfolio_review: ['usage', 'billing', 'resource', 'budget'],
  follow_up: ['billing', 'outcome', 'execution'],
  commercial_review: ['usage', 'billing', 'revenue'],
} as const satisfies Readonly<Record<string, readonly DecisionFactKind[]>>

interface Choice {
  readonly ids: readonly string[]
  readonly hours: Decimal
  readonly unpriced: number
}
const preferred = (a: Choice, b: Choice) =>
  a.unpriced - b.unpriced ||
  a.hours.compare(b.hours) ||
  a.ids.length - b.ids.length ||
  compareText(a.ids.join('\0'), b.ids.join('\0'))

/** 사실의 확보 범위를 계획합니다. 원천 존재만으로 품질 통과·실제 비용·승인을 확정하지 않습니다. */
export function planDecisionFactFeeds(
  scope: EnterpriseScope,
  catalog: DecisionFeedCatalog,
  purpose: keyof typeof DECISION_FEED_REQUIREMENTS,
  horizonMonths = 12,
) {
  assertSameEnterpriseScope(scope, catalog.scope)
  if (
    !Object.hasOwn(DECISION_FEED_REQUIREMENTS, purpose) ||
    !Number.isInteger(horizonMonths) ||
    horizonMonths < 1 ||
    horizonMonths > 36 ||
    catalog.connections.length > 32 ||
    catalog.sources.length > 128
  )
    throw new InvalidInputError(
      'catalog',
      '지원하는 목적·비교 기간·등록 원천 범위를 확인해야 합니다.',
    )
  const required: readonly DecisionFactKind[] = DECISION_FEED_REQUIREMENTS[purpose]
  const ids = new Set<string>()
  const costs = new Map<string, Decimal | null>()
  for (const connection of catalog.connections) {
    assertEnterpriseText(connection.id, 'connectionId', 200)
    if (
      ids.has(connection.id) ||
      !['synthetic', 'customer'].includes(connection.adapterKind) ||
      !['available', 'unavailable', 'held'].includes(connection.availability)
    )
      throw new InvalidInputError('connection', '중복되지 않는 연결과 상태가 필요합니다.')
    ids.add(connection.id)
    let hours: Decimal | null = null
    if (connection.effort !== null) {
      const values = [
        connection.effort.setupHours,
        connection.effort.customerPreparationHours,
        connection.effort.monthlyMaintenanceHours,
      ].map((v) => parseEnterpriseDecimal(v, 'effort'))
      if (values.some((v) => v.isNegative()))
        throw new InvalidInputError('effort', '연동 공수는0 이상이어야 합니다.')
      hours = values[0]!.plus(values[1]!).plus(values[2]!.times(Decimal.fromInteger(horizonMonths)))
    }
    costs.set(connection.id, hours)
  }
  const sourceIds = new Set<string>()
  for (const source of catalog.sources) {
    assertEnterpriseText(source.id, 'sourceId', 200)
    if (
      sourceIds.has(source.id) ||
      !ids.has(source.connectionId) ||
      source.factKinds.length === 0 ||
      new Set(source.factKinds).size !== source.factKinds.length ||
      source.factKinds.some((kind) => !DECISION_FACT_KINDS.includes(kind))
    )
      throw new InvalidInputError(
        'source',
        '등록 연결과 중복 없는 자료군을 가진 원천이 필요합니다.',
      )
    sourceIds.add(source.id)
  }
  const connections = catalog.connections
    .filter((v) => v.adapterKind === 'synthetic' && v.availability === 'available')
    .toSorted((a, b) => compareText(a.id, b.id))
  let target = 0
  const choices = new Map<number, Choice>([[0, { ids: [], hours: Decimal.ZERO, unpriced: 0 }]])
  const unpricedConnectionIds: string[] = []
  for (const connection of connections) {
    const offered = new Set(
      catalog.sources.filter((v) => v.connectionId === connection.id).flatMap((v) => v.factKinds),
    )
    const mask = required.reduce(
      (bits, kind, index) => (offered.has(kind) ? bits | (1 << index) : bits),
      0,
    )
    if (mask === 0) continue
    target |= mask
    const cost = costs.get(connection.id)!
    if (cost === null) unpricedConnectionIds.push(connection.id)
    for (const [covered, previous] of [...choices]) {
      const next: Choice = {
        ids: [...previous.ids, connection.id],
        hours: previous.hours.plus(cost ?? Decimal.ZERO),
        unpriced: previous.unpriced + (cost === null ? 1 : 0),
      }
      const combined = covered | mask,
        current = choices.get(combined)
      if (!current || preferred(next, current) < 0) choices.set(combined, next)
    }
  }
  const selected = choices.get(target)!
  const bindings: Partial<Record<DecisionFactKind, string>> = {}
  for (const kind of required) {
    const source = catalog.sources
      .filter((v) => selected.ids.includes(v.connectionId) && v.factKinds.includes(kind))
      .toSorted((a, b) => compareText(a.id, b.id))[0]
    if (source) bindings[kind] = source.id
  }
  return {
    purpose,
    horizonMonths,
    connectionIds: selected.ids,
    bindings,
    missingFactKinds: required.filter((kind) => bindings[kind] === undefined),
    totalEstimatedHours: selected.unpriced > 0 ? null : selected.hours.toString(),
    effortComparison: unpricedConnectionIds.length
      ? ('incomplete' as const)
      : ('estimated' as const),
    unpricedConnectionIds,
    customerConnectionsEnabled: false as const,
    publicEstimateInputs: [
      'gpu_hardware',
      'gpu_rental',
      'korean_electricity',
      'labor_statistics',
      'fx',
      'macro',
    ] as const,
    availableAnalyses: [
      ...(bindings.usage ? ['cost_estimate'] : []),
      ...(bindings.usage && bindings.billing ? ['cost_comparison'] : []),
      ...(bindings.outcome ? ['quality_review'] : []),
    ],
  }
}
