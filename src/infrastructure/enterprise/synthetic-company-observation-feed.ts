import 'server-only'
import { createHash } from 'node:crypto'
import type { Clock } from '@/application/ports/clock'
import type { EnterpriseScope, EnterprisePeriod } from '@/domain/enterprise/context'
import {
  assertEnterprisePeriod,
  assertEnterpriseUuid,
  assertEnterpriseScope,
} from '@/domain/enterprise/context'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { assertSameEnterpriseScope } from '@/domain/enterprise/context'
import { InvalidInputError } from '@/domain/errors/domain-error'
import { DECISION_FACT_KINDS, type DecisionFact } from '@/domain/enterprise/decision-fact'
import type { DecisionFactFeed } from '@/application/enterprise/ports/decision-fact-feed'
import {
  decisionFactHash,
  parseDecisionFact,
} from '@/infrastructure/persistence/decision-fact-schema'
import {
  createSyntheticDecisionFeeds,
  SYNTHETIC_DECISION_COVERAGE_GENERATOR_VERSION,
} from './synthetic-decision-fact-feed'

export const SYNTHETIC_COMPANY_OBSERVATION_GENERATOR_VERSION = 'commerce-decision-facts/3'
export function syntheticCompanyObservationSourceId(
  scope: EnterpriseScope,
  pin: { serviceId: string; period: EnterprisePeriod },
) {
  assertEnterpriseScope(scope)
  assertEnterpriseUuid(pin.serviceId, 'serviceId')
  assertEnterprisePeriod(pin.period)
  return `synthetic-company-v3-${createHash('sha256')
    .update(
      canonicalJson({
        generatorVersion: SYNTHETIC_COMPANY_OBSERVATION_GENERATOR_VERSION,
        organizationId: scope.organizationId,
        dataMode: scope.dataMode,
        serviceId: pin.serviceId,
        period: {
          ...pin.period,
          start: new Date(pin.period.start).toISOString(),
          end: new Date(pin.period.end).toISOString(),
        },
      }),
    )
    .digest('hex')
    .slice(0, 32)}:integrated`
}
const shifted = (value: string) => new Date(Date.parse(value) + 9 * 3600000).toISOString()
/** v1/v2를 보존하고 새 회사 정책으로 별도 합성 사건을 생성합니다. */
export async function createSyntheticCompanyObservationFeed(
  scope: EnterpriseScope,
  clock: Clock,
  pin: { serviceId: string; period: EnterprisePeriod },
): Promise<DecisionFactFeed> {
  const sourceId = syntheticCompanyObservationSourceId(scope, pin)
  const base = await createSyntheticDecisionFeeds({
    scope,
    seed: 'server-decision-demo/1',
    profile: 'integrated',
    clock: { now: () => '2027-07-01T00:00:00.000Z' },
    publicReader: { readFixed: async () => null },
    publicRequests: [],
    generatorVersion: SYNTHETIC_DECISION_COVERAGE_GENERATOR_VERSION,
  })
  const original = base.feeds[0]!,
    descriptor = await original.describe(scope)
  const batch = await original.readBatch({
    scope,
    sourceId: descriptor.source.id,
    through: '2027-07-01T00:00:00.000Z',
    limit: 500,
    cursor: null,
  })
  if (batch.hasMore)
    throw new InvalidInputError('source', '고정 회사 원천의 생성 범위를 확인해야 합니다.')
  const records: DecisionFact[] = []
  const append = (fact: DecisionFact) =>
    records.push(parseDecisionFact({ ...fact, payloadHash: decisionFactHash(fact) }))
  for (const source of batch.records) {
    if (
      source.kind === 'execution' ||
      (source.kind === 'billing' &&
        (source.operation !== 'upsert' || source.sourceRecordKey.endsWith(':confirmed')))
    )
      continue
    const period = {
      ...source.effectivePeriod,
      start: shifted(source.effectivePeriod.start),
      end: shifted(source.effectivePeriod.end),
    }
    if (
      Date.parse(period.end) <= Date.parse(pin.period.start) ||
      Date.parse(period.start) >= Date.parse(pin.period.end)
    )
      continue
    let fact: DecisionFact = {
      ...source,
      sourceId: sourceId,
      effectivePeriod: period,
      eventTime: shifted(source.eventTime),
      observedAt: shifted(source.observedAt),
      provenanceRefs: source.provenanceRefs.map((ref) => ({
        ...ref,
        sourceId: sourceId,
      })),
    }
    if (fact.kind === 'billing')
      fact = {
        ...fact,
        data: {
          ...fact.data,
          amount: '900000',
          currency: 'KRW',
          estimated: false,
          paidAt: new Date(Date.parse(period.end) - 1).toISOString(),
          ...(fact.data.coverage
            ? {
                coverage: {
                  ...fact.data.coverage,
                  usage: {
                    ...fact.data.coverage.usage,
                    sourceId: sourceId,
                  },
                },
              }
            : {}),
        },
      }
    if (fact.kind === 'outcome' && fact.serviceKey === 'customer-support') {
      fact = {
        ...fact,
        completeness: 'complete',
        missingFields: [],
        data: {
          ...fact.data,
          definitionKey: 'customer-support-company-cohort/v3',
          populationId: 'customer-support-company-1000/v3',
          completedCount: '1000',
          populationCount: '1000',
          eligibleCount: '1000',
          missingCount: '0',
          qualityPassedCount: '950',
          sloPassedCount: '970',
          jointPassedCount: '930',
          jointBasis: 'direct_joint',
          sampleMethod: 'full_population',
        },
      }
      append({
        ...fact,
        sourceRecordKey: `${fact.sourceRecordKey}:company-execution`,
        kind: 'execution',
        eventTime: period.start,
        observedAt: new Date(Date.parse(period.start) + 86400000).toISOString(),
        data: {
          executionKey: 'synthetic-cs-rollout',
          decisionExternalKey: 'synthetic-cs-configuration-review',
          configurationKey: 'synthetic-api-small',
          state: 'applied',
          appliedAt: period.start,
          coverage: '1',
        },
      })
    }
    if (fact.kind === 'labor' && fact.serviceKey === 'customer-support')
      fact = {
        ...fact,
        completeness: 'complete',
        missingFields: [],
        data: { roleKey: 'support-reviewer', minutes: '9000', basis: 'recorded' },
      }
    append(fact)
  }
  for (let i = 0; i < records.length; i++) {
    const fact = records[i]!
    if (fact.kind !== 'billing' || !fact.data.coverage) continue
    const pin = fact.data.coverage.usage
    const usage = records.find(
      (row) =>
        row.kind === 'usage' &&
        row.sourceRecordKey === pin.sourceRecordKey &&
        row.sourceRevision === pin.sourceRevision,
    )
    if (!usage) throw new InvalidInputError('source', '같은 회사의 고정 사용량 참조가 필요합니다.')
    const updated: DecisionFact = {
      ...fact,
      data: {
        ...fact.data,
        coverage: {
          ...fact.data.coverage,
          usage: { ...pin, sourceId: usage.sourceId, payloadHash: usage.payloadHash },
        },
      },
    }
    records[i] = parseDecisionFact({ ...updated, payloadHash: decisionFactHash(updated) })
  }
  records.sort(
    (a, b) =>
      Date.parse(a.observedAt) - Date.parse(b.observedAt) ||
      a.sourceRecordKey.localeCompare(b.sourceRecordKey),
  )
  return {
    adapterKind: 'synthetic',
    async describe(requested) {
      assertSameEnterpriseScope(scope, requested)
      return {
        source: {
          id: sourceId,
          connectionId: sourceId,
          factKinds: [...DECISION_FACT_KINDS],
        },
        connection: {
          id: sourceId,
          adapterKind: 'synthetic',
          availability: 'available',
          effort: null,
        },
      }
    },
    async readBatch(request) {
      assertSameEnterpriseScope(scope, request.scope)
      const previous =
        request.cursor === null ? -1 : records.findIndex((f) => f.payloadHash === request.cursor)
      if (
        request.sourceId !== sourceId ||
        !Number.isInteger(request.limit) ||
        request.limit < 1 ||
        request.limit > 500 ||
        !Number.isFinite(Date.parse(request.through)) ||
        Date.parse(request.through) > Date.parse(clock.now()) ||
        (request.cursor !== null && previous < 0) ||
        (previous >= 0 && Date.parse(records[previous]!.observedAt) > Date.parse(request.through))
      )
        throw new InvalidInputError(
          'source',
          '같은 회사 원천·시각·cursor·페이지 범위가 필요합니다.',
        )
      const available = records
          .slice(previous + 1)
          .filter((f) => Date.parse(f.observedAt) <= Date.parse(request.through)),
        rows = available.slice(0, request.limit),
        last = rows.at(-1) ?? records[previous]
      return structuredClone({
        format: 'ai-cost-dashboard/decision-fact-batch',
        version: 1,
        scope,
        sourceId: sourceId,
        cursor: request.cursor,
        nextCursor: last?.payloadHash ?? null,
        watermark: last?.observedAt ?? null,
        dataThrough: last
          ? new Date(
              Math.max(
                ...records.slice(0, records.indexOf(last) + 1).map((f) => Date.parse(f.eventTime)),
              ),
            ).toISOString()
          : null,
        records: rows,
        hasMore: available.length > rows.length,
      })
    },
  }
}
