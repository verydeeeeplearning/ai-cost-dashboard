import 'server-only'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import { calculatedCost, unknownCost } from '@/domain/value-objects/cost-value'
import { reconcileDecisionServiceInputs } from '@/application/enterprise/decision-reconciled-inputs'
import type { DecisionServiceInputEntry } from '@/application/enterprise/dtos/decision-service-inputs'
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
  private async validateReconciled(boundary: CostBoundaryRevision, line: CostLineRevision) {
    const source = line.sourceDecisionFact!,
      proof = source.reconciliation
    function fail(): never {
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
    if (!proof || boundary.target.type !== 'service') fail()
    const facts = new DrizzleDecisionFactRepository(this.db),
      mappings = new DrizzleDecisionFeedMappingRepository(this.db)
    const dependencies = await Promise.all(
      source.dependencies.map(async (ref) => {
        const row = await facts.getFact(boundary, ref.sourceId, ref)
        if (!row || row.id !== ref.recordId || row.fact.payloadHash !== ref.payloadHash) fail()
        return row!
      }),
    )
    const entries: DecisionServiceInputEntry[] = [],
      references: EnterpriseDataReference[] = []
    for (const input of proof!.inputs) {
      const row = await facts.getFact(boundary, input.fact.sourceId, input.fact)
      const mapping = await mappings.getRevision(boundary, input.mapping.revisionId)
      if (
        !row ||
        !mapping ||
        row.id !== input.fact.recordId ||
        row.fact.payloadHash !== input.fact.payloadHash ||
        mapping.payloadHash !== input.mapping.payloadHash
      )
        fail()
      const fact = row!.fact
      if (fact.kind !== 'billing' || boundary.target.type !== 'service') fail()
      const allocation = evaluateDecisionFeedMapping(fact, mapping!)
      const target = allocation.allocations.find(
        (value) =>
          boundary.target.type === 'service' && value.serviceId === boundary.target.serviceId,
      )
      if (target?.value === null || target?.value === undefined) fail()
      const value = Money.of(Decimal.parse(target!.value!), fact.data.currency)
      const fixed: CostLineRevision = {
        ...line,
        sourceDecisionFact: {
          ...input,
          policyVersion: 'decision-fact-costs/1',
          inputFingerprint: source.inputFingerprint,
          dependencies: source.dependencies,
        },
        originalAmount: input.limitations.length
          ? unknownCost('FACT_INPUT_PARTIAL', input.limitations, value)
          : calculatedCost(value),
        chargeType:
          fact.data.chargeType === 'credit' || fact.data.chargeType === 'refund'
            ? fact.data.chargeType
            : 'charge',
        recurrence: fact.data.chargeType === 'fixed' ? 'recurring' : 'metered',
        cashDate: fact.data.paidAt,
        evidenceLevel:
          fact.data.estimated || line.provenance.syntheticDependency ? 'assumed' : 'reported',
      }
      references.push(...(await this.validate(boundary, [fixed])))
      entries.push({
        sourceId: fact.sourceId,
        kinds: [fact.kind],
        syntheticDependency: fact.syntheticDependency,
        state: 'current',
        lineage: { revisions: input.history, issues: [], missingParents: [] },
        capturedId: row!.id,
        fact,
        mapping: { id: mapping!.id, payloadHash: mapping!.payloadHash },
        allocation,
        issues: input.limitations,
      })
    }
    const service = boundary.target
    if (service.type !== 'service') fail()
    const result = reconcileDecisionServiceInputs(
      {
        entries,
        dependencies,
        service: { id: service.serviceId, revisionId: service.serviceRevisionId, payloadHash: '' },
      },
      true,
    ).result
    const group = result.groups[0]
    if (
      result.groups.length !== 1 ||
      !group ||
      (await new NodeSha256Hasher().sha256Hex(canonicalJson(group))) !== proof!.resultHash
    )
      fail()
    const main = proof!.inputs.find((input) => input.fact.recordId === source.fact.recordId)
    if (
      !main ||
      canonicalJson(main.fact) !== canonicalJson(source.fact) ||
      canonicalJson(main.mapping) !== canonicalJson(source.mapping) ||
      canonicalJson(main.history) !== canonicalJson(source.history)
    )
      fail()
    const mainFact = entries.find((entry) => entry.capturedId === source.fact.recordId)!.fact!
    if (
      mainFact.kind !== 'billing' ||
      line.chargeType !== 'adjustment' ||
      line.cashDate !== mainFact.data.paidAt ||
      line.recurrence !== (mainFact.data.chargeType === 'fixed' ? 'recurring' : 'metered') ||
      line.evidenceLevel !== (line.provenance.syntheticDependency ? 'assumed' : 'mixed')
    )
      fail()
    const limitations = [
      ...new Set([...entries.flatMap((entry) => entry.issues), ...group!.reasons]),
    ]
    const amount = knownLineAmount(line.originalAmount)
    if (
      canonicalJson(limitations) !== canonicalJson(source.limitations) ||
      (group!.knownAmount === null
        ? amount !== undefined
        : !amount ||
          amount.amount.toString() !== group!.knownAmount ||
          amount.currency !== group!.currency)
    )
      fail()
    if (limitations.length || group!.knownAmount === null) {
      if (
        line.originalAmount.status !== 'unknown' ||
        line.originalAmount.reasonCode !== 'FACT_INPUT_PARTIAL' ||
        canonicalJson(line.originalAmount.missingFields) !== canonicalJson(limitations)
      )
        fail()
    } else if (line.originalAmount.status !== 'calculated') fail()
    return references
  }
  async validate(boundary: CostBoundaryRevision, lines: readonly CostLineRevision[]) {
    const references: EnterpriseDataReference[] = []
    const facts = new DrizzleDecisionFactRepository(this.db)
    const mappings = new DrizzleDecisionFeedMappingRepository(this.db)
    // 이 함수 안에는 쓰기가 없습니다. 조회만 공유하고 각 pin/line의 무결성·시각 대사는 유지합니다.
    const pinnedFacts = new Map<string, ReturnType<DrizzleDecisionFactRepository['getFact']>>()
    const pinnedMappings = new Map<
      string,
      ReturnType<DrizzleDecisionFeedMappingRepository['getRevision']>
    >()
    const groups = new Map<string, DecisionFactCostPin[]>()
    for (const line of lines) {
      const source = line.sourceDecisionFact
      if (!source || source.policyVersion !== 'decision-fact-costs/1') continue
      for (const ref of [source.fact, ...source.dependencies, ...source.history]) {
        const group = groups.get(ref.sourceId) ?? []
        group.push(ref)
        groups.set(ref.sourceId, group)
      }
    }
    for (const [sourceId, refs] of groups) {
      const values = await facts.getFacts(boundary, sourceId, refs)
      refs.forEach((ref, index) =>
        pinnedFacts.set(
          canonicalJson([ref.sourceId, ref.sourceRecordKey, ref.sourceRevision]),
          Promise.resolve(values[index] ?? null),
        ),
      )
    }
    const getMapping = (revisionId: string) => {
      let pending = pinnedMappings.get(revisionId)
      if (!pending) {
        pending = mappings.getRevision(boundary, revisionId)
        pinnedMappings.set(revisionId, pending)
      }
      return pending
    }
    function fail(): never {
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
    const pin = async (ref: DecisionFactCostPin & { recordId?: string }, at: string) => {
      const identity = canonicalJson([ref.sourceId, ref.sourceRecordKey, ref.sourceRevision])
      let pending = pinnedFacts.get(identity)
      if (!pending) {
        pending = facts.getFact(boundary, ref.sourceId, ref)
        pinnedFacts.set(identity, pending)
      }
      const captured = await pending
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
      if (source.policyVersion === 'decision-fact-costs/2') {
        references.push(...(await this.validateReconciled(boundary, line)))
        continue
      }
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
      const mapping = await getMapping(source.mapping.revisionId)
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
