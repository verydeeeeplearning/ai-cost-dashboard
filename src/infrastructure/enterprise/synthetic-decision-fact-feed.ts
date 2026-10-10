import 'server-only'
import { createHash } from 'node:crypto'
import { compareText } from '@/application/mappers/canonical-json'
import type { Clock } from '@/application/ports/clock'
import type { DecisionFactFeed } from '@/application/enterprise/ports/decision-fact-feed'
import type {
  DecisionFeedConnection,
  DecisionFeedSource,
} from '@/application/enterprise/dtos/decision-fact-feed'
import type {
  EnterprisePublicEvidenceReader,
  EnterprisePublicReferenceRequest,
} from '@/application/enterprise/ports/public-evidence-reader'
import {
  assertEnterpriseScope,
  assertEnterpriseTimestamp,
  assertSameEnterpriseScope,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import {
  DECISION_FACT_KINDS,
  type DecisionFact,
  type DecisionFactEnvelope,
  type DecisionFactKind,
  type DecisionFactPayloads,
} from '@/domain/enterprise/decision-fact'
import { Decimal } from '@/domain/value-objects/decimal'
import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  decisionFactHash,
  decisionFactSchema,
} from '@/infrastructure/persistence/decision-fact-schema'

export const SYNTHETIC_DECISION_GENERATOR_VERSION = 'commerce-decision-facts/1'
export const SYNTHETIC_DECISION_COVERAGE_GENERATOR_VERSION = 'commerce-decision-facts/2'
const services = ['customer-support', 'policy-search', 'product-content'] as const
const hash = (value: string) => createHash('sha256').update(value).digest('hex')
const iso = (ms: number) => new Date(ms).toISOString()
const day = 86400000

class SyntheticDecisionFactFeed implements DecisionFactFeed {
  readonly adapterKind = 'synthetic' as const
  constructor(
    private readonly scope: EnterpriseScope,
    private readonly connection: DecisionFeedConnection,
    private readonly source: DecisionFeedSource,
    private readonly records: readonly DecisionFact[],
    private readonly clock: Clock,
  ) {
    this.scope = { ...scope }
  }
  async describe(scope: EnterpriseScope) {
    assertSameEnterpriseScope(this.scope, scope)
    return structuredClone({ connection: this.connection, source: this.source })
  }
  async readBatch(request: Parameters<DecisionFactFeed['readBatch']>[0]) {
    assertSameEnterpriseScope(this.scope, request.scope)
    assertEnterpriseTimestamp(request.through, 'through')
    const now = this.clock.now()
    assertEnterpriseTimestamp(now, 'clock')
    if (
      request.sourceId !== this.source.id ||
      !Number.isInteger(request.limit) ||
      request.limit < 1 ||
      request.limit > 500 ||
      Date.parse(request.through) > Date.parse(now)
    )
      throw new InvalidInputError(
        'request',
        '등록 원천·현재 관측 시각·페이지 크기를 확인해야 합니다.',
      )
    const previous =
      request.cursor === null ? -1 : this.records.findIndex((v) => v.payloadHash === request.cursor)
    if (
      (request.cursor !== null && previous === -1) ||
      (previous >= 0 &&
        Date.parse(this.records[previous]!.observedAt) > Date.parse(request.through))
    )
      throw new InvalidInputError('cursor', '같은 원천·범위·관측 시각의 cursor가 필요합니다.')
    const available = this.records
      .slice(previous + 1)
      .filter((v) => Date.parse(v.observedAt) <= Date.parse(request.through))
    const records = available.slice(0, request.limit)
    const last = records.at(-1) ?? this.records[previous]
    const lastIndex = last ? this.records.indexOf(last) : -1
    const dataThrough =
      lastIndex < 0
        ? null
        : iso(Math.max(...this.records.slice(0, lastIndex + 1).map((v) => Date.parse(v.eventTime))))
    return structuredClone({
      format: 'ai-cost-dashboard/decision-fact-batch' as const,
      version: 1 as const,
      scope: this.scope,
      sourceId: this.source.id,
      cursor: request.cursor,
      nextCursor: last?.payloadHash ?? null,
      watermark: last?.observedAt ?? null,
      dataThrough,
      records,
      hasMore: available.length > records.length,
    })
  }
}

export async function createSyntheticDecisionFeeds(input: {
  readonly scope: EnterpriseScope
  readonly seed: string
  readonly profile: 'integrated' | 'split'
  readonly clock: Clock
  readonly publicReader: EnterprisePublicEvidenceReader
  readonly publicRequests: readonly EnterprisePublicReferenceRequest[]
  readonly generatorVersion?:
    | typeof SYNTHETIC_DECISION_GENERATOR_VERSION
    | typeof SYNTHETIC_DECISION_COVERAGE_GENERATOR_VERSION
}) {
  assertEnterpriseScope(input.scope)
  if (
    input.seed.length < 1 ||
    input.seed.length > 200 ||
    !['integrated', 'split'].includes(input.profile) ||
    input.publicRequests.length > 32
  )
    throw new InvalidInputError('seed', '지원하는 seed와 원천 프로필이 필요합니다.')
  const generatorVersion = input.generatorVersion ?? SYNTHETIC_DECISION_GENERATOR_VERSION
  if (
    ![SYNTHETIC_DECISION_GENERATOR_VERSION, SYNTHETIC_DECISION_COVERAGE_GENERATOR_VERSION].includes(
      generatorVersion,
    )
  )
    throw new InvalidInputError('generatorVersion', '등록한 합성 생성기 버전이 필요합니다.')
  const withCoverage = generatorVersion === SYNTHETIC_DECISION_COVERAGE_GENERATOR_VERSION
  const namespace = `synthetic-commerce-${hash(`${generatorVersion}:${input.seed}`).slice(0, 16)}`
  const coreSource = `${namespace}:${input.profile === 'integrated' ? 'integrated' : 'finops'}`
  const outcomeSource = input.profile === 'integrated' ? coreSource : `${namespace}:outcomes`
  const sourceFor = (kind: DecisionFactKind) => (kind === 'outcome' ? outcomeSource : coreSource)
  const records: DecisionFact[] = []
  for (let month = 0; month < 12; month++) {
    const start = Date.UTC(2026, 3 + month, 1) - 9 * 3600000
    const end = Date.UTC(2026, 4 + month, 1) - 9 * 3600000
    const monthKey = iso(start + 9 * 3600000).slice(0, 7)
    for (const service of services) {
      const noise = parseInt(hash(`${input.seed}:${service}:${monthKey}`).slice(0, 6), 16)
      const quantity =
        (service === 'customer-support' ? 100000 : service === 'policy-search' ? 30000 : 12000) +
        month * 1500 +
        (noise % 1000)
      const keyFor = (kind: DecisionFactKind) => `${namespace}:${service}:${monthKey}:${kind}`
      const envelope = (
        kind: DecisionFactKind,
        missing: readonly string[] = [],
      ): DecisionFactEnvelope => ({
        ...input.scope,
        schemaVersion: 1,
        sourceId: sourceFor(kind),
        sourceRecordKey: keyFor(kind),
        sourceRevision: '1',
        serviceKey: service,
        eventTime: iso(end),
        observedAt: iso(end + day),
        effectivePeriod: { start: iso(start), end: iso(end), timeZone: 'Asia/Seoul' },
        operation: 'upsert',
        supersedes: null,
        sourceKind: 'synthetic_fixture',
        syntheticDependency: true,
        completeness: missing.length ? 'partial' : 'complete',
        missingFields: missing,
        provenanceRefs: ['billing', 'outcome', 'labor', 'revenue'].includes(kind)
          ? [{ sourceId: coreSource, sourceRecordKey: keyFor('usage'), sourceRevision: '1' }]
          : [],
        payloadHash: '0'.repeat(64),
      })
      const add = <Kind extends DecisionFactKind>(
        kind: Kind,
        data: DecisionFactPayloads[Kind],
        missing: readonly string[] = [],
      ) => {
        const normalized = decisionFactSchema.parse({ ...envelope(kind, missing), kind, data })
        const record = { ...normalized, payloadHash: decisionFactHash(normalized) }
        records.push(record)
        return record
      }
      const usage = add('usage', {
        providerKey: 'synthetic-api-provider',
        modelKey: 'synthetic-api-small',
        quantity: String(quantity),
        unit: 'request',
        inputTokens: String(quantity * 1200),
        outputTokens: String(quantity * 200),
        cachedTokens: String(quantity * 300),
      })
      const bill = add('billing', {
        economicEventKey: `${namespace}:cost:${service}:${monthKey}`,
        usageRecordKey: keyFor('usage'),
        amount: Decimal.fromInteger(quantity).times(Decimal.parse('70')).toString(),
        currency: 'KRW',
        recognitionBasis: 'period_cost',
        chargeType: 'usage',
        estimated: month === 5,
        paidAt: null,
        ...(withCoverage
          ? {
              coverage: {
                policy: 'uniform_quantity/1' as const,
                populationKey: keyFor('usage'),
                unit: 'request' as const,
                start: '0',
                end: String(quantity),
                moneyMinorUnit: '1',
                usage: {
                  sourceId: usage.sourceId,
                  sourceRecordKey: usage.sourceRecordKey,
                  sourceRevision: usage.sourceRevision,
                  payloadHash: usage.payloadHash,
                },
              },
            }
          : {}),
      })
      if (month === 5) {
        let correctionBase = bill
        if (withCoverage) {
          if (bill.kind !== 'billing') throw new Error('합성 청구 자료가 필요합니다.')
          const covered = Decimal.fromInteger(quantity).times(Decimal.parse('0.6')).floor()
          const partial: DecisionFact = {
            ...bill,
            sourceRecordKey: `${bill.sourceRecordKey}:confirmed`,
            observedAt: iso(end + 7 * day),
            data: {
              ...bill.data,
              estimated: false,
              amount: covered.times(Decimal.parse('70')).toString(),
              coverage: { ...bill.data.coverage!, end: covered.toString() },
            },
          }
          correctionBase = { ...partial, payloadHash: decisionFactHash(partial) }
          records.push(correctionBase)
        }
        for (const [revision, days, delta] of [
          ['2', 14, '15000'],
          ['3', 20, '-3000'],
        ] as const) {
          if (correctionBase.kind !== 'billing') throw new Error('합성 청구 자료가 필요합니다.')
          const correction: DecisionFact = {
            ...correctionBase,
            sourceRevision: revision,
            operation: 'correct',
            supersedes: {
              sourceRecordKey: correctionBase.sourceRecordKey,
              sourceRevision: revision === '2' ? '1' : '2',
            },
            observedAt: iso(end + Number(days) * day),
            data: {
              ...correctionBase.data,
              estimated: false,
              amount: Decimal.parse(correctionBase.data.amount)
                .plus(Decimal.parse(delta))
                .toString(),
            },
          }
          records.push({ ...correction, payloadHash: decisionFactHash(correction) })
        }
      }
      const unknownQuality = service === 'policy-search' && month === 5
      const quality = 950 + (noise % 35)
      add(
        'outcome',
        {
          definitionKey: `${service}-completion/v1`,
          populationId: `${service}-all`,
          completedCount: String(quantity - 40),
          populationCount: String(quantity),
          eligibleCount: '1000',
          missingCount: '0',
          qualityPassedCount: unknownQuality ? null : String(quality),
          sloPassedCount: '970',
          jointPassedCount: unknownQuality ? null : String(quality - 20),
          latencyP95Ms: String(700 + (noise % 400)),
          jointBasis: unknownQuality ? 'marginal_only' : 'direct_joint',
          sampleMethod: 'synthetic_sample',
        },
        unknownQuality ? ['data.qualityPassedCount', 'data.jointPassedCount'] : [],
      )
      const unknownLabor = service === 'product-content' && month === 5
      add(
        'labor',
        {
          roleKey: service === 'customer-support' ? 'support-reviewer' : 'content-reviewer',
          minutes: unknownLabor
            ? null
            : Decimal.fromInteger(quantity).times(Decimal.parse('0.3')).toString(),
          basis: 'recorded',
        },
        unknownLabor ? ['data.minutes'] : [],
      )
      if (service === 'policy-search')
        add(
          'resource',
          {
            resourceKey: 'synthetic-shared-evaluation-gpu',
            capacity: '720',
            used: String(280 + (noise % 100)),
            reserved: '100',
            unit: 'gpu_hour',
            economicEventKeys: [],
          },
          ['data.economicEventKeys'],
        )
      add(
        'contract',
        {
          contractKey: `${service}-api-contract`,
          providerKey: 'synthetic-api-provider',
          status: 'executed',
          currency: 'KRW',
          minimumCommitmentAmount: '0',
          renewalNoticeAt: '2026-11-15T00:00:00.000Z',
          terminationAt: null,
          includesElectricity: true,
          payments: null,
        },
        ['data.payments'],
      )
      add('budget', {
        budgetKey: `${service}-monthly`,
        currency: 'KRW',
        recognitionBasis: 'cash',
        limit: '15000000',
        allocated: '6000000',
        policyKey: 'synthetic-budget-policy/v1',
      })
      if (service === 'customer-support' && month === 5) {
        const started = add('execution', {
          executionKey: 'synthetic-cs-rollout',
          decisionExternalKey: 'synthetic-cs-configuration-review',
          configurationKey: 'synthetic-api-small',
          state: 'started',
          appliedAt: null,
          coverage: '0',
        })
        if (started.kind !== 'execution') throw new Error('합성 실행 사건이 필요합니다.')
        for (const [state, days] of [
          ['applied', 16],
          ['rolled_back', 24],
        ] as const) {
          const at = iso(end + days * day)
          const event: DecisionFact = {
            ...started,
            sourceRecordKey: `${started.sourceRecordKey}:${state}`,
            eventTime: at,
            observedAt: iso(end + (days + 1) * day),
            effectivePeriod: { start: at, end: iso(end + days * day + 1), timeZone: 'Asia/Seoul' },
            provenanceRefs: [
              {
                sourceId: started.sourceId,
                sourceRecordKey:
                  state === 'applied'
                    ? started.sourceRecordKey
                    : `${started.sourceRecordKey}:applied`,
                sourceRevision: '1',
              },
            ],
            data: {
              ...started.data,
              state,
              appliedAt: at,
              coverage: state === 'applied' ? '0.5' : '0',
              configurationKey:
                state === 'applied' ? 'synthetic-api-small' : 'synthetic-api-baseline',
            },
          }
          records.push({ ...event, payloadHash: decisionFactHash(event) })
        }
      }
      if (service === 'product-content')
        add('revenue', {
          transactionKey: `${service}:${monthKey}:aggregate`,
          productKey: 'synthetic-content-assist',
          segmentKey: 'synthetic-business',
          grossAmount: '18000000',
          discountAmount: '500000',
          refundAmount: '120000',
          currency: 'KRW',
          units: String(quantity),
        })
    }
  }
  records.sort(
    (a, b) =>
      compareText(a.observedAt, b.observedAt) ||
      compareText(a.sourceRecordKey, b.sourceRecordKey) ||
      compareText(a.sourceRevision, b.sourceRevision),
  )
  const descriptions =
    input.profile === 'integrated'
      ? [{ id: coreSource, factKinds: [...DECISION_FACT_KINDS] }]
      : [
          { id: coreSource, factKinds: DECISION_FACT_KINDS.filter((v) => v !== 'outcome') },
          { id: outcomeSource, factKinds: ['outcome' as const] },
        ]
  const feeds: readonly DecisionFactFeed[] = descriptions.map(
    ({ id, factKinds }) =>
      new SyntheticDecisionFactFeed(
        input.scope,
        {
          id,
          adapterKind: 'synthetic',
          availability: 'available',
          effort: { setupHours: '0', customerPreparationHours: '0', monthlyMaintenanceHours: '1' },
        },
        { id, connectionId: id, factKinds },
        records.filter((v) => v.sourceId === id),
        input.clock,
      ),
  )
  const publicReferences = await Promise.all(
    input.publicRequests.map(async (request) => {
      const value = await input.publicReader.readFixed(request)
      if (!value)
        throw new InvalidInputError('publicReference', '요청한 실제 고정 공개 참조가 없습니다.')
      return value
    }),
  )
  return {
    companyName: '가상 국내 전자상거래 기업 A',
    services: [
      { key: 'customer-support', name: '고객 상담 지원', ownerRole: '고객지원 운영 책임자' },
      { key: 'policy-search', name: '사내 정책 검색', ownerRole: '업무 플랫폼 책임자' },
      { key: 'product-content', name: '상품 콘텐츠 작성', ownerRole: '상품 운영 책임자' },
    ],
    generatorVersion,
    seed: input.seed,
    syntheticDependency: true as const,
    forecastHorizonMonths: [12, 36] as const,
    feeds,
    publicReferences,
  }
}
