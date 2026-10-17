import { readTcaProjectionBindings } from '@/application/tca/fixed-projections'
import { readTcaSupportBindings } from '@/application/tca/fixed-support-charges'
import { DrizzleSupportChargeRepository } from './support-charge-repository'
import { DrizzleLegacyPlanProjectionRepository } from './legacy-plan-projection-repository'
import 'server-only'
import { memoReadonlyFixedProof } from '../readonly-query-snapshot'
import { TCA_ENGINE_ARTIFACT_HASH } from '@/application/tca/engine-artifact'
import { createHash } from 'node:crypto'
import { sql } from 'drizzle-orm'
import type {
  TcaEvaluationRecord,
  TcaEvaluationRepository,
} from '@/application/tca/ports/tca-evaluation-repository'
import { TCA_ENGINE_VERSION, TCA_POLICY_VERSION } from '@/application/tca/documents'
import { reproduceTcaForArtifact } from '@/infrastructure/tca/engine-artifact-registry'
import { readTcaEvidenceBindings, type TcaFixedEvidence } from '@/application/tca/fixed-evidence'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  assertEnterpriseScope,
  assertEnterpriseTimestamp,
  assertEnterpriseUuid,
  assertSameEnterpriseScope,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import { parseTcaResultDocument } from '@/infrastructure/persistence/tca-result-schema'
import { parseEnterpriseStoredDocument } from '@/infrastructure/persistence/enterprise-document-registry'
import { DrizzleCostLedgerRepository } from './tca-ledger-repository'
import { DrizzleEnterpriseMeasurementRepository } from './enterprise-measurement-repository'
import { DrizzleEnterpriseEvidenceRepository } from './enterprise-evidence-repository'
import type { PlatformDatabase } from './platform-database'
import { readTcaPublicTailLatency } from '@/application/tca/public-tail-latency'
import { FixedEnterprisePublicObservationReader } from '@/infrastructure/enterprise/fixed-public-observation-reader'
import { DrizzleSharedResourceAllocationReader } from './tca-shared-resource-allocation-reader'
import { sharedResourceReferences } from '@/application/tca/shared-resource-allocation-source'
import { DrizzleEnterpriseCurrentAccessReader } from './enterprise-current-access-reader'

type Row = Record<string, unknown>
const same = (a: unknown, b: unknown) => String(a).toLowerCase() === String(b).toLowerCase()
const hasher = {
  sha256Hex: async (value: string) => createHash('sha256').update(value).digest('hex'),
}

/** 신규 TC 실행만 저장한다. 구형 calculation_runs와 현재 표시 projection을 섞지 않는다. */
export class DrizzleTcaEvaluationRepository implements TcaEvaluationRepository {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly writable = false,
  ) {}
  private async verify(record: TcaEvaluationRecord) {
    assertEnterpriseScope(record)
    assertEnterpriseUuid(record.id, 'id')
    assertEnterpriseUuid(record.createdBy, 'createdBy')
    assertEnterpriseTimestamp(record.createdAt, 'createdAt')
    const document = parseEnterpriseStoredDocument(record.document)
    if (document.format !== 'ai-cost-dashboard/result' || document.version !== 3)
      throw new PlatformError('INTEGRITY_VIOLATION')
    assertSameEnterpriseScope(record, document.scenario.tca)
    const manifest = document.inputManifest
    const ledgers = new DrizzleCostLedgerRepository(this.database)
    const boundary = await ledgers.getBoundaryRevision(record, manifest.boundaryRevisionId)
    const ledger = await ledgers.getLedgerRevision(record, manifest.ledgerRevisionId)
    if (boundary === null || ledger === null) throw new PlatformError('INTEGRITY_VIOLATION')
    const definition =
      manifest.outcomeDefinition === null
        ? null
        : await new DrizzleEnterpriseMeasurementRepository(this.database).getOutcomeDefinition(
            record,
            manifest.outcomeDefinition.id,
          )
    if (
      manifest.outcomeDefinition !== null &&
      (definition === null || definition.payloadHash !== manifest.outcomeDefinition.hash)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const evidenceRepository = new DrizzleEnterpriseEvidenceRepository(this.database)
    const bindings = await readTcaEvidenceBindings(evidenceRepository, boundary, ledger.lines)
    const evidenceBindings: TcaFixedEvidence[] = []
    for (const fixed of bindings) {
      const pin = manifest.evidenceBindings.find(
        (entry) =>
          entry.lineRevisionId === fixed.lineRevisionId &&
          canonicalJson(entry.ref) === canonicalJson(fixed.ref),
      )
      if (pin === undefined) throw new PlatformError('INTEGRITY_VIOLATION')
      const processingRights = await evidenceRepository.getRightsRevision(
        fixed.binding.source.context,
        pin.processingRights.id,
      )
      if (processingRights === null || processingRights.payloadHash !== pin.processingRights.hash)
        throw new PlatformError('INTEGRITY_VIOLATION')
      evidenceBindings.push({ ...fixed, processingRights })
    }
    const projectionBindings = await readTcaProjectionBindings(
      new DrizzleLegacyPlanProjectionRepository(this.database),
      ledger.lines,
    )
    const supportBindings = await readTcaSupportBindings(
      new DrizzleSupportChargeRepository(this.database),
      ledgers,
      ledger.lines,
      async (sourceBoundary, sourceLedger) => {
        const rawBindings = await readTcaEvidenceBindings(
          evidenceRepository,
          sourceBoundary,
          sourceLedger.lines,
        )
        const pin = manifest.supportBindings?.find(
          (entry) => entry.sourceLedger.id === sourceLedger.id,
        )
        if (!pin) throw new PlatformError('INTEGRITY_VIOLATION')
        const evidenceBindings: TcaFixedEvidence[] = []
        for (const fixed of rawBindings) {
          const evidencePin = pin.sourceEvidenceBindings.find(
            (entry) =>
              entry.lineRevisionId === fixed.lineRevisionId &&
              canonicalJson(entry.ref) === canonicalJson(fixed.ref),
          )
          if (!evidencePin) throw new PlatformError('INTEGRITY_VIOLATION')
          const processingRights = await evidenceRepository.getRightsRevision(
            fixed.binding.source.context,
            evidencePin.processingRights.id,
          )
          if (
            !processingRights ||
            processingRights.payloadHash !== evidencePin.processingRights.hash
          )
            throw new PlatformError('INTEGRITY_VIOLATION')
          evidenceBindings.push({ ...fixed, processingRights })
        }
        return {
          evidenceBindings,
          projectionBindings: await readTcaProjectionBindings(
            new DrizzleLegacyPlanProjectionRepository(this.database),
            sourceLedger.lines,
          ),
        }
      },
    )
    let reproduced = await reproduceTcaForArtifact(
      document,
      {
        input: document.scenario,
        boundary,
        ledger,
        definition,
        evidenceBindings,
        projectionBindings,
        supportBindings,
        ...(document.scenario.tca.publicTailLatency === undefined
          ? {}
          : {
              publicTailLatency: await readTcaPublicTailLatency(
                new FixedEnterprisePublicObservationReader(),
                document.scenario.tca.publicTailLatency,
              ),
            }),
      },
      hasher,
    )
    if (document.engineArtifactHash === undefined) {
      const { engineArtifactHash: _artifact, ...historic } = reproduced
      const { engineArtifactHash: _manifestArtifact, ...inputManifest } = historic.inputManifest
      void _artifact
      void _manifestArtifact
      const inputHash = await hasher.sha256Hex(canonicalJson(inputManifest))
      const fingerprint = await hasher.sha256Hex(
        canonicalJson({
          engineVersion: historic.engineVersion,
          policyVersion: historic.policyVersion,
          inputHash,
          resultHash: historic.resultHash,
        }),
      )
      reproduced = { ...historic, inputManifest, inputHash, fingerprint }
    }
    if (canonicalJson(reproduced) !== canonicalJson(document))
      throw new PlatformError('INTEGRITY_VIOLATION')
    return { document, definition, boundary, ledger }
  }
  async insert(record: TcaEvaluationRecord): Promise<void> {
    if (!this.writable) throw new Error('TC 실행 저장은 쓰기 transaction에만 허용합니다.')
    const { document, definition, boundary, ledger } = await this.verify(record)
    if (document.engineArtifactHash !== TCA_ENGINE_ARTIFACT_HASH)
      throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    const m = document.inputManifest
    const shared = new DrizzleSharedResourceAllocationReader(this.database)
    const sourceLedgers = [{ boundary, ledger }]
    for (const support of m.supportBindings ?? []) {
      const ledgers = new DrizzleCostLedgerRepository(this.database)
      const sourceLedger = await ledgers.getLedgerRevision(record, support.sourceLedger.id)
      const sourceBoundary = sourceLedger
        ? await ledgers.getBoundaryRevision(record, sourceLedger.boundaryRevisionId)
        : null
      if (!sourceLedger || !sourceBoundary) throw new PlatformError('INTEGRITY_VIOLATION')
      sourceLedgers.push({ boundary: sourceBoundary, ledger: sourceLedger })
    }
    for (const source of sourceLedgers) {
      const ledgers = new DrizzleCostLedgerRepository(this.database)
      await ledgers.validateEconomicEvents(source.ledger)
      await ledgers.validateProviderInputs(
        source.boundary,
        source.ledger.lines,
        'process',
        record.createdAt,
      )
      await ledgers.validateLegacyServiceMappings(
        source.boundary,
        source.ledger.lines,
        'process',
        record.createdAt,
      )
    }
    for (const source of sourceLedgers)
      for (const line of source.ledger.lines)
        if (line.scope.kind === 'shared_pool') {
          const fixed = await shared.verifyLine(source.boundary, line, hasher)
          await new DrizzleEnterpriseCurrentAccessReader(this.database, true).requireWriteAccess({
            actor: {
              kind: 'user',
              userId: record.createdBy,
              verifiedEmail: null,
              memberships: [],
              platformRoles: [],
            },
            organizationId: record.organizationId,
            action: 'enterprise.read',
            references: sharedResourceReferences(fixed),
          })
        }
    const projectionRepository = new DrizzleLegacyPlanProjectionRepository(this.database)
    for (const pin of [
      ...(m.projectionBindings ?? []),
      ...(m.supportBindings?.flatMap((support) => support.sourceProjectionBindings) ?? []),
    ]) {
      const p = await projectionRepository.getById(record, pin.projection.id)
      if (!p || p.payloadHash !== pin.projection.hash)
        throw new PlatformError('INTEGRITY_VIOLATION')
      await projectionRepository.requireCurrentProcessing(p, record.createdBy)
    }
    const evidence = new DrizzleEnterpriseEvidenceRepository(this.database, true)
    for (const entry of [
      ...m.evidenceBindings,
      ...(m.supportBindings?.flatMap((support) => support.sourceEvidenceBindings) ?? []),
    ]) {
      const context =
        entry.ref.scope === 'public'
          ? { scope: 'public' as const }
          : {
              scope: 'organization' as const,
              organizationId: record.organizationId,
              dataMode: record.dataMode,
            }
      const currentRights = await evidence.requireCurrentRights(
        context,
        entry.source.id,
        ['read', 'process', 'internal_report'],
        record.createdAt,
      )
      if (
        currentRights.id !== entry.processingRights.id ||
        currentRights.payloadHash !== entry.processingRights.hash
      )
        throw new PlatformError('STALE_REVISION')
    }
    await this.database.execute(sql`insert into tca_evaluations
      (id,organization_id,data_mode,boundary_revision_id,ledger_revision_id,definition_revision_id,definition_service_id,engine_version,policy_version,input_hash,result_hash,fingerprint,document,created_by,created_at)
      values (${record.id},${record.organizationId},${record.dataMode},${m.boundaryRevisionId},${m.ledgerRevisionId},${m.outcomeDefinition?.id ?? null},${definition?.serviceId ?? null},${document.engineVersion},${document.policyVersion},${document.inputHash},${document.resultHash},${document.fingerprint},${JSON.stringify(document)}::jsonb,${record.createdBy},${new Date(record.createdAt)})`)
  }
  private async read(row: Row): Promise<TcaEvaluationRecord> {
    const record: TcaEvaluationRecord = {
      id: String(row.id),
      organizationId: String(row.organization_id),
      dataMode: row.data_mode === 'demo' ? 'demo' : 'customer',
      createdBy: String(row.created_by),
      createdAt: new Date(row.created_at as Date | string).toISOString(),
      document: parseTcaResultDocument(row.document),
    }
    const { document, definition } = await this.verify(record)
    const m = document.inputManifest
    if (
      !['demo', 'customer'].includes(String(row.data_mode)) ||
      !same(row.boundary_revision_id, m.boundaryRevisionId) ||
      !same(row.ledger_revision_id, m.ledgerRevisionId) ||
      !same(row.definition_revision_id, m.outcomeDefinition?.id ?? null) ||
      !same(row.definition_service_id, definition?.serviceId ?? null) ||
      row.engine_version !== document.engineVersion ||
      row.policy_version !== document.policyVersion ||
      row.input_hash !== document.inputHash ||
      row.result_hash !== document.resultHash ||
      row.fingerprint !== document.fingerprint
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return record
  }
  async getById(scope: EnterpriseScope, id: string): Promise<TcaEvaluationRecord | null> {
    const result = await this.database.execute(
      sql`select * from tca_evaluations where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${id}`,
    )
    const row = result.rows[0]
    return row === undefined
      ? null
      : memoReadonlyFixedProof(this.database, 'tca', row, () => this.read(row))
  }
  async findByInputHash(
    scope: EnterpriseScope,
    inputHash: string,
  ): Promise<TcaEvaluationRecord | null> {
    const result = await this.database.execute(
      sql`select * from tca_evaluations where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and engine_version=${TCA_ENGINE_VERSION} and policy_version=${TCA_POLICY_VERSION} and input_hash=${inputHash}`,
    )
    const row = result.rows[0]
    return row === undefined
      ? null
      : memoReadonlyFixedProof(this.database, 'tca', row, () => this.read(row))
  }
}
