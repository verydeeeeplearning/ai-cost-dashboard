import { DrizzleBillingScopeMappingRepository } from './repositories/billing-scope-mapping-repository'
import { DrizzleBillingLedgerMaterializationRepository } from './repositories/billing-ledger-materialization-repository'
import { DrizzleCustomerReviewMaterialResolver } from './repositories/customer-review-material-resolver'
import { DrizzleCustomerReviewMaterialRepository } from './repositories/customer-review-material-repository'
import { DrizzleCustomerReviewNativeDispatcher } from './repositories/customer-review-native-dispatcher'
import { DrizzleLegacyPlanProjectionRepository } from './repositories/legacy-plan-projection-repository'
import { DrizzleCustomerReviewRepository } from './repositories/customer-review-repository'
import { DrizzleSupportChargeRepository } from './repositories/support-charge-repository'
import 'server-only'
// CLI 전용 DB 백업·격리 복원 도구다. 계층 검사가 앱 코드의 가져오기를 거부한다.
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from 'node:crypto'
import { spawn } from 'node:child_process'
import { gzipSync, gunzipSync } from 'node:zlib'
import { Client } from 'pg'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { z } from 'zod'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { parseResultDocument } from '@/infrastructure/persistence/result-document-schema'
import { resultHashOf } from '@/application/platform/calculation/result-hash'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { parsePlatformConfig } from '@/infrastructure/config/platform-config'
import { DrizzleBusinessServiceRepository } from './repositories/business-service-repository'
import { DrizzleDecisionCaseRepository } from './repositories/decision-case-repository'
import { DrizzleEnterpriseEvaluationRepository } from './repositories/enterprise-evaluation-repository'
import { DrizzleEnterpriseMeasurementRepository } from './repositories/enterprise-measurement-repository'
import { DrizzleTcaEvaluationRepository } from './repositories/tca-evaluation-repository'
import { DrizzleCostLedgerRepository } from './repositories/tca-ledger-repository'
import { DrizzleEnterpriseInvestmentPlanRepository } from './repositories/enterprise-investment-plan-repository'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { DrizzleEnterpriseObservationRepository } from './repositories/enterprise-observation-repository'
import type { ObservationKind } from '@/domain/enterprise/observation-record'
import { DrizzleEnterpriseOperatingRepository } from './repositories/enterprise-operating-repository'
import { createEnterpriseReadPorts } from './enterprise-unit-of-work'
import { DrizzleWorkloadMappingRepository } from './repositories/workload-mapping-repository'
import { DrizzleWorkloadSplitPolicyRepository } from './repositories/workload-split-policy-repository'
import { DrizzleEnterpriseReviewReader } from './repositories/enterprise-review-reader'
import { DrizzleEnterpriseReviewExportRepository } from './repositories/enterprise-review-export-repository'
import { DrizzleEnterpriseReviewShareRepository } from './repositories/enterprise-review-share-repository'
import { DrizzleEnterpriseEvidenceRepository } from './repositories/enterprise-evidence-repository'
import { DrizzleEvidenceRetentionRepository } from './repositories/evidence-retention-repository'
import { DrizzleProviderOfferingRepository } from './repositories/provider-offering-repository'

const MAGIC = Buffer.from('ACDBBACK1')
const MAX_SQL_BYTES = 512 * 1024 * 1024
// ponytail: SQL과 암호화 자료를 메모리에 보관한다. 512MiB를 넘으면, 스트림 백업과 별도 복원 DB로 전환한다.
const HEX = /^[0-9a-f]{64}$/
const DUMP_ARGS = [
  '--format=plain',
  '--inserts',
  '--no-owner',
  '--no-privileges',
  '--schema=public',
  '--schema=drizzle',
  '--no-password',
  '--lock-wait-timeout=5s',
]
const payloadSchema = z.strictObject({
  version: z.literal(1),
  createdAt: z.iso.datetime(),
  sql: z.string().min(1).max(MAX_SQL_BYTES),
  snapshot: z.strictObject({
    tables: z.array(
      z.strictObject({
        schema: z.enum(['public', 'drizzle']),
        name: z.string().min(1).max(63),
        count: z.number().int().nonnegative(),
        contentHash: z.string().regex(HEX),
      }),
    ),
    constraintsHash: z.string().regex(HEX),
  }),
})
export type BackupPayload = z.infer<typeof payloadSchema>
export type BackupSnapshot = BackupPayload['snapshot']
type ReadRows = (query: string) => Promise<readonly Record<string, unknown>[]>
const hash = (value: string | Buffer) => createHash('sha256').update(value).digest('hex')

function requirePassphrase(passphrase: string): void {
  if (passphrase.length < 20) throw new Error('백업 암호는 20자 이상이어야 한다.')
}
export function encryptBackup(payload: BackupPayload, passphrase: string): Buffer {
  requirePassphrase(passphrase)
  const value = payloadSchema.parse(payload)
  if (Buffer.byteLength(value.sql, 'utf8') > MAX_SQL_BYTES)
    throw new Error('백업 SQL이 허용 크기를 초과했다.')
  const salt = randomBytes(16),
    iv = randomBytes(12),
    key = scryptSync(passphrase, salt, 32)
  try {
    const cipher = createCipheriv('aes-256-gcm', key, iv)
    cipher.setAAD(MAGIC)
    const encrypted = Buffer.concat([
      cipher.update(gzipSync(JSON.stringify(value))),
      cipher.final(),
    ])
    return Buffer.concat([MAGIC, salt, iv, cipher.getAuthTag(), encrypted])
  } finally {
    key.fill(0)
  }
}
export function decryptBackup(file: Buffer, passphrase: string): BackupPayload {
  requirePassphrase(passphrase)
  const start = MAGIC.length
  if (
    file.length <= start + 44 ||
    file.length > MAX_SQL_BYTES + 1024 * 1024 ||
    !file.subarray(0, start).equals(MAGIC)
  )
    throw new Error('백업 파일 형식이나 크기를 확인해야 한다.')
  const key = scryptSync(passphrase, file.subarray(start, start + 16), 32)
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, file.subarray(start + 16, start + 28))
    decipher.setAAD(MAGIC)
    decipher.setAuthTag(file.subarray(start + 28, start + 44))
    const compressed = Buffer.concat([decipher.update(file.subarray(start + 44)), decipher.final()])
    return payloadSchema.parse(
      JSON.parse(gunzipSync(compressed, { maxOutputLength: MAX_SQL_BYTES * 2 }).toString('utf8')),
    )
  } finally {
    key.fill(0)
  }
}

/** 행별 SHA-256을 정렬해 DB 클라이언트의 숫자·시각 파서와 행 순서 차이를 제외한다. */
async function snapshotOf(read: ReadRows): Promise<BackupSnapshot> {
  await read(
    "select set_config('TimeZone','UTC',false), set_config('DateStyle','ISO,YMD',false), set_config('search_path','public,drizzle',false)",
  )
  const names = await read(
    "select table_schema,table_name from information_schema.tables where table_schema in ('public','drizzle') and table_type='BASE TABLE' order by table_schema,table_name",
  )
  const tables: BackupSnapshot['tables'] = []
  const quote = (value: string) => `"${value.replaceAll('"', '""')}"`
  for (const name of names) {
    const schema = name.table_schema as 'public' | 'drizzle',
      table = String(name.table_name)
    const rows = await read(
      `select encode(sha256(convert_to(row_to_json(t)::text,'UTF8')),'hex') as hash from ${quote(schema)}.${quote(table)} t`,
    )
    tables.push({
      schema,
      name: table,
      count: rows.length,
      contentHash: hash(
        rows
          .map((row) => String(row.hash))
          .sort()
          .join('\n'),
      ),
    })
  }
  const constraints = await read(
    "select n.nspname as schema,c.relname as relation,p.conname as name,pg_get_constraintdef(p.oid,true) as definition,p.convalidated as validated from pg_constraint p join pg_class c on c.oid=p.conrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','drizzle') order by n.nspname,c.relname,p.conname",
  )
  if (constraints.some((row) => row.validated !== true))
    throw new Error('검증되지 않은 DB 제약이 있다.')
  return { tables, constraintsHash: hash(canonicalJson(constraints)) }
}

/** 시험용 PGlite는 덤프 전후 해시가 같은 경우만 암호화한다. */
export async function createPgliteBackup(pg: PGlite, passphrase: string): Promise<Buffer> {
  requirePassphrase(passphrase)
  const searchPath = (await pg.query<{ search_path: string }>('show search_path')).rows[0]!
  try {
    const read: ReadRows = async (query) => (await pg.query<Record<string, unknown>>(query)).rows
    const snapshot = await snapshotOf(read)
    const { pgDump } = await import('@electric-sql/pglite-tools/pg_dump')
    const file = await pgDump({ pg, args: DUMP_ARGS })
    // The embedded pg_dump shares this isolated connection and can leave its read-only transaction
    // open. End that dump transaction before reconciliation and later application transactions.
    await pg.exec('ROLLBACK')
    if (canonicalJson(await snapshotOf(read)) !== canonicalJson(snapshot))
      throw new Error('백업 중 자료가 변경되었다.')
    return encryptBackup(
      { version: 1, createdAt: new Date().toISOString(), sql: await file.text(), snapshot },
      passphrase,
    )
  } finally {
    await pg.exec('ROLLBACK')
    // PGlite dump가 바꾼 세션 설정을 복원하여 같은 DB의 후속 조회를 보존한다.
    await pg.query("select set_config('search_path',$1,false)", [searchPath.search_path])
  }
}

/** 직접 연결의 읽기 전용 스냅숏을 pg_dump와 공유한다. 연결 주소는 자식 프로세스 인자에 포함하지 않는다. */
export async function createPostgresBackup(
  url: string,
  passphrase: string,
  binary = 'pg_dump',
): Promise<Buffer> {
  requirePassphrase(passphrase)
  const parsed = parsePlatformConfig({ DATABASE_URL: url })
  if (!parsed.ok || !parsed.config.database || parsed.config.database.host.includes('-pooler'))
    throw new Error('BACKUP_DATABASE_URL은 올바른 직접 연결 주소여야 한다.')
  const client = new Client({
    connectionString: parsed.config.database.url,
    connectionTimeoutMillis: 10_000,
  })
  client.on('error', () => undefined)
  try {
    await client.connect()
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
    const read: ReadRows = async (query) =>
      (await client.query(query)).rows as Record<string, unknown>[]
    const snapshot = await snapshotOf(read)
    const exported = (
      await client.query<{ snapshot: string }>('select pg_export_snapshot() as snapshot')
    ).rows[0]!.snapshot
    const sql = await dumpSql(new URL(parsed.config.database.url), exported, binary)
    const archive = encryptBackup(
      { version: 1, createdAt: new Date().toISOString(), sql, snapshot },
      passphrase,
    )
    await client.query('COMMIT')
    return archive
  } finally {
    await client.end()
  }
}

function dumpSql(url: URL, snapshot: string, binary: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, [...DUMP_ARGS, `--snapshot=${snapshot}`], {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 5 * 60 * 1000,
      env: {
        ...process.env,
        PGHOST: url.hostname,
        PGPORT: url.port || '5432',
        PGDATABASE: decodeURIComponent(url.pathname.slice(1)),
        PGUSER: decodeURIComponent(url.username),
        PGPASSWORD: decodeURIComponent(url.password),
        PGSSLMODE: url.searchParams.get('sslmode') ?? 'verify-full',
        PGSSLROOTCERT: url.searchParams.get('sslrootcert') ?? process.env.PGSSLROOTCERT ?? 'system',
        PGCHANNELBINDING: url.searchParams.get('channel_binding') ?? 'prefer',
        PGCONNECT_TIMEOUT: '10',
      },
    })
    const chunks: Buffer[] = []
    let size = 0
    child.stdout!.on('data', (data: Buffer) => {
      size += data.length
      if (size > MAX_SQL_BYTES) child.kill()
      else chunks.push(data)
    })
    child.on('error', () => reject(new Error('pg_dump 실행 파일을 확인해야 한다.')))
    child.on('close', (code) => {
      if (code !== 0 || size > MAX_SQL_BYTES)
        reject(new Error('pg_dump가 실패했거나 허용 크기를 초과했다.'))
      else resolve(Buffer.concat(chunks).toString('utf8'))
    })
  })
}

/**
 * 복원한 실적 배치가 원문 근거와 맞는지 확인한다. 모든 배치는 원문 근거가 있어야 하고, CSV 배치의 파일 해시는 원문 바이트의
 * 해시, API 배치의 파일 해시는 수집 실행의 쪽별 원문 해시를 쪽 순서대로 줄바꿈으로 이은 문자열의 해시다. 원문 바이트 자체의
 * 해시와 바이트 수는 source_evidence의 CHECK 제약이 복원 중에 확인한다.
 */
async function verifyBillingEvidence(pg: PGlite): Promise<void> {
  const exists = await pg.query<{ found: boolean }>(
    "select to_regclass('public.billing_imports') is not null as found",
  )
  if (!exists.rows[0]?.found) return
  const missing = await pg.query<{ c: number }>(
    'select count(*)::int as c from billing_imports where evidence_id is null',
  )
  if (missing.rows[0]!.c > 0) throw new Error('원문 근거가 없는 실적 배치가 있다.')
  const imports = await pg.query<{ source_kind: string; file_hash: string; hashes: string[] }>(
    `select i.source_kind, i.file_hash,
       array(select e.raw_hash from source_evidence e where e.run_id = i.run_id order by e.page_index)
         as hashes
     from billing_imports i`,
  )
  for (const row of imports.rows) {
    const expected = row.source_kind === 'csv' ? row.hashes[0] : hash(row.hashes.join('\n'))
    if (row.hashes.length === 0 || expected !== row.file_hash)
      throw new Error('복원한 실적 배치의 원문 해시가 근거와 다르다.')
  }
}

/** 행 대사에 더해 신규 형식의 strict reader와 내부 해시·typed 참조도 검사한다. */
async function verifyEnterpriseDocuments(pg: PGlite, snapshot: BackupSnapshot): Promise<void> {
  const evidenceDb = drizzle({
    client: pg,
  }) as unknown as import('./repositories/platform-database').PlatformDatabase
  const retention = new DrizzleEvidenceRetentionRepository(evidenceDb)
  for (const [table, read] of [
    [
      'enterprise_evidence_retention_policy_revisions',
      (scope: EnterpriseScope, id: string) => retention.getPolicy(scope, id),
    ],
    [
      'enterprise_evidence_raw_expiry_events',
      (scope: EnterpriseScope, id: string) => retention.getExpiry(scope, id),
    ],
  ] as const) {
    if (!snapshot.tables.some((t) => t.schema === 'public' && t.name === table)) continue
    const rows = await pg.query<{
      id: string
      blob_id: string
      organization_id: string
      data_mode: 'demo' | 'customer'
    }>(`select * from ${table}`)
    for (const row of rows.rows)
      if (
        !(await read(
          { organizationId: row.organization_id, dataMode: row.data_mode },
          table === 'enterprise_evidence_raw_expiry_events' ? row.blob_id : row.id,
        ))
      )
        throw new Error('복원한 보존 개정·만료 사건을 읽을 수 없다.')
  }
  if (
    snapshot.tables.some(
      (t) => t.schema === 'public' && t.name === 'enterprise_evidence_capture_revisions',
    )
  ) {
    const evidence = new DrizzleEnterpriseEvidenceRepository(evidenceDb)
    const rows = await pg.query<{
      id: string
      scope_key: string
      organization_id: string | null
      data_mode: 'demo' | 'customer' | null
    }>('select id,scope_key,organization_id,data_mode from enterprise_evidence_capture_revisions')
    for (const row of rows.rows) {
      const context =
        row.scope_key === 'public'
          ? { scope: 'public' as const }
          : {
              scope: 'organization' as const,
              organizationId: row.organization_id!,
              dataMode: row.data_mode!,
            }
      if (!(await evidence.getCapture(context, row.id)))
        throw new Error('복원한 고정 capture를 읽을 수 없다.')
    }
  }
  const db = drizzle({ client: pg })
  const services = new DrizzleBusinessServiceRepository(db)
  const providerOfferings = new DrizzleProviderOfferingRepository(db)
  if (
    snapshot.tables.some((t) => t.schema === 'public' && t.name === 'provider_application_heads')
  ) {
    const heads = await pg.query<{
      organization_id: string
      data_mode: 'demo' | 'customer'
      offering_revision_id: string
      channel: string
    }>(
      'select organization_id,data_mode,offering_revision_id,channel from provider_application_heads',
    )
    for (const head of heads.rows) {
      if (head.channel !== 'public_assessment' && head.channel !== 'technical_measurement')
        throw new Error('복원한 공급상품 채널이 유효하지 않다.')
      if (
        !(await providerOfferings.getApplicationHead(
          { organizationId: head.organization_id, dataMode: head.data_mode },
          head.offering_revision_id,
          head.channel,
        ))
      )
        throw new Error('복원한 공급상품 채널 head를 읽을 수 없다.')
    }
  }
  const cases = new DrizzleDecisionCaseRepository(db)
  const evaluations = new DrizzleEnterpriseEvaluationRepository(db)
  const measurements = new DrizzleEnterpriseMeasurementRepository(db)
  const tcaEvaluations = new DrizzleTcaEvaluationRepository(db)
  const observations = new DrizzleEnterpriseObservationRepository(db)
  const costLedgers = new DrizzleCostLedgerRepository(db)
  const investmentPlans = new DrizzleEnterpriseInvestmentPlanRepository(db)
  const operations = new DrizzleEnterpriseOperatingRepository(db)
  const common = createEnterpriseReadPorts(db)
  const mappings = new DrizzleWorkloadMappingRepository(db, false, common)
  const splitPolicies = new DrizzleWorkloadSplitPolicyRepository(db, false, common.services)
  const reviewExports = new DrizzleEnterpriseReviewExportRepository(
    db,
    false,
    new DrizzleEnterpriseReviewReader(db, common, observations),
  )
  const reviewShares = new DrizzleEnterpriseReviewShareRepository(db)
  const legacyProjections = new DrizzleLegacyPlanProjectionRepository(db)
  const supportCharges = new DrizzleSupportChargeRepository(db)
  const customerReviews = new DrizzleCustomerReviewRepository(db)
  const billingMappings = new DrizzleBillingScopeMappingRepository(db, false, common)
  const billingLedgerMaterializations = new DrizzleBillingLedgerMaterializationRepository(db)
  const materialResolver = new DrizzleCustomerReviewMaterialResolver(db, common, observations)
  const reviewMaterials = new DrizzleCustomerReviewMaterialRepository(db, false, materialResolver)
  const customerNativeRuns = new DrizzleCustomerReviewNativeDispatcher(db, common, reviewMaterials)
  const readers: readonly [string, (scope: EnterpriseScope, id: string) => Promise<unknown>][] = [
    ['provider_offerings', (scope, id) => providerOfferings.getOffering(scope, id)],
    ['provider_offering_revisions', (scope, id) => providerOfferings.getRevision(scope, id)],
    ['provider_price_revisions', (scope, id) => providerOfferings.getPrice(scope, id)],
    ['provider_application_revisions', (scope, id) => providerOfferings.getApplication(scope, id)],
    ['provider_frozen_inputs', (scope, id) => providerOfferings.getFrozenInput(scope, id)],
    [
      'billing_ledger_materializations',
      (scope, id) => billingLedgerMaterializations.getById(scope, id),
    ],
    ['customer_review_material_revisions', (scope, id) => reviewMaterials.getRevision(scope, id)],
    [
      'customer_review_evaluation_links',
      (scope, id) => reviewMaterials.getEvaluationLink(scope, id),
    ],
    [
      'customer_review_native_runs',
      (scope, id) =>
        customerNativeRuns.readFixed(
          { actor: { kind: 'anonymous' }, requestId: 'strict-local-restore', now: new Date() },
          scope,
          id,
        ),
    ],
    ['enterprise_billing_admissions', (scope, id) => billingMappings.admission(scope, id)],
    ['enterprise_billing_mappings', (scope, id) => billingMappings.current(scope, id)],
    ['enterprise_billing_mapping_revisions', (scope, id) => billingMappings.revision(scope, id)],
    ['enterprise_customer_review_creations', (scope, id) => customerReviews.getById(scope, id)],
    ['tca_support_charge_policies', (scope, id) => supportCharges.getPolicy(scope, id)],
    [
      'tca_support_charge_policy_revisions',
      (scope, id) => supportCharges.getPolicyRevision(scope, id),
    ],
    ['tca_support_charge_calculations', (scope, id) => supportCharges.getCalculation(scope, id)],
    ['enterprise_resource_pool_revisions', (scope, id) => common.resources.getRevision(scope, id)],
    [
      'enterprise_commercial_contract_revisions',
      (scope, id) => common.commercialContracts.getRevision(scope, id),
    ],
    [
      'enterprise_contract_recognition_policy_revisions',
      (scope, id) => common.contractRecognitionPolicies!.getRevision(scope, id),
    ],
    ['enterprise_portfolio_evaluations', (scope, id) => common.portfolios.getEvaluation(scope, id)],
    ['tca_legacy_plan_projections', (scope, id) => legacyProjections.getById(scope, id)],
    ['enterprise_review_shares', (scope, id) => reviewShares.getById(scope, id)],
    ['enterprise_review_export_receipts', (scope, id) => reviewExports.getById(scope, id)],
    ['workload_split_policy_revisions', (scope, id) => splitPolicies.getRevision(scope, id)],
    [
      'project_workload_registration_revisions',
      async (scope, id) => {
        const found = await pg.query<{ project_workload_id: string; scenario_revision_id: string }>(
          'select project_workload_id,scenario_revision_id from project_workload_registration_revisions where id=$1 and organization_id=$2 and data_mode=$3',
          [id, scope.organizationId, scope.dataMode],
        )
        const row = found.rows[0]
        if (!row) return null
        return mappings.getRegistration(scope, row.project_workload_id, row.scenario_revision_id)
      },
    ],
    ['enterprise_operating_revisions', (scope, id) => operations.getRevision(scope, id)],
    ['business_service_revisions', (scope, id) => services.getRevision(scope, id)],
    [
      'service_workload_binding_revisions',
      (scope, id) => services.getWorkloadBindingRevision(scope, id),
    ],
    ['enterprise_decision_case_revisions', (scope, id) => cases.getRevision(scope, id)],
    [
      'enterprise_decision_alternative_revisions',
      (scope, id) => cases.getAlternativeRevision(scope, id),
    ],
    [
      'enterprise_decision_evaluations',
      async (scope, id) =>
        (await evaluations.getById(scope, id)) ??
        (await evaluations.getWorkflowById(scope, id)) ??
        evaluations.getSupplyChainById(scope, id),
    ],
    ['enterprise_decision_records', (scope, id) => evaluations.getDecisionRecord(scope, id)],
    ['enterprise_workflow_records', (scope, id) => common.workflow!.getById(scope, id)],
    ['enterprise_workflow_revisions', (scope, id) => common.workflow!.getRevision(scope, id)],
    [
      'enterprise_analysis_job_results',
      async (scope, id) => {
        const found = await pg.query<{ job_id: string }>(
          'select job_id from enterprise_analysis_job_results where id=$1 and organization_id=$2 and data_mode=$3',
          [id, scope.organizationId, scope.dataMode],
        )
        const jobId = found.rows[0]?.job_id
        return jobId ? common.analysisJobs!.getResult(scope, jobId) : null
      },
    ],
    [
      'enterprise_service_quality_bindings',
      (scope, id) => common.qualityBindings!.getById(scope, id),
    ],
    ['outcome_definition_revisions', (scope, id) => measurements.getOutcomeDefinition(scope, id)],
    ['workload_requirement_revisions', (scope, id) => measurements.getRequirement(scope, id)],
    ['measurement_imports', (scope, id) => measurements.getImport(scope, id)],
    ['measurement_dataset_revisions', (scope, id) => measurements.getDatasetRevision(scope, id)],
    ['tca_boundary_revisions', (scope, id) => costLedgers.getBoundaryRevision(scope, id)],
    ['tca_cost_line_revisions', (scope, id) => costLedgers.getCostLineRevision(scope, id)],
    ['tca_ledger_revisions', (scope, id) => costLedgers.getLedgerRevision(scope, id)],
    ['tca_evaluations', (scope, id) => tcaEvaluations.getById(scope, id)],
    ['observation_revenue_imports', (scope, id) => observations.getRevenueImport(scope, id)],
    [
      'observation_revisions',
      async (scope, id) => {
        const found = await pg.query<{ record_kind: ObservationKind }>(
          'select record_kind from observation_revisions where id=$1 and organization_id=$2 and data_mode=$3',
          [id, scope.organizationId, scope.dataMode],
        )
        const kind = found.rows[0]?.record_kind
        if (
          !kind ||
          ![
            'value_claim',
            'review_condition',
            'review_signal',
            'customer_segment',
            'commercial_plan',
            'revenue_dataset',
            'economic_evaluation',
            'execution_observation',
          ].includes(kind)
        )
          throw new Error('복원한 관측 자료 종류가 유효하지 않다.')
        return observations.getRevision(scope, kind, id)
      },
    ],
    [
      'enterprise_capital_plan_revisions',
      (scope, id) => investmentPlans.getCapitalRevision(scope, id),
    ],
    [
      'enterprise_contract_consumption_revisions',
      (scope, id) => investmentPlans.getConsumptionRevision(scope, id),
    ],
  ]
  for (const [table, read] of readers) {
    if (!snapshot.tables.some((item) => item.schema === 'public' && item.name === table)) continue
    const rows = await pg.query<{
      id: string
      organization_id: string
      data_mode: 'demo' | 'customer'
    }>(`select id,organization_id,data_mode from ${table}`)
    for (const row of rows.rows) {
      if (
        (await read({ organizationId: row.organization_id, dataMode: row.data_mode }, row.id)) ===
        null
      )
        throw new Error('복원한 전사 개정을 읽을 수 없다.')
    }
  }
  if (
    snapshot.tables.some(
      (t) => t.schema === 'public' && t.name === 'customer_review_material_heads',
    )
  ) {
    const heads = await pg.query<{
      organization_id: string
      data_mode: 'customer'
      review_id: string
    }>('select * from customer_review_material_heads')
    for (const h of heads.rows)
      await reviewMaterials.getHead(
        { organizationId: h.organization_id, dataMode: h.data_mode },
        h.review_id,
      )
  }
  if (
    snapshot.tables.some(
      (t) => t.schema === 'public' && t.name === 'customer_review_material_commands',
    )
  ) {
    const commands = await pg.query<{
      organization_id: string
      data_mode: 'customer'
      actor_user_id: string
      logical_command_id: string
    }>('select * from customer_review_material_commands')
    for (const row of commands.rows) {
      const scope = { organizationId: row.organization_id, dataMode: row.data_mode },
        c = await reviewMaterials.findCommand(scope, row.actor_user_id, row.logical_command_id)
      if (!c) throw new Error('Missing fixed material command')
      const result =
        c.kind === 'revision'
          ? await reviewMaterials.getRevision(scope, c.resultId)
          : await reviewMaterials.getEvaluationLink(scope, c.resultId)
      if (!result || result.reviewId !== c.reviewId || result.createdBy !== c.actorUserId)
        throw new Error('Material command owner/result mismatch')
    }
  }
}

/** 원본 연결 없이 새 메모리 DB에 복원하며, SQL이나 사용자 행을 출력하지 않는다. */
export async function restoreBackup(file: Buffer, passphrase: string): Promise<BackupSnapshot> {
  const payload = decryptBackup(file, passphrase)
  const pg = new PGlite()
  try {
    await pg.waitReady
    // 빈 메모리 DB의 기본 스키마를 덤프가 생성하도록 정리한다.
    await pg.exec('DROP SCHEMA public')
    const sql = payload.sql.replace(/^\\(?:unrestrict|restrict)\b[^\r\n]*(?:\r?\n|$)/gm, '')
    await pg.exec(sql)
    const read: ReadRows = async (query) => (await pg.query<Record<string, unknown>>(query)).rows
    const restored = await snapshotOf(read)
    if (canonicalJson(restored) !== canonicalJson(payload.snapshot))
      throw new Error('복원한 행·내용 해시·제약이 백업과 다르다.')
    await verifyEnterpriseDocuments(pg, restored)
    if (
      !restored.tables.some(
        (table) => table.schema === 'public' && table.name === 'calculation_runs',
      )
    )
      return restored
    await verifyBillingEvidence(pg)
    const runs = await pg.query<{ result_document: unknown; result_hash: string }>(
      'select result_document,result_hash from calculation_runs where result_document is not null',
    )
    const hasher = new Sha256Hasher()
    for (const run of runs.rows) {
      if (
        (await resultHashOf(parseResultDocument(run.result_document), hasher)) !== run.result_hash
      )
        throw new Error('복원한 계산 결과 해시가 다르다.')
    }
    return restored
  } finally {
    await pg.close()
  }
}
