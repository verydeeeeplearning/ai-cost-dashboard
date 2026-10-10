import type { Hasher } from '@/application/ports/hasher'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson, compareText } from '@/application/mappers/canonical-json'
import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  assertEnterprisePeriod,
  assertEnterpriseScope,
  assertEnterpriseUuid,
  type EnterprisePeriod,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import type { DecisionFact, DecisionFactKind } from '@/domain/enterprise/decision-fact'
import type { DecisionFactLineage } from '@/domain/enterprise/decision-fact-lineage'
import {
  evaluateDecisionFeedMapping,
  sumDecisionFeedCosts,
  type DecisionFeedAllocation,
  type DecisionFeedMappingRevision,
} from '@/domain/enterprise/decision-feed-mapping'
import type { EnterpriseReadPorts, EnterpriseUnitOfWork } from '../ports/enterprise-unit-of-work'
import { decisionFactDataReferences } from '../decision-fact-access'

const kinds: readonly DecisionFactKind[] = [
  'usage',
  'billing',
  'labor',
  'outcome',
  'resource',
  'contract',
]
const identity = (fact: Pick<DecisionFact, 'sourceId' | 'sourceRecordKey' | 'sourceRevision'>) =>
  canonicalJson([fact.sourceId, fact.sourceRecordKey, fact.sourceRevision])
const ref = (fact: DecisionFact) => ({
  sourceId: fact.sourceId,
  sourceRecordKey: fact.sourceRecordKey,
  sourceRevision: fact.sourceRevision,
  payloadHash: fact.payloadHash,
})
interface Entry {
  readonly sourceId: string
  readonly kinds: readonly DecisionFactKind[]
  readonly syntheticDependency: boolean
  readonly state: DecisionFactLineage['state']
  readonly lineage: {
    readonly revisions: readonly ReturnType<typeof ref>[]
    readonly issues: DecisionFactLineage['issues']
    readonly missingParents: DecisionFactLineage['missingParents']
  }
  readonly capturedId: string | null
  readonly fact: DecisionFact | null
  readonly mapping: { readonly id: string; readonly payloadHash: string } | null
  readonly allocation: DecisionFeedAllocation | null
  readonly issues: readonly string[]
}

/** 연결한 원천의 고정 입력입니다. 전체 비용·자료 완결성이나 새 원장 저장을 뜻하지 않습니다. */
export class ReadDecisionServiceInputs {
  constructor(
    private readonly deps: { readonly unitOfWork: EnterpriseUnitOfWork; readonly hasher: Hasher },
  ) {}
  private async targets(
    tx: EnterpriseReadPorts,
    scope: EnterpriseScope,
    mapping: DecisionFeedMappingRevision,
  ) {
    for (const target of mapping.segments.flatMap((segment) => segment.recipients)) {
      const revision = await tx.services.getRevision(scope, target.serviceRevisionId)
      if (!revision || revision.entityId !== target.serviceId)
        throw new PlatformError('INTEGRITY_VIOLATION')
    }
  }
  async execute(
    context: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly serviceId: string
      readonly period: EnterprisePeriod
      readonly periodBasis?: 'service' | 'cash'
    },
    transaction?: EnterpriseReadPorts,
  ) {
    const selected = structuredClone(input)
    assertEnterpriseScope(selected.scope)
    assertEnterpriseUuid(selected.serviceId)
    assertEnterprisePeriod(selected.period)
    const access = {
      actor: context.actor,
      organizationId: selected.scope.organizationId,
      action: 'enterprise.read' as const,
    }
    const read = <T>(work: (tx: EnterpriseReadPorts) => Promise<T>) =>
      transaction ? work(transaction) : this.deps.unitOfWork.readSnapshot(work)
    const result = await read(async (tx) => {
      await tx.currentAccess.requireReadAccess(access)
      const service = await tx.services.getById(selected.scope, selected.serviceId)
      if (!service?.currentRevisionId) throw new PlatformError('NOT_FOUND')
      const revision = await tx.services.getRevision(selected.scope, service.currentRevisionId)
      if (!revision || revision.entityId !== service.id)
        throw new PlatformError('INTEGRITY_VIOLATION')
      if (!tx.facts || !tx.feedMappings) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
      const mappings = await tx.feedMappings.listCurrentForService(
        selected.scope,
        selected.serviceId,
        65,
      )
      if (mappings.length > 64) throw new PlatformError('PAYLOAD_TOO_LARGE')
      for (const mapping of mappings) await this.targets(tx, selected.scope, mapping)
      const validatedMappings = new Set(mappings.map((mapping) => mapping.id))
      const seen = new Set<string>(),
        usedKinds = new Set<DecisionFactKind>(),
        entries: Entry[] = []
      const dependencies = new Map<string, { readonly id: string; readonly fact: DecisionFact }>()
      const sources = new Map<
        string,
        {
          readonly sourceId: string
          readonly dataThrough: string | null
          readonly lastAcceptedAt: string
          readonly hasMore: boolean
        }
      >()
      const mappingRefs = new Map(
        mappings.map((mapping) => [
          mapping.id,
          { id: mapping.id, payloadHash: mapping.payloadHash },
        ]),
      )
      let candidateCount = 0
      const requireKinds = async (facts: readonly DecisionFact[]) => {
        for (const fact of facts) usedKinds.add(fact.kind)
        await tx.currentAccess.requireReadAccess({
          ...access,
          references: decisionFactDataReferences(selected.scope, [...usedKinds]),
        })
      }
      for (const initialMapping of mappings) {
        const sourceId = initialMapping.sourceId
        if (!sources.has(sourceId)) {
          const checkpoint = await tx.facts.getCheckpoint(selected.scope, sourceId)
          const receipt = checkpoint?.lastBatchId
            ? await tx.facts.getReceipt(selected.scope, sourceId, checkpoint.lastBatchId)
            : null
          if (!checkpoint || !receipt) throw new PlatformError('INTEGRITY_VIOLATION')
          sources.set(sourceId, {
            sourceId,
            dataThrough: checkpoint.dataThrough,
            lastAcceptedAt: receipt.receivedAt,
            hasMore: receipt.hasMore,
          })
        }
        const candidates = await tx.facts.listServiceCandidates(selected.scope, sourceId, {
          periodBasis: selected.periodBasis ?? 'service',
          serviceKey: initialMapping.serviceKey,
          period: selected.period,
          kinds,
          limit: 1001,
        })
        candidateCount += candidates.length
        if (candidates.length > 1000 || candidateCount > 10000)
          throw new PlatformError('PAYLOAD_TOO_LARGE')
        await requireKinds(candidates)
        for (const candidate of candidates) {
          if (seen.has(identity(candidate))) continue
          const lineage = await tx.facts.readLineage(selected.scope, sourceId, candidate)
          if (!lineage) throw new PlatformError('INTEGRITY_VIOLATION')
          await requireKinds(lineage.revisions)
          for (const item of lineage.revisions) seen.add(identity(item))
          const fact = lineage.current
          const captured = fact ? await tx.facts.getFact(selected.scope, sourceId, fact) : null
          if (fact && (!captured || captured.fact.payloadHash !== fact.payloadHash))
            throw new PlatformError('INTEGRITY_VIOLATION')
          const mapping = fact
            ? await tx.feedMappings.current(selected.scope, sourceId, fact.serviceKey)
            : null
          if (mapping) {
            if (!validatedMappings.has(mapping.id)) {
              await this.targets(tx, selected.scope, mapping)
              validatedMappings.add(mapping.id)
            }
            mappingRefs.set(mapping.id, { id: mapping.id, payloadHash: mapping.payloadHash })
          }
          const issues: string[] = []
          const allocation =
            fact && fact.operation !== 'cancel' ? evaluateDecisionFeedMapping(fact, mapping) : null
          if (lineage.state !== 'current') issues.push(`LINEAGE_${lineage.state.toUpperCase()}`)
          if (fact) {
            if (
              fact.effectivePeriod.timeZone !== selected.period.timeZone ||
              (!(
                selected.periodBasis === 'cash' &&
                fact.kind === 'billing' &&
                fact.data.recognitionBasis === 'cash'
              ) &&
                (Date.parse(fact.effectivePeriod.start) < Date.parse(selected.period.start) ||
                  Date.parse(fact.effectivePeriod.end) > Date.parse(selected.period.end)))
            )
              issues.push('FACT_PERIOD_NOT_CONTAINED')
            const target = allocation?.allocations.find(
              (row) => row.serviceId === selected.serviceId,
            )
            if (!target) issues.push('TARGET_UNMAPPED')
            else if (target.serviceRevisionId !== revision.id)
              issues.push('TARGET_REVISION_DIFFERENT')
            if (allocation && !['mapped', 'partially_mapped'].includes(allocation.status))
              issues.push(`MAPPING_${allocation.status.toUpperCase()}`)
            if (fact.completeness === 'partial') issues.push('PARTIAL_FACT')
            for (const link of fact.provenanceRefs) {
              const dependency = await tx.facts.getFact(selected.scope, link.sourceId, link)
              if (!dependency) {
                issues.push('PROVENANCE_MISSING')
                continue
              }
              await requireKinds([dependency.fact])
              dependencies.set(identity(dependency.fact), {
                id: dependency.id,
                fact: dependency.fact,
              })
            }
          }
          entries.push({
            sourceId,
            state: lineage.state,
            kinds: [...new Set(lineage.revisions.map((value) => value.kind))].sort(),
            syntheticDependency:
              lineage.syntheticDependency || (mapping?.syntheticDependency ?? false),
            lineage: {
              revisions: lineage.revisions
                .map(ref)
                .sort((a, b) => compareText(identity(a), identity(b))),
              issues: lineage.issues,
              missingParents: lineage.missingParents,
            },
            capturedId: captured?.id ?? null,
            fact,
            mapping: mapping ? { id: mapping.id, payloadHash: mapping.payloadHash } : null,
            allocation,
            issues: [...new Set(issues)].sort(),
          })
        }
      }
      entries.sort((a, b) =>
        compareText(canonicalJson(a.lineage.revisions), canonicalJson(b.lineage.revisions)),
      )
      const groupKeys = [
        ...new Set(
          entries.flatMap((entry) =>
            entry.fact?.kind === 'billing'
              ? [canonicalJson([entry.fact.data.currency, entry.fact.data.recognitionBasis])]
              : [],
          ),
        ),
      ].sort()
      const costs = groupKeys.map((key) => {
        const grouped = entries.filter(
          (entry) =>
            entry.fact?.kind === 'billing' &&
            canonicalJson([entry.fact.data.currency, entry.fact.data.recognitionBasis]) === key,
        )
        const first = grouped[0]!.fact!
        if (first.kind !== 'billing') throw new PlatformError('INTEGRITY_VIOLATION')
        const eligible = grouped.filter(
          (entry) =>
            entry.state === 'current' &&
            entry.allocation &&
            !entry.issues.some((issue) =>
              [
                'FACT_PERIOD_NOT_CONTAINED',
                'TARGET_UNMAPPED',
                'TARGET_REVISION_DIFFERENT',
              ].includes(issue),
            ) &&
            ['mapped', 'partially_mapped'].includes(entry.allocation.status),
        )
        let knownAmount: string | null = null,
          status: 'known_subtotal' | 'unknown' | 'conflicted' = 'unknown'
        if (eligible.length) {
          try {
            knownAmount = sumDecisionFeedCosts(
              eligible.map((entry) => entry.allocation!),
              { kind: 'services', serviceIds: [selected.serviceId] },
            ).amount
            status = 'known_subtotal'
          } catch (error) {
            if (!(error instanceof InvalidInputError)) throw error
            status = 'conflicted'
          }
        }
        return {
          currency: first.data.currency,
          recognitionBasis: first.data.recognitionBasis,
          status,
          knownAmount,
          sourceCount: grouped.length,
          contributingCount: eligible.length,
          hasUnresolvedSource:
            grouped.some((entry) => entry.issues.length > 0) ||
            eligible.length !== grouped.length ||
            status !== 'known_subtotal' ||
            entries.some((entry) => entry.kinds.includes('billing') && entry.state !== 'current') ||
            [...sources.values()].some((source) => source.hasMore),
          fullTca: false as const,
        }
      })
      const orderedSources = [...sources.values()].sort((a, b) =>
        compareText(a.sourceId, b.sourceId),
      )
      const orderedDependencies = [...dependencies.values()].sort((a, b) => compareText(a.id, b.id))
      const serviceRef = {
        id: service.id,
        revisionId: revision.id,
        payloadHash: revision.payloadHash,
      }
      const inputManifest = {
        periodBasis: selected.periodBasis ?? 'service',
        policyVersion: 'decision-service-inputs/2',
        ...selected.scope,
        service: serviceRef,
        period: selected.period,
        mappings: [...mappingRefs.values()].sort((a, b) => compareText(a.id, b.id)),
        lineages: entries.map((entry) => ({
          state: entry.state,
          kinds: entry.kinds,
          syntheticDependency: entry.syntheticDependency,
          ...entry.lineage,
          capturedId: entry.capturedId,
          mapping: entry.mapping,
          issues: entry.issues,
        })),
        dependencies: orderedDependencies.map(({ id, fact }) => ({ id, ...ref(fact) })),
        backlog: orderedSources.map(({ sourceId, hasMore }) => ({ sourceId, hasMore })),
      }
      const syntheticDependency =
        selected.scope.dataMode === 'demo' ||
        mappings.some((m) => m.syntheticDependency) ||
        entries.some((e) => e.syntheticDependency) ||
        orderedDependencies.some((d) => d.fact.syntheticDependency)
      const inputManifestHash = await this.deps.hasher.sha256Hex(canonicalJson(inputManifest))
      const resultHash = await this.deps.hasher.sha256Hex(
        canonicalJson({ entries, dependencies: orderedDependencies, costs, syntheticDependency }),
      )
      // 빈 수집 확인 시각은 계산 입력·결과의 지문과 분리합니다.
      const fingerprint = await this.deps.hasher.sha256Hex(
        canonicalJson({
          policyVersion: inputManifest.policyVersion,
          inputManifestHash,
          resultHash,
        }),
      )
      return {
        value: {
          format: 'ai-cost-dashboard/decision-service-inputs' as const,
          version: 1 as const,
          ...selected.scope,
          service: serviceRef,
          period: selected.period,
          coverage: 'mapped_sources_only' as const,
          syntheticDependency,
          fingerprint,
          inputManifestHash,
          resultHash,
          inputManifest,
          sources: orderedSources,
          entries,
          dependencies: orderedDependencies,
          costs,
          warnings: [
            ...(mappings.length ? [] : ['NO_MAPPINGS']),
            ...(entries.some((entry) => entry.state === 'current') ? [] : ['NO_CURRENT_INPUTS']),
            ...(entries.some((entry) => entry.issues.length) ? ['INPUTS_REQUIRE_CHECK'] : []),
            ...(orderedSources.some((s) => s.hasMore) ? ['COLLECTION_BACKLOG'] : []),
          ],
        },
        references: decisionFactDataReferences(selected.scope, [...usedKinds]),
      }
    })
    await read(async (tx) => {
      await tx.currentAccess.requireReadAccess({ ...access, references: result.references })
      const current = await tx.services.getById(selected.scope, selected.serviceId)
      if (current?.currentRevisionId !== result.value.service.revisionId)
        throw new PlatformError('STALE_REVISION')
    })
    return result.value
  }
}
