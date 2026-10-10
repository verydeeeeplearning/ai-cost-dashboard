import 'server-only'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import { knownLineAmount, type CostLineRevision } from '@/domain/tca/cost-line'
import type { DecisionFactCostPin } from '@/domain/tca/decision-fact-cost-source'
import type { EnterpriseDataReference } from '@/application/enterprise/access'
import { decisionFactDataReferences } from '@/application/enterprise/decision-fact-access'
import {
  decisionFactBillingCategory,
  decisionFactEconomicEventId,
} from '@/application/enterprise/decision-service-costs'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { evaluateDecisionFeedMapping } from '@/domain/enterprise/decision-feed-mapping'
import { sameEnterprisePeriod } from '@/domain/enterprise/alternative'
import { resolveDecisionFactLineage } from '@/domain/enterprise/decision-fact-lineage'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import { DrizzleDecisionFactRepository } from './decision-fact-repository'
import { DrizzleDecisionFeedMappingRepository } from './decision-feed-mapping-repository'
import type { PlatformDatabase } from './platform-database'

/** 과거 계산은 고정 fact·매핑을 사용하며 최신 정정으로 바꾸지 않습니다. */
export class DrizzleTcaDecisionFactInputReader {
  constructor(private readonly db: PlatformDatabase) {}
  async validate(boundary: CostBoundaryRevision, lines: readonly CostLineRevision[]) {
    const references: EnterpriseDataReference[] = []
    const facts = new DrizzleDecisionFactRepository(this.db)
    const mappings = new DrizzleDecisionFeedMappingRepository(this.db)
    function fail(): never {
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
    const pin = async (ref: DecisionFactCostPin & { recordId?: string }, at: string) => {
      const captured = await facts.getFact(boundary, ref.sourceId, ref)
      if (
        !captured ||
        captured.fact.payloadHash !== ref.payloadHash ||
        (ref.recordId !== undefined && captured.id !== ref.recordId) ||
        Date.parse(captured.ingestedAt) > Date.parse(at)
      )
        fail()
      return captured!.fact
    }
    for (const line of lines) {
      const source = line.sourceDecisionFact
      if (!source) continue
      if (
        boundary.target.type !== 'service' ||
        line.organizationId !== boundary.organizationId ||
        line.dataMode !== boundary.dataMode ||
        line.boundaryRevisionId !== boundary.id
      )
        fail()
      const fact = await pin(source.fact, line.createdAt)
      const dependencies = await Promise.all(
        source.dependencies.map((ref) => pin(ref, line.createdAt)),
      )
      const history = await Promise.all(source.history.map((ref) => pin(ref, line.createdAt)))
      const mapping = await mappings.getRevision(boundary, source.mapping.revisionId)
      if (
        !mapping ||
        mapping.payloadHash !== source.mapping.payloadHash ||
        Date.parse(mapping.createdAt) > Date.parse(line.createdAt) ||
        fact.kind !== 'billing' ||
        fact.operation === 'cancel'
      )
        fail()
      if (fact.kind !== 'billing' || boundary.target.type !== 'service') fail()
      const lineage = resolveDecisionFactLineage(boundary, fact.sourceId, fact, history)
      if (lineage.state !== 'current' || lineage.current?.payloadHash !== fact.payloadHash) fail()
      if (
        fact.provenanceRefs.some(
          (ref) =>
            !dependencies.some(
              (dep) =>
                dep.sourceId === ref.sourceId &&
                dep.sourceRecordKey === ref.sourceRecordKey &&
                dep.sourceRevision === ref.sourceRevision,
            ),
        ) &&
        !source.limitations.includes('PROVENANCE_MISSING')
      )
        fail()
      const allocation = evaluateDecisionFeedMapping(fact, mapping)
      const service = boundary.target
      const target = allocation.allocations.find((value) => value.serviceId === service.serviceId)
      const category = decisionFactBillingCategory(fact, dependencies)
      const basis = boundary.recognitionBasis === 'nominal_cash' ? 'cash' : 'period_cost'
      if (
        !category ||
        target?.serviceRevisionId !== boundary.target.serviceRevisionId ||
        target.value === null ||
        !['mapped', 'partially_mapped'].includes(allocation.status) ||
        fact.data.recognitionBasis !== basis ||
        fact.data.currency !== boundary.reportingCurrency ||
        !sameEnterprisePeriod(line.servicePeriod, fact.effectivePeriod) ||
        category !== line.categoryId ||
        line.cashDate !== fact.data.paidAt ||
        line.legacyComponent !== 'compute' ||
        line.inclusion !== 'separate' ||
        line.scope.kind !== 'unallocated' ||
        line.includedInLineId !== null ||
        line.taxRecoverable !== null ||
        line.provenance.sourceKind !== fact.sourceKind ||
        line.chargeType !==
          (['credit', 'refund'].includes(fact.data.chargeType) ? fact.data.chargeType : 'charge') ||
        line.recurrence !== (fact.data.chargeType === 'fixed' ? 'recurring' : 'metered')
      )
        fail()
      const amount = knownLineAmount(line.originalAmount)
      if (
        !amount ||
        amount.currency !== fact.data.currency ||
        amount.amount.toString() !== target.value
      )
        fail()
      const synthetic =
        mapping!.syntheticDependency ||
        [fact, ...dependencies, ...history].some((value) => value.syntheticDependency)
      if (synthetic && !line.provenance.syntheticDependency) fail()
      if (
        line.evidenceLevel !==
        (fact.data.estimated || line.provenance.syntheticDependency ? 'assumed' : 'reported')
      )
        fail()
      if (fact.completeness === 'partial' && !source.limitations.includes('PARTIAL_FACT')) fail()
      if (source.limitations.length) {
        if (
          line.originalAmount.status !== 'unknown' ||
          line.originalAmount.reasonCode !== 'FACT_INPUT_PARTIAL' ||
          canonicalJson(line.originalAmount.missingFields) !== canonicalJson(source.limitations)
        )
          fail()
      } else if (line.originalAmount.status !== 'calculated') fail()
      const hasher = new NodeSha256Hasher()
      const key = canonicalJson([fact.sourceId, fact.data.economicEventKey])
      if (line.sourceLineKey !== `decision-fact:${await hasher.sha256Hex(key)}`) fail()
      if (
        line.economicEventId !==
        (await decisionFactEconomicEventId(
          { organizationId: boundary.organizationId, dataMode: boundary.dataMode },
          fact,
          hasher,
        ))
      )
        fail()
      references.push(
        ...decisionFactDataReferences(
          boundary,
          [fact, ...dependencies, ...history].map((value) => value.kind),
        ),
      )
    }
    return references
  }
}
