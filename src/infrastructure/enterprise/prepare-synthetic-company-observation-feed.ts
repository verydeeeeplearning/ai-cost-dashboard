import 'server-only'
import type { ObservationDependencies } from '@/application/enterprise/use-cases/observations'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import type { SyntheticCompanySelection } from '@/application/enterprise/dtos/synthetic-company-settings'
import type { ObservationTransactionalPorts } from '@/application/enterprise/ports/observation-unit-of-work'
import { IngestDecisionFacts } from '@/application/enterprise/use-cases/ingest-decision-facts'
import { DecisionFeedMappings } from '@/application/enterprise/use-cases/decision-feed-mappings'
import { parseDecisionFact } from '@/infrastructure/persistence/decision-fact-schema'
import { normalizeDecisionFeedMappingFields } from '@/infrastructure/persistence/decision-feed-mapping-schema'
import {
  createSyntheticCompanyObservationFeed,
  syntheticCompanyObservationSourceId,
} from './synthetic-company-observation-feed'
import {
  createSyntheticDecisionFeeds,
  SYNTHETIC_DECISION_GENERATOR_VERSION,
  SYNTHETIC_DECISION_COVERAGE_GENERATOR_VERSION,
} from './synthetic-decision-fact-feed'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { enterpriseRevisionHash } from '@/application/enterprise/revision-hash'

/** 명시 prepare의 부모 transaction에서만 새 회사 원천과 service mapping을 저장합니다. */
export async function prepareSyntheticCompanyObservationFeed(
  d: ObservationDependencies,
  c: RequestContext,
  selection: SyntheticCompanySelection,
  tx: ObservationTransactionalPorts,
) {
  const record = await tx.evaluations.getDecisionRecord(selection, selection.decisionRecordId),
    revision = record ? await tx.cases.getRevision(selection, record.caseRevisionId) : null
  const target = revision?.targets.length === 1 ? revision.targets[0] : null
  if (!revision || target?.type !== 'service') throw new PlatformError('NOT_FOUND')
  const scope = { organizationId: selection.organizationId, dataMode: selection.dataMode },
    clock = { now: () => c.now.toISOString() }
  const pin = { serviceId: target.serviceId, period: revision.period },
    sourceId = syntheticCompanyObservationSourceId(scope, pin)
  const commandId = async (label: string) => {
    const h = await d.hasher.sha256Hex(
      canonicalJson({ scope, sourceId, caseRevisionId: revision.id, label }),
    )
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
  }
  const unitOfWork = {
    readSnapshot: async <T>(work: (ports: ObservationTransactionalPorts) => Promise<T>) => work(tx),
    writeSnapshot: async <T>(work: (ports: ObservationTransactionalPorts) => Promise<T>) =>
      work(tx),
    run: async <T>(work: (ports: ObservationTransactionalPorts) => Promise<T>) => work(tx),
  }
  if (!tx.feedMappings) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
  const active = await tx.feedMappings.listCurrentForService(scope, target.serviceId, 65)
  if (active.length === 65) throw new PlatformError('VALIDATION_BLOCKED')
  const known = new Set<string>()
  for (const generatorVersion of [
    SYNTHETIC_DECISION_GENERATOR_VERSION,
    SYNTHETIC_DECISION_COVERAGE_GENERATOR_VERSION,
  ] as const) {
    const legacy = await createSyntheticDecisionFeeds({
      scope,
      seed: 'server-decision-demo/1',
      profile: 'integrated',
      clock,
      publicReader: { readFixed: async () => null },
      publicRequests: [],
      generatorVersion,
    })
    known.add((await legacy.feeds[0]!.describe(scope)).source.id)
  }
  const retire = active.filter(
    (m) =>
      m.sourceId !== sourceId &&
      ['support', 'customer-support'].includes(m.serviceKey) &&
      m.segments.some(
        (segment) =>
          Date.parse(segment.period.start) < Date.parse(revision.period.end) &&
          Date.parse(segment.period.end) > Date.parse(revision.period.start),
      ),
  )
  for (const mapping of retire) {
    const expected = {
      ...mapping,
      sourceId: mapping.sourceId,
      serviceKey: 'customer-support',
      reason: '합성 상담 지원 비용 전체 연결',
      syntheticDependency: true,
      segments: [
        {
          period: revision.period,
          moneyMinorUnit: '1',
          quantityMinorUnit: '1',
          recipients: [
            {
              serviceId: target.serviceId,
              serviceRevisionId: target.serviceRevisionId,
              share: '1',
            },
          ],
        },
      ],
    }
    if (
      !known.has(mapping.sourceId) ||
      mapping.revisionNo !== 1 ||
      mapping.parentRevisionId !== null ||
      canonicalJson(mapping.segments) !== canonicalJson(expected.segments) ||
      mapping.payloadHash !== (await enterpriseRevisionHash(expected, d.hasher))
    )
      throw new PlatformError(
        'VALIDATION_REQUIRED',
        'SYNTHETIC_COMPANY_MAPPING_TRANSITION_REVIEW_REQUIRED',
      )
  }
  const ingest = new IngestDecisionFacts({
    ...d,
    unitOfWork,
    clock,
    feed: await createSyntheticCompanyObservationFeed(scope, clock, pin),
    codec: { parse: parseDecisionFact },
    delay: {
      wait: async () => {
        throw new PlatformError('VALIDATION_BLOCKED')
      },
    },
  })
  for (let i = 0; i < 8; i++) {
    const result = await ingest.syncOnce(c, {
      scope,
      sourceId: sourceId,
      through: clock.now(),
      limit: 500,
    })
    if (result.receipt.status !== 'applied')
      throw new PlatformError(
        'VALIDATION_BLOCKED',
        result.receipt.rejectionCode ?? 'SYNTHETIC_COMPANY_SOURCE_REJECTED',
      )
    if (!result.receipt.hasMore) break
    if (i === 7) throw new PlatformError('VALIDATION_BLOCKED', 'SYNTHETIC_COMPANY_SOURCE_LIMIT')
  }
  const mapper = new DecisionFeedMappings({
    ...d,
    unitOfWork,
    clock,
    codec: { normalizeFields: normalizeDecisionFeedMappingFields },
  })
  for (const mapping of retire)
    await mapper.save(c, {
      scope,
      sourceId: mapping.sourceId,
      serviceKey: mapping.serviceKey,
      commandId: await commandId(`retire:${mapping.id}`),
      expectedRevisionId: mapping.id,
      expectedGeneration: mapping.revisionNo,
      fields: {
        reason: '명시 회사 profile2 prepare의 고정 원천 전환',
        syntheticDependency: true,
        segments: [],
      },
    })
  const previous = await tx.feedMappings.current(scope, sourceId, 'customer-support')
  if (
    previous?.segments.some(
      (s) =>
        s.period.start <= revision.period.start &&
        s.period.end >= revision.period.end &&
        s.period.timeZone === revision.period.timeZone &&
        s.recipients.length === 1 &&
        s.recipients[0]?.serviceId === target.serviceId &&
        s.recipients[0].serviceRevisionId === target.serviceRevisionId &&
        s.recipients[0].share === '1',
    )
  )
    return
  if (
    previous &&
    previous.segments.some(
      (s) =>
        s.recipients.some((r) => r.serviceId !== target.serviceId) ||
        (Date.parse(s.period.start) < Date.parse(revision.period.end) &&
          Date.parse(s.period.end) > Date.parse(revision.period.start)),
    )
  )
    throw new PlatformError('REVISION_CONFLICT')
  await new DecisionFeedMappings({
    ...d,
    unitOfWork,
    clock,
    codec: { normalizeFields: normalizeDecisionFeedMappingFields },
  }).save(c, {
    scope,
    sourceId: sourceId,
    serviceKey: 'customer-support',
    commandId: await commandId('adopt'),
    expectedRevisionId: previous?.id ?? null,
    expectedGeneration: previous?.revisionNo ?? 0,
    fields: {
      reason: '새 합성 회사 v3의 명시 상담 cohort와 현재 고정 service 연결',
      syntheticDependency: true,
      segments: [
        ...(previous?.segments ?? []),
        {
          period: revision.period,
          moneyMinorUnit: '1',
          quantityMinorUnit: '1',
          recipients: [
            {
              serviceId: target.serviceId,
              serviceRevisionId: target.serviceRevisionId,
              share: '1',
            },
          ],
        },
      ],
    },
  })
}
