import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { DecisionFact } from '@/domain/enterprise/decision-fact'
import { ORG_ID } from './platform-db'

export const factScope = { organizationId: ORG_ID, dataMode: 'demo' as const }

/** 기대 금액은 계산하지 않고 원천 개정의 고정 입력만 만듭니다. */
export function makeDecisionFact(overrides: Partial<DecisionFact> = {}): DecisionFact {
  const value = {
    ...factScope,
    schemaVersion: 1,
    sourceId: 'synthetic-lineage',
    sourceRecordKey: 'usage-1',
    sourceRevision: '1',
    serviceKey: 'support',
    eventTime: '2026-10-01T00:00:00.000Z',
    observedAt: '2026-10-02T00:00:00.000Z',
    effectivePeriod: {
      start: '2026-09-01T00:00:00.000Z',
      end: '2026-10-01T00:00:00.000Z',
      timeZone: 'Asia/Seoul',
    },
    operation: 'upsert',
    supersedes: null,
    sourceKind: 'synthetic_fixture',
    syntheticDependency: true,
    completeness: 'complete',
    missingFields: [],
    provenanceRefs: [],
    kind: 'usage',
    data: {
      providerKey: 'synthetic',
      modelKey: 'synthetic',
      quantity: '100',
      unit: 'request',
      inputTokens: null,
      outputTokens: null,
      cachedTokens: null,
    },
    ...overrides,
  } as DecisionFact
  const { payloadHash: omitted, ...body } = value
  void omitted
  return { ...value, payloadHash: createHash('sha256').update(canonicalJson(body)).digest('hex') }
}

export function correctDecisionFact(
  parent: DecisionFact,
  revision: string,
  overrides: Partial<DecisionFact> = {},
) {
  return makeDecisionFact({
    ...parent,
    sourceRevision: revision,
    operation: 'correct',
    supersedes: { sourceRecordKey: parent.sourceRecordKey, sourceRevision: parent.sourceRevision },
    ...overrides,
  } as DecisionFact)
}
