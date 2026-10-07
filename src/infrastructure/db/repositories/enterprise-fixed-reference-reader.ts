import 'server-only'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { sql } from 'drizzle-orm'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { normalizeRevisionInput } from '@/application/scenario/normalize-scenario-input'
import { scenarioInputSchema } from '@/infrastructure/persistence/scenario-schema'
import type { EnterpriseDataKind, EnterpriseDataReference } from '@/application/enterprise/access'
import type {
  CalculationRunReference,
  EnterpriseFixedCalculationReference,
  EnterpriseFixedReferenceReader,
} from '@/application/enterprise/ports/fixed-reference-reader'
import { PlatformError } from '@/application/platform/platform-errors'
import { assertFixedEvaluationRunRef } from '@/domain/enterprise/alternative'
import { assertEnterpriseScope, type EnterpriseScope } from '@/domain/enterprise/context'
import { parseResultDocument } from '@/infrastructure/persistence/result-document-schema'
import { enterpriseUuidSchema } from '@/infrastructure/persistence/enterprise-context-schema'
import { DrizzleBusinessServiceRepository } from './business-service-repository'
import type { PlatformDatabase } from './platform-database'

const hash = z.string().regex(/^[a-f0-9]{64}$/)
const manifestSchema = z.strictObject({
  scenarioRevisionId: enterpriseUuidSchema,
  catalogReleaseId: z.string().min(1).max(200),
  publicReleaseId: z.string().min(1).max(200).optional(),
  contractReleaseId: z.string().min(1).max(200).nullable(),
  resolvedReferenceRevisionIds: z.array(z.string().min(1).max(500)).max(1000),
  engineVersion: z.string().min(1).max(100),
  engineArtifactHash: z.string().min(1).max(200),
  exchangeRateRevisionId: z.string().min(1).max(200).nullable(),
  valuationDate: z.string().min(1).max(100),
  projectionPolicy: z.literal('constant_at_valuation'),
  inputHash: hash.nullable(),
})
const sameId = (a: unknown, b: unknown) => String(a).toLowerCase() === String(b).toLowerCase()
const digest = (value: unknown) => createHash('sha256').update(canonicalJson(value)).digest('hex')

export class DrizzleEnterpriseFixedReferenceReader implements EnterpriseFixedReferenceReader {
  constructor(private readonly database: PlatformDatabase) {}
  async readCalculationRun(
    scope: EnterpriseScope,
    ref: CalculationRunReference,
  ): Promise<EnterpriseFixedCalculationReference> {
    assertEnterpriseScope(scope)
    assertFixedEvaluationRunRef(ref)
    const rows = await this.database.execute(
      sql`select r.*,s.input as scenario_input,s.input_hash as scenario_input_hash from calculation_runs r join scenario_revisions s on s.id=r.revision_id and s.organization_id=r.organization_id where r.id=${ref.calculationRunId} and r.organization_id=${scope.organizationId} and r.revision_id=${ref.scenarioRevisionId}`,
    )
    const row = rows.rows[0]
    if (!row) throw new PlatformError('NOT_FOUND')
    if (
      row.status !== 'completed' ||
      row.calculation_kind !== 'report' ||
      row.result_hash !== ref.resultHash ||
      row.result_document === null
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const parsed = manifestSchema.safeParse(row.manifest)
    if (!parsed.success)
      throw new PlatformError(
        'UNSUPPORTED_SCHEMA_VERSION',
        '기존 계산 manifest의 보호 자료 범위를 확인할 수 없습니다.',
      )
    const manifest = parsed.data
    const document = parseResultDocument(row.result_document)
    const original = scenarioInputSchema.safeParse(row.scenario_input)
    if (!original.success) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    if (
      digest(Object.fromEntries(Object.entries(document).filter(([key]) => key !== 'scenario'))) !==
        ref.resultHash ||
      !sameId(manifest.scenarioRevisionId, ref.scenarioRevisionId) ||
      manifest.catalogReleaseId !== row.catalog_release_id ||
      manifest.catalogReleaseId !== document.scenario.releaseId ||
      manifest.engineVersion !== row.engine_version ||
      document.record.engineVersion !== row.engine_version ||
      document.version !== row.result_schema_version ||
      manifest.engineArtifactHash !== row.engine_artifact_hash ||
      manifest.inputHash !== row.input_hash ||
      document.record.inputHash !== row.input_hash ||
      document.record.runId !== row.calculation_key ||
      canonicalJson(normalizeRevisionInput(document.scenario)) !==
        canonicalJson(normalizeRevisionInput(original.data)) ||
      digest(normalizeRevisionInput(original.data)) !== row.scenario_input_hash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const references = new Map<string, EnterpriseDataReference>()
    const add = (
      sourceScope: unknown,
      organizationId: unknown,
      dataKind: EnterpriseDataKind,
    ): void => {
      if (sourceScope === 'public' && organizationId === null) {
        references.set('public', { kind: 'public' })
        return
      }
      if (sourceScope !== 'organization' || !sameId(organizationId, scope.organizationId))
        throw new PlatformError('NOT_FOUND')
      references.set(dataKind, {
        kind: 'organization',
        organizationId: scope.organizationId,
        dataKind,
      })
    }
    const release = async (id: string, expectedHash?: string) => {
      const result = await this.database.execute(
        sql`select scope,organization_id,content_hash from reference_releases where id=${id}`,
      )
      const source = result.rows[0]
      if (!source || (expectedHash !== undefined && source.content_hash !== expectedHash))
        throw new PlatformError('INTEGRITY_VIOLATION')
      add(source.scope, source.organization_id, 'price_contract')
    }
    const releases = new Set([
      manifest.catalogReleaseId,
      manifest.publicReleaseId ?? manifest.catalogReleaseId,
      ...(manifest.contractReleaseId === null ? [] : [manifest.contractReleaseId]),
    ])
    for (const id of releases) await release(id)
    for (const item of manifest.resolvedReferenceRevisionIds) {
      const match = /^release:(.+)@([a-f0-9]{64})$/.exec(item)
      if (!match)
        throw new PlatformError(
          'UNSUPPORTED_SCHEMA_VERSION',
          '고정 참조 종류의 범위 해석이 필요합니다.',
        )
      await release(match[1]!, match[2]!)
    }
    const scenarioReferences = document.scenario.references
    if (
      scenarioReferences !== undefined &&
      (scenarioReferences.publicReleaseId !==
        (manifest.publicReleaseId ?? manifest.catalogReleaseId) ||
        scenarioReferences.contractReleaseId !== manifest.contractReleaseId)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const selectedFx = scenarioReferences?.exchangeRateRevisionId ?? null
    if (selectedFx !== null) {
      if (manifest.exchangeRateRevisionId !== selectedFx)
        throw new PlatformError('INTEGRITY_VIOLATION')
      const fx = await this.database.execute(
        sql`select scope,organization_id from reference_revisions where id=${selectedFx} and kind='fx'`,
      )
      if (!fx.rows[0]) throw new PlatformError('INTEGRITY_VIOLATION')
      add(fx.rows[0].scope, fx.rows[0].organization_id, 'organization_reference')
    } else if (
      manifest.exchangeRateRevisionId !== null &&
      !manifest.exchangeRateRevisionId.startsWith('release:') &&
      manifest.exchangeRateRevisionId !== 'user-input'
    )
      throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    for (const selection of scenarioReferences?.modelPerformanceSelections ?? []) {
      const publications = await this.database.execute(
        sql`select p.scope_key,p.organization_id from model_performance_publications p join reference_revisions r on r.id=p.revision_id and r.scope_key=p.scope_key where p.snapshot_id=${selection.snapshotId} and r.content_hash=${selection.snapshotHash}`,
      )
      if (publications.rows.length !== 1)
        throw new PlatformError(
          'UNSUPPORTED_SCHEMA_VERSION',
          '성능 스냅숏의 고정 범위 확인이 필요합니다.',
        )
      const publication = publications.rows[0]!
      add(
        publication.scope_key === 'public' ? 'public' : 'organization',
        publication.organization_id,
        'measurement',
      )
    }
    if (document.version === 2) {
      for (const price of document.decisionEvidence.priceApplications.flatMap(
        (application) => application.resolvedPrices,
      )) {
        if (!enterpriseUuidSchema.safeParse(price.id).success) {
          if (price.scope.kind !== 'public') throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
          continue
        }
        const prices = await this.database.execute(
          sql`select scope,organization_id from reference_revisions where id=${price.id} and kind='price'`,
        )
        if (!prices.rows[0]) {
          if (price.scope.kind !== 'public') throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
          continue
        }
        add(prices.rows[0].scope, prices.rows[0].organization_id, 'price_contract')
      }
    }
    const classification = await this.classification(
      scope,
      ref.scenarioRevisionId,
      String(row.scenario_input_hash),
      document.scenario.workloads.map((workload) => workload.workloadId),
      ref.classificationBindingRevisionIds,
    )
    if (classification.status === 'classified') {
      const services = new DrizzleBusinessServiceRepository(this.database)
      for (const bindingId of classification.reviewedBindingRevisionIds) {
        const binding = await services.getWorkloadBindingRevision(scope, bindingId)
        if (!binding) throw new PlatformError('INTEGRITY_VIOLATION')
        for (const evidence of binding.evidence) {
          const dataKind: EnterpriseDataKind =
            evidence.dataType === 'organization_invoice'
              ? 'billing'
              : ['telemetry', 'labor_record', 'public_benchmark'].includes(evidence.dataType)
                ? 'measurement'
                : evidence.dataType === 'commercial_contract'
                  ? 'commercial_contract'
                  : evidence.dataType === 'official_price'
                    ? 'price_contract'
                    : 'organization_reference'
          add(
            evidence.scope,
            evidence.scope === 'public' ? null : evidence.organizationId,
            dataKind,
          )
        }
      }
    }
    return {
      ref:
        classification.status === 'classified'
          ? { ...ref, classificationBindingRevisionIds: classification.reviewedBindingRevisionIds }
          : { ...ref },
      document,
      manifest,
      dataReferences: [...references.values()],
      classification,
    }
  }
  private async classification(
    scope: EnterpriseScope,
    revisionId: string,
    inputHash: string,
    workloadIds: readonly string[],
    pinnedBindingIds?: readonly string[],
  ): Promise<EnterpriseFixedCalculationReference['classification']> {
    const unclassified = {
      status: 'unclassified' as const,
      reasonCode: 'LEGACY_RUN_CLASSIFICATION_REQUIRED' as const,
    }
    if (workloadIds.length === 0) return unclassified
    const services = new DrizzleBusinessServiceRepository(this.database)
    if (pinnedBindingIds !== undefined) {
      if (pinnedBindingIds.length !== workloadIds.length) return unclassified
      const pinned = await Promise.all(
        pinnedBindingIds.map((id) => services.getWorkloadBindingRevision(scope, id)),
      )
      if (
        pinned.some(
          (binding) =>
            binding === null ||
            binding.scenarioRevisionId !== revisionId ||
            !workloadIds.includes(binding.templateWorkloadId) ||
            binding.evidence.length === 0,
        ) ||
        new Set(pinned.map((binding) => binding?.templateWorkloadId)).size !== workloadIds.length
      )
        return unclassified
      for (const binding of pinned) {
        const source = await this.database.execute(
          sql`select source_input_hash from project_workload_mappings where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and scenario_revision_id=${revisionId} and project_workload_id=${binding!.projectWorkloadId}`,
        )
        if (source.rows[0]?.source_input_hash !== inputHash)
          throw new PlatformError('INTEGRITY_VIOLATION')
      }
      if (
        scope.dataMode !== 'demo' &&
        !pinned.some((binding) =>
          binding?.evidence.some((ref) => ref.dataType === 'synthetic_fixture'),
        )
      )
        return unclassified
      return {
        status: 'classified',
        dataMode: scope.dataMode,
        syntheticDependency: true,
        reviewedBindingRevisionIds: [...pinnedBindingIds].sort(),
      }
    }
    const rows = await this.database.execute(
      sql`select m.template_workload_id,m.source_input_hash,b.current_revision_id from project_workload_mappings m left join service_workload_bindings b on b.organization_id=m.organization_id and b.data_mode=m.data_mode and b.project_workload_id=m.project_workload_id and b.scenario_revision_id=m.scenario_revision_id where m.organization_id=${scope.organizationId} and m.scenario_revision_id=${revisionId} and m.data_mode=${scope.dataMode}`,
    )
    if (
      rows.rows.length !== workloadIds.length ||
      rows.rows.some(
        (row) =>
          !workloadIds.includes(String(row.template_workload_id)) ||
          row.source_input_hash !== inputHash ||
          row.current_revision_id === null,
      )
    )
      return unclassified
    const bindings = await Promise.all(
      rows.rows.map((row) =>
        services.getWorkloadBindingRevision(scope, String(row.current_revision_id)),
      ),
    )
    if (bindings.some((binding) => binding === null || binding.evidence.length === 0))
      return unclassified
    const synthetic =
      scope.dataMode === 'demo' ||
      bindings.some((binding) =>
        binding?.evidence.some((ref) => ref.dataType === 'synthetic_fixture'),
      )
    if (!synthetic) return unclassified
    return {
      status: 'classified',
      dataMode: scope.dataMode,
      syntheticDependency: true,
      reviewedBindingRevisionIds: bindings.map((binding) => binding!.id).sort(),
    }
  }
}
