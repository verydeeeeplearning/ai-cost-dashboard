import { calculateDecisionServiceCostsV1 } from '@/application/enterprise/decision-service-costs-v1'
import { calculateDecisionServiceCosts } from '@/application/enterprise/decision-service-costs'
import { evaluateDecisionFeedMapping } from '@/domain/enterprise/decision-feed-mapping'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import type { ReadDecisionServiceInputs } from '@/application/enterprise/use-cases/read-decision-service-inputs'
import 'server-only'
import { sql } from 'drizzle-orm'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  DecisionServiceInputSnapshot,
  DecisionServiceInputSnapshotRepository,
} from '@/application/enterprise/ports/decision-service-input-snapshots'
import { decisionFactDataReferences } from '@/application/enterprise/decision-fact-access'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import { resolveDecisionFactLineage } from '@/domain/enterprise/decision-fact-lineage'
import type { DecisionFact, DecisionFactKind } from '@/domain/enterprise/decision-fact'
import type { DecisionFactCostPin } from '@/domain/tca/decision-fact-cost-source'
import { parseDecisionServiceInputSnapshot } from '@/infrastructure/persistence/decision-service-input-snapshot-schema'
import type { PlatformDatabase } from './platform-database'
import { DrizzleDecisionFactRepository } from './decision-fact-repository'
import { DrizzleDecisionFeedMappingRepository } from './decision-feed-mapping-repository'
import { DrizzleBusinessServiceRepository } from './business-service-repository'
import { DrizzleCostLedgerRepository } from './tca-ledger-repository'

export class DrizzleDecisionServiceInputSnapshotRepository implements DecisionServiceInputSnapshotRepository {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly writable = false,
  ) {}
  private async validate(raw: DecisionServiceInputSnapshot, inserting = false) {
    const value = await parseDecisionServiceInputSnapshot(raw),
      manifest = value.inputManifest
    const fail = (): never => {
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
    const services = new DrizzleBusinessServiceRepository(this.database),
      facts = new DrizzleDecisionFactRepository(this.database),
      mappings = new DrizzleDecisionFeedMappingRepository(this.database),
      ledgers = new DrizzleCostLedgerRepository(this.database)
    const service = await services.getRevision(value, manifest.service.revisionId)
    if (
      !service ||
      service.entityId !== manifest.service.id ||
      service.payloadHash !== manifest.service.payloadHash
    )
      fail()
    const ledger = await ledgers.getLedgerRevision(value, value.ledgerRevisionId),
      boundary = await ledgers.getBoundaryRevision(value, value.boundaryRevisionId)
    if (
      !ledger ||
      !boundary ||
      ledger.boundaryRevisionId !== boundary.id ||
      boundary.target.type !== 'service' ||
      boundary.target.serviceId !== manifest.service.id ||
      boundary.target.serviceRevisionId !== manifest.service.revisionId ||
      boundary.recognitionBasis !== value.costSelection.recognitionBasis ||
      boundary.reportingCurrency !== value.costSelection.currency ||
      canonicalJson(boundary.period) !== canonicalJson(manifest.period) ||
      ledger.lines.length === 0 ||
      ledger.lines.some(
        (line) => line.sourceDecisionFact?.inputFingerprint !== value.sourceFingerprint,
      )
    )
      fail()
    const kinds = new Set<DecisionFactKind>(),
      captured = new Map<string, { id: string; fact: DecisionFact }>(),
      fixedMappings = new Map<string, Awaited<ReturnType<typeof mappings.getRevision>>>()
    const key = (ref: { sourceId: string; sourceRecordKey: string; sourceRevision: string }) =>
      canonicalJson([ref.sourceId, ref.sourceRecordKey, ref.sourceRevision])
    // 하나의 검증 안에서만 고정 fact를 source별로 묶습니다. 각 pin의 hash/id/시각 검사는 아래에서 유지합니다.
    const groups = new Map<string, DecisionFactCostPin[]>()
    for (const ref of [
      ...manifest.dependencies,
      ...manifest.lineages.flatMap((lineage) => lineage.revisions),
    ]) {
      const group = groups.get(ref.sourceId) ?? []
      group.push(ref)
      groups.set(ref.sourceId, group)
    }
    const prefetched = new Map<string, Awaited<ReturnType<typeof facts.getFact>>>()
    for (const [sourceId, refs] of groups) {
      const values = await facts.getFacts(value, sourceId, refs)
      refs.forEach((ref, index) => prefetched.set(key(ref), values[index] ?? null))
    }
    const pin = async (ref: DecisionFactCostPin & { id?: string }) => {
      const existing = captured.get(key(ref))
      if (existing) {
        if (
          existing.fact.payloadHash !== ref.payloadHash ||
          (ref.id !== undefined && existing.id !== ref.id)
        )
          fail()
        return existing
      }
      const row = prefetched.get(key(ref)) ?? null
      if (
        !row ||
        row.fact.payloadHash !== ref.payloadHash ||
        (ref.id !== undefined && row.id !== ref.id) ||
        Date.parse(row.ingestedAt) > Date.parse(value.capturedAt)
      )
        fail()
      kinds.add(row!.fact.kind)
      captured.set(key(ref), row!)
      return row!
    }
    for (const ref of manifest.mappings) {
      if (fixedMappings.has(ref.id)) fail()
      const mapping = await mappings.getRevision(value, ref.id)
      if (
        !mapping ||
        mapping.payloadHash !== ref.payloadHash ||
        Date.parse(mapping.createdAt) > Date.parse(value.capturedAt)
      )
        fail()
      for (const target of mapping!.segments.flatMap((v) => v.recipients)) {
        const fixed = await services.getRevision(value, target.serviceRevisionId)
        if (!fixed || fixed.entityId !== target.serviceId) fail()
      }
      fixedMappings.set(ref.id, mapping)
    }
    const entries: Awaited<ReturnType<ReadDecisionServiceInputs['execute']>>['entries'][number][] =
      []
    const missing = new Map<
      string,
      { sourceId: string; sourceRecordKey: string; sourceRevision: string }
    >()
    const dependencies = new Set(manifest.dependencies.map(key))
    if (dependencies.size !== manifest.dependencies.length) fail()
    for (const ref of manifest.dependencies) await pin(ref)
    for (const [index, lineage] of manifest.lineages.entries()) {
      const records = await Promise.all(lineage.revisions.map(pin))
      if (
        new Set(records.map((v) => v.id)).size !== records.length ||
        new Set(records.map((v) => v.fact.sourceId)).size !== 1
      )
        fail()
      const reconstructed = resolveDecisionFactLineage(
        value,
        records[0]!.fact.sourceId,
        records[0]!.fact,
        records.map((v) => v.fact),
      )
      if (
        reconstructed.state !== lineage.state ||
        canonicalJson(reconstructed.missingParents) !== canonicalJson(lineage.missingParents) ||
        canonicalJson(reconstructed.issues) !== canonicalJson(value.lineageIssues[index]) ||
        canonicalJson([...new Set(records.map((v) => v.fact.kind))].sort()) !==
          canonicalJson(lineage.kinds)
      )
        fail()
      const current = reconstructed.current,
        currentRow = current ? captured.get(key(current)) : null
      if ((currentRow?.id ?? null) !== lineage.capturedId) fail()
      const mapping = lineage.mapping === null ? null : fixedMappings.get(lineage.mapping.id)
      if (
        lineage.mapping &&
        (!mapping ||
          mapping.payloadHash !== lineage.mapping.payloadHash ||
          !current ||
          mapping.sourceId !== current.sourceId ||
          mapping.serviceKey !== current.serviceKey)
      )
        fail()
      if (
        lineage.syntheticDependency !==
        (reconstructed.syntheticDependency || (mapping?.syntheticDependency ?? false))
      )
        fail()
      entries.push({
        sourceId: records[0]!.fact.sourceId,
        state: lineage.state,
        kinds: lineage.kinds,
        syntheticDependency: lineage.syntheticDependency,
        lineage: {
          revisions: lineage.revisions,
          issues: reconstructed.issues,
          missingParents: lineage.missingParents,
        },
        capturedId: lineage.capturedId,
        fact: current,
        mapping: lineage.mapping,
        allocation: current ? evaluateDecisionFeedMapping(current, mapping ?? null) : null,
        issues: lineage.issues,
      })
      for (const parent of lineage.missingParents) {
        const arrived = await facts.getFact(value, records[0]!.fact.sourceId, parent)
        if (arrived) kinds.add(arrived.fact.kind)
      }
      for (const ref of current?.provenanceRefs ?? []) {
        if (!dependencies.has(key(ref))) missing.set(key(ref), ref)
      }
    }
    const expectedMissing = [...missing.entries()]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([, ref]) => ref)
    if (canonicalJson(expectedMissing) !== canonicalJson(value.missingDependencies)) fail()
    for (const ref of value.missingDependencies) {
      const row = prefetched.get(key(ref)) ?? null
      if (inserting && row) fail()
      // 미도착 근거가 나중에 도착해도 고정된 부재를 바꾸지 않으며 현재 종류 권한은 검사합니다.
      if (row) kinds.add(row.fact.kind)
    }
    for (const row of ledger!.lines) {
      const source = row.sourceDecisionFact!
      const found = captured.get(key(source.fact))
      if (
        !found ||
        found.id !== source.fact.recordId ||
        found.fact.payloadHash !== source.fact.payloadHash ||
        !fixedMappings.has(source.mapping.revisionId)
      )
        fail()
      for (const ref of [...source.dependencies, ...source.history]) {
        const record = captured.get(key(ref))
        if (!record || record.fact.payloadHash !== ref.payloadHash) fail()
      }
    }
    const synthetic =
      value.dataMode === 'demo' ||
      [...fixedMappings.values()].some((v) => v?.syntheticDependency) ||
      entries.some((v) => v.syntheticDependency) ||
      manifest.dependencies.some((ref) => captured.get(key(ref))!.fact.syntheticDependency)
    if (
      synthetic !== value.syntheticDependency ||
      new Set(manifest.backlog.map((v) => v.sourceId)).size !== manifest.backlog.length ||
      canonicalJson([...new Set([...fixedMappings.values()].map((v) => v!.sourceId))].sort()) !==
        canonicalJson(manifest.backlog.map((v) => v.sourceId).sort())
    )
      fail()
    const rebuiltSources: Awaited<ReturnType<ReadDecisionServiceInputs['execute']>> = {
      format: 'ai-cost-dashboard/decision-service-inputs',
      version: 1,
      organizationId: value.organizationId,
      dataMode: value.dataMode,
      service: manifest.service,
      period: manifest.period,
      coverage: 'mapped_sources_only',
      syntheticDependency: value.syntheticDependency,
      fingerprint: value.sourceFingerprint,
      inputManifestHash: value.sourceManifestHash,
      resultHash: value.sourceResultHash,
      inputManifest: manifest,
      entries,
      dependencies: manifest.dependencies.map((ref) => captured.get(key(ref))!),
      costs: [],
      sources: manifest.backlog.map((source) => ({
        ...source,
        dataThrough: null,
        lastAcceptedAt: value.capturedAt,
      })),
      warnings: [],
    }
    const costs = await (
      value.version === 1 ? calculateDecisionServiceCostsV1 : calculateDecisionServiceCosts
    )(
      rebuiltSources,
      value.costSelection,
      {
        actor: {
          kind: 'user',
          userId: value.createdBy,
          verifiedEmail: null,
          memberships: [],
          platformRoles: [],
        },
        requestId: 'fixed-input-snapshot',
        now: new Date(value.capturedAt),
      },
      new NodeSha256Hasher(),
      value.costEngineArtifactHash,
    )
    if (
      value.version === 2 &&
      (costs.view.version !== 2 ||
        canonicalJson(costs.ledger) !== canonicalJson(ledger) ||
        canonicalJson(costs.boundary) !== canonicalJson(boundary))
    )
      fail()
    if (canonicalJson(costs.view.exclusions) !== canonicalJson(value.costExclusions)) fail()
    return { value, references: decisionFactDataReferences(value, [...kinds]) }
  }
  async getByBoundary(scope: EnterpriseScope, boundaryRevisionId: string) {
    return (await this.getByBoundaryWithReferences(scope, boundaryRevisionId))?.snapshot ?? null
  }
  async getByBoundaryWithReferences(scope: EnterpriseScope, boundaryRevisionId: string) {
    assertEnterpriseScope(scope)
    assertEnterpriseUuid(boundaryRevisionId)
    const result = await this.database.execute(
      sql`select ledger_revision_id from enterprise_decision_input_snapshots where organization_id=${scope.organizationId}::uuid and data_mode=${scope.dataMode} and boundary_revision_id=${boundaryRevisionId}::uuid`,
    )
    if (result.rows.length > 1) throw new PlatformError('INTEGRITY_VIOLATION')
    const row = result.rows[0]
    if (!row) return null
    const value = await this.getByLedgerWithReferences(scope, String(row.ledger_revision_id))
    if (!value || value.snapshot.boundaryRevisionId !== boundaryRevisionId)
      throw new PlatformError('INTEGRITY_VIOLATION')
    return value
  }
  async getByLedger(scope: EnterpriseScope, ledgerRevisionId: string) {
    return (await this.getByLedgerWithReferences(scope, ledgerRevisionId))?.snapshot ?? null
  }
  async getByLedgerWithReferences(scope: EnterpriseScope, ledgerRevisionId: string) {
    assertEnterpriseScope(scope)
    assertEnterpriseUuid(ledgerRevisionId)
    const result = await this.database.execute(
      sql`select * from enterprise_decision_input_snapshots where organization_id=${scope.organizationId}::uuid and data_mode=${scope.dataMode} and ledger_revision_id=${ledgerRevisionId}::uuid`,
    )
    const row = result.rows[0] as Record<string, unknown> | undefined
    if (!row) return null
    const value = await parseDecisionServiceInputSnapshot(row.document)
    if (
      value.ledgerRevisionId !== row.ledger_revision_id ||
      value.organizationId !== row.organization_id ||
      value.dataMode !== row.data_mode ||
      value.boundaryRevisionId !== row.boundary_revision_id ||
      value.inputHash !== row.input_hash ||
      value.sourceManifestHash !== row.source_manifest_hash ||
      value.sourceFingerprint !== row.source_fingerprint ||
      value.payloadHash !== row.payload_hash ||
      value.createdBy !== row.created_by ||
      new Date(row.captured_at as string | Date).toISOString() !== value.capturedAt
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const validated = await this.validate(value)
    return { snapshot: validated.value, references: validated.references }
  }
  async requiredReferences(snapshot: DecisionServiceInputSnapshot) {
    return (await this.validate(snapshot)).references
  }
  async insert(snapshot: DecisionServiceInputSnapshot) {
    if (!this.writable) throw new PlatformError('INTEGRITY_VIOLATION')
    const { value } = await this.validate(snapshot, true)
    await this.database.execute(
      sql`insert into enterprise_decision_input_snapshots(ledger_revision_id,organization_id,data_mode,boundary_revision_id,input_hash,source_manifest_hash,source_fingerprint,payload_hash,document,captured_at,created_by) values(${value.ledgerRevisionId}::uuid,${value.organizationId}::uuid,${value.dataMode},${value.boundaryRevisionId}::uuid,${value.inputHash},${value.sourceManifestHash},${value.sourceFingerprint},${value.payloadHash},${JSON.stringify(value)}::jsonb,${new Date(value.capturedAt)},${value.createdBy}::uuid)`,
    )
  }
}
