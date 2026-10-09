import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID, createHash } from 'node:crypto'
import { createWorkloadMappingFixture } from './enterprise-workload-mapping'
import { seedWorkloadMappingEvidence } from './workload-mapping-evidence'
import { mappingSource } from './workload-mapping-fixtures'
import { evidenceBytes } from './enterprise-evidence'
import { createWorkloadMappingRoutes } from '@/infrastructure/http/routes/enterprise-workload-mapping-api'
import { createPublicLinkApiRoutes } from '@/infrastructure/http/routes/public-link-api'
import { createImportApiRoute } from '@/infrastructure/http/routes/import-api'
import { createEnterpriseEvidenceRoutes } from '@/infrastructure/http/routes/enterprise-evidence-api'
import { BundledEnterprisePublicEvidenceReader } from '@/infrastructure/enterprise/bundled-public-evidence-reader'
import { DrizzleEnterpriseCurrentAccessReader } from '@/infrastructure/db/repositories/enterprise-current-access-reader'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type { AuditAction } from '@/domain/platform/audit/audit-action'
import type { WorkloadRegistration } from '@/domain/enterprise/workload-mapping'

export const SECURITY_RAW = new TextDecoder().decode(evidenceBytes)
export const securityHash = (text: string | Uint8Array) =>
  createHash('sha256').update(text).digest('hex')

/** 실제 고정 공개자료와 실제 DB adapter, 합성 조직/역할/원문을 구분합니다. */
export async function createSecurityFullOracleFixture() {
  const f = await createWorkloadMappingFixture()
  const evidence = await seedWorkloadMappingEvidence(f)
  const mapping = createWorkloadMappingRoutes(f.deps)
  const sharing = createPublicLinkApiRoutes({
    ...f.projectDeps,
    tokens: {
      randomToken: async () => Buffer.from(randomUUID()).toString('base64url').slice(0, 43),
    },
  })
  const imports = createImportApiRoute(f.projectDeps)
  const evidenceRoutes = createEnterpriseEvidenceRoutes({
    ...f.deps,
    evidenceUow: f.unitOfWork,
    evidenceReadUow: f.unitOfWork,
    currentAccess: new DrizzleEnterpriseCurrentAccessReader(f.database.db),
    clock: { now: () => f.context.now.toISOString() },
    evidenceWriterEnabled: true,
    publicEvidence: new BundledEnterprisePublicEvidenceReader(),
    recordEvidenceAudit: (ctx, event, audit) =>
      recordAuditEvent(ctx, { ...event, action: event.action as AuditAction }, audit),
  })
  async function registrationFields() {
    const source = await f.unitOfWork.readSnapshot((tx) =>
      tx.workloadMappings.readScenarioSource(f.scope, {
        projectId: f.project.id,
        scenarioRevisionId: f.saved.revision.id,
      }),
    )
    if (!source) throw new Error('합성 scenario source 누락')
    return {
      projectId: f.project.id,
      scenarioRevisionId: f.saved.revision.id,
      expectedScenarioHeadRevisionId: source.scenarioHeadRevisionId!,
      expectedInputHash: source.inputHash,
      templateWorkloadId: source.templateWorkloadIds[0]!,
      quantity: mappingSource.quantity,
      assumptionReason: '격리 시험의 명시적 합성 가정',
    }
  }
  const bindingFields = (registration: WorkloadRegistration) => ({
    projectId: registration.projectId,
    projectWorkloadId: registration.projectWorkloadId,
    scenarioRevisionId: registration.scenarioRevisionId,
    allocations: [
      {
        serviceId: f.services[0]!.service.id,
        serviceRevisionId: f.services[0]!.revision.id,
        quantity: '100',
        share: '1',
      },
    ],
    unallocatedQuantity: '0',
    unallocatedShare: '0',
    evidence: evidence.refs.slice(0, 1),
    splitPolicyRevisionId: null,
  })
  async function businessCounts() {
    const rows = await f.database.client.query<{ counts: unknown }>(
      "select json_build_object('scenarios',(select count(*) from scenarios),'revisions',(select count(*) from scenario_revisions),'runs',(select count(*) from calculation_runs),'registrations',(select count(*) from project_workload_registration_revisions),'bindings',(select count(*) from service_workload_bindings),'bindingRevisions',(select count(*) from service_workload_binding_revisions),'allocations',(select count(*) from service_workload_allocations),'audit',(select count(*) from audit_events)) as counts",
    )
    return rows.rows[0]!.counts
  }
  return {
    ...f,
    evidence,
    mapping,
    sharing,
    imports,
    evidenceRoutes,
    registrationFields,
    bindingFields,
    businessCounts,
  }
}

/** 로컬 실행 자료이며 토큰·외부 자격 증명은 기록하지 않습니다. */
export async function securityProof(id: string, observed: unknown) {
  const directory = join(process.cwd(), '.data', 'evidence-acceptance-v1-v2-followup', 'security')
  await mkdir(directory, { recursive: true })
  await writeFile(
    join(directory, id + '.json'),
    JSON.stringify(
      {
        id,
        productBaseline: '4100210013e64103328e4c6eef8b3bf8d2f8f419',
        actual:
          'typed HTTP factory / real UoW / migrated memory PGlite; durable reopening oracle is separate / fixed bundled public',
        mock: 'synthetic organization, identity, raw text and quantity',
        observed,
      },
      null,
      2,
    ) + '\n',
    'utf8',
  )
}
