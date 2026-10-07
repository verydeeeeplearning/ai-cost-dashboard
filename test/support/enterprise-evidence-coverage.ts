import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { TcaEvaluations } from '@/application/tca/evaluations'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleEnterpriseCurrentAccessReader } from '@/infrastructure/db/repositories/enterprise-current-access-reader'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { parseTcaScenarioInput } from '@/infrastructure/persistence/tca-scenario-schema'
import { createEnterpriseEvidenceFlow } from './enterprise-evidence-flow'
import { evidenceBytes, evidenceRights, EVIDENCE_TIME } from './enterprise-evidence'
import { fixture, money } from '../unit/domain/tca/ledger-fixture'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import { syntheticScenario } from './application'
import { USER_ID } from './platform-db'

/** 정상 migration·seed를 한 번 수행하고 시험별 전용 디스크 DB로 복원한다. */
async function template() {
  const original = await createEnterpriseEvidenceFlow()
  await original.seed()
  const archive = await original.database.client.dumpDataDir()
  await original.database.close()
  return { original, archive }
}
let fixtureTemplate: ReturnType<typeof template> | undefined
export async function createEnterpriseEvidenceCoverage() {
  const { original, archive } = await (fixtureTemplate ??= template())
  const dataDir = resolve('.data/evidence-coverage', randomUUID())
  await mkdir(dataDir, { recursive: true })
  const client = new PGlite(dataDir, { loadDataDir: archive })
  await client.waitReady
  const db = drizzle({ client })
  const database = { client, db, close: () => client.close() }
  const uow = new DrizzleEnterpriseUnitOfWork(db)
  const deps = { ...original.deps, uow: { run: uow.writeSnapshot.bind(uow) } }
  const currentAccess = new DrizzleEnterpriseCurrentAccessReader(db)
  const request = { actor: original.actor, requestId: 'e02-coverage', now: new Date(EVIDENCE_TIME) }
  const tca = new TcaEvaluations({
    unitOfWork: uow,
    hasher: deps.hasher,
    ids: deps.ids,
    currentAccess,
    capabilities: enterpriseCapabilities({ tca: true }),
  })
  async function persistLedger() {
    const data = fixture()
    if (original.applicability.target.type !== 'business_service')
      throw new Error('업무 fixture 필요')
    const boundaryValue = {
      ...data.boundary,
      ...original.scope,
      createdBy: USER_ID,
      target: {
        type: 'service' as const,
        serviceId: original.applicability.target.entityId,
        serviceRevisionId: original.applicability.target.revisionId,
      },
      categoryScope: data.boundary.categoryScope.map((item) => ({
        ...item,
        status:
          item.categoryId === 'model_api' ? ('included' as const) : ('not_applicable' as const),
        reason: item.categoryId === 'model_api' ? null : '합성 범위 비해당',
      })),
      expectedInputs: [{ key: 'api', categoryId: 'model_api' as const, required: true }],
    }
    const boundary = { ...boundaryValue, payloadHash: computeTcaRevisionHash(boundaryValue) }
    const value = {
      ...data.ledger.lines[0]!,
      ...original.scope,
      createdBy: USER_ID,
      boundaryRevisionId: boundary.id,
      originalAmount: calculatedCost(money('5000000')),
      provenance: { sourceKind: 'telemetry' as const, syntheticDependency: true },
      evidence: [original.query.ref],
      assumptions: ['실제 고객 청구가 아닌 로컬 합성 500만 원'],
    }
    const line = { ...value, payloadHash: computeTcaRevisionHash(value) }
    const ledgerValue = { ...data.ledger, ...original.scope, createdBy: USER_ID, lines: [line] }
    const ledger = { ...ledgerValue, payloadHash: computeTcaRevisionHash(ledgerValue) }
    await uow.writeSnapshot(async (tx) => {
      await tx.costLedgers.insertLedger({
        ...original.scope,
        id: ledger.entityId,
        currentRevisionId: null,
        generation: 0,
        createdBy: USER_ID,
        createdAt: EVIDENCE_TIME,
        updatedAt: EVIDENCE_TIME,
      })
      await tx.costLedgers.insertBoundaryRevision(boundary)
      await tx.costLedgers.insertCostLineRevision(line)
      if (
        !(await tx.costLedgers.saveLedgerRevision(original.scope, {
          revision: ledger,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }))
      )
        throw new Error('합성 원장 CAS 실패')
    })
    const scenario = parseTcaScenarioInput({
      ...syntheticScenario(),
      schemaVersion: 7,
      tca: {
        ...original.scope,
        boundaryRevisionId: boundary.id,
        boundaryHash: boundary.payloadHash,
        ledgerRevisionId: ledger.id,
        ledgerHash: ledger.payloadHash,
        policyVersion: 'tca-recognition/1',
        outcomeDefinitionRevisionId: null,
        outcome: { status: 'unknown', reasonCode: 'OUTCOME_UNCONFIRMED' },
      },
    })
    return { boundary, line, ledger, scenario }
  }
  async function fixedRows() {
    const rows = await client.query(
      'select id,payload_hash,payload::text as payload from enterprise_evidence_capture_revisions order by id',
    )
    const evidence = await client.query(
      'select id,payload_hash,payload::text as payload from enterprise_evidence_revisions order by id',
    )
    const evaluations = await client.query(
      'select id,input_hash,result_hash,fingerprint,document::text as document from tca_evaluations order by id',
    )
    const blobs = await client.query(
      'select id,raw_bytes_hash,byte_length from enterprise_evidence_raw_blobs order by id',
    )
    return canonicalJson({
      captures: rows.rows,
      evidence: evidence.rows,
      evaluations: evaluations.rows,
      blobs: blobs.rows,
    })
  }
  return {
    database,
    dataDir,
    uow,
    deps,
    currentAccess,
    request,
    tca,
    persistLedger,
    fixedRows,
    actor: original.actor,
    scope: original.scope,
    context: original.context,
    source: original.source,
    capture: original.capture,
    evidence: original.evidence,
    state: original.state,
    applicability: original.applicability,
    query: original.query,
    evidenceBytes,
    evidenceRights,
    idempotency: new DrizzleIdempotencyStore(db),
  }
}
