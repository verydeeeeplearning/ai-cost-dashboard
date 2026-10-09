import { createHash, randomUUID } from 'node:crypto'
import { createEnterpriseTestPglite } from './enterprise-test-storage'
import { drizzle } from 'drizzle-orm/pglite'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { evaluateTca } from '@/application/tca/evaluate-tca'
import { readTcaEvidenceBindings } from '@/application/tca/fixed-evidence'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleEnterpriseCurrentAccessReader } from '@/infrastructure/db/repositories/enterprise-current-access-reader'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { parseTcaScenarioInput } from '@/infrastructure/persistence/tca-scenario-schema'
import { ReadEnterpriseEvidenceState } from '@/application/enterprise/use-cases/read-evidence-state'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import type { CostLedgerRevision } from '@/domain/tca/cost-ledger'
import type { EnterpriseEvidenceUnitOfWork } from '@/application/enterprise/ports/evidence-unit-of-work'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import { fixture, money, id } from '../unit/domain/tca/ledger-fixture'
import { syntheticScenario } from './application'
import { createEnterpriseEvidenceFlow } from './enterprise-evidence-flow'
import { USER_ID } from './platform-db'
import { EVIDENCE_TIME, evidenceBytes } from './enterprise-evidence'

/** 기존 실제 저장 fixture는 메모리 SQL로 복원하며 재개방 oracle만 한정된 디스크를 사용한다. 제품 저장 계약을 바꾸지 않는다. */
export async function createEnterpriseLineageFixedRecords(options: { durable?: boolean } = {}) {
  const original = await createEnterpriseEvidenceFlow()
  await original.seed()
  const archive = await original.database.client.dumpDataDir()
  await original.database.close()
  const storage = options.durable
    ? await createEnterpriseTestPglite('evidence-cross', { durable: true, loadDataDir: archive })
    : await createEnterpriseTestPglite('evidence-cross', { loadDataDir: archive })
  const dataDir = storage.directory
  const client = storage.client
  await client.waitReady
  const db = drizzle({ client })
  const database = { client, db, close: storage.close }
  const uow = new DrizzleEnterpriseUnitOfWork(db)
  const evidenceUow: EnterpriseEvidenceUnitOfWork = { run: (work) => uow.writeSnapshot(work) }
  const deps = { ...original.deps, uow: evidenceUow }
  const currentAccess = new DrizzleEnterpriseCurrentAccessReader(db)
  const base = { ...original, database, uow, deps, currentAccess, dataDir }
  const source = fixture()
  if (base.applicability.target.type !== 'business_service')
    throw new Error('업무 고정 fixture 필요')
  const boundaryValue = {
    ...source.boundary,
    ...base.scope,
    createdBy: USER_ID,
    target: {
      type: 'service' as const,
      serviceId: base.applicability.target.entityId,
      serviceRevisionId: base.applicability.target.revisionId,
    },
    categoryScope: source.boundary.categoryScope.map((category) => ({
      ...category,
      status:
        category.categoryId === 'model_api' ? ('included' as const) : ('not_applicable' as const),
      reason: category.categoryId === 'model_api' ? null : '이 합성 비용 범위에 해당 없음',
    })),
    expectedInputs: [{ key: 'api', categoryId: 'model_api' as const, required: true }],
  }
  const boundary = { ...boundaryValue, payloadHash: computeTcaRevisionHash(boundaryValue) }
  const lineValue: CostLineRevision = {
    ...source.ledger.lines[0]!,
    ...base.scope,
    createdBy: USER_ID,
    boundaryRevisionId: boundary.id,
    originalAmount: calculatedCost(money('5000000')),
    provenance: { sourceKind: 'telemetry', syntheticDependency: true },
    evidenceLevel: 'assumed',
    assumptions: ['실제 고객 청구가 아닌 월간 500만 원의 합성 추정'],
    evidence: [],
  }
  const line = { ...lineValue, payloadHash: computeTcaRevisionHash(lineValue) }
  const ledgerValue = { ...source.ledger, ...base.scope, createdBy: USER_ID, lines: [line] }
  const ledger = { ...ledgerValue, payloadHash: computeTcaRevisionHash(ledgerValue) }
  let savedRecordId: string | null = null
  let savedDocument: Awaited<ReturnType<typeof evaluateTca>> | null = null
  let activeLine: CostLineRevision = line
  let activeLedger: CostLedgerRevision = ledger
  async function currentBindings(value: CostLedgerRevision) {
    return uow.readSnapshot(async (tx) => {
      const bindings = await readTcaEvidenceBindings(tx.evidence, boundary, value.lines)
      return Promise.all(
        bindings.map(async (fixed) => ({
          ...fixed,
          processingRights: await tx.evidence.requireCurrentRights(
            fixed.binding.source.context,
            fixed.binding.source.id,
            ['read', 'process', 'internal_report'],
            deps.clock.now(),
          ),
        })),
      )
    })
  }
  async function saveRecords(linked: boolean) {
    const adoptedLineValue: CostLineRevision = {
      ...line,
      evidence: linked ? [base.query.ref] : [],
    }
    const adoptedLine = {
      ...adoptedLineValue,
      payloadHash: computeTcaRevisionHash(adoptedLineValue),
    }
    const ledgerValue = { ...ledger, lines: [adoptedLine] }
    const adoptedLedger = { ...ledgerValue, payloadHash: computeTcaRevisionHash(ledgerValue) }
    const scenario = parseTcaScenarioInput({
      ...syntheticScenario(),
      schemaVersion: 7,
      tca: {
        ...base.scope,
        boundaryRevisionId: boundary.id,
        boundaryHash: boundary.payloadHash,
        ledgerRevisionId: adoptedLedger.id,
        ledgerHash: adoptedLedger.payloadHash,
        policyVersion: 'tca-recognition/1',
        outcomeDefinitionRevisionId: null,
        outcome: { status: 'unknown', reasonCode: 'OUTCOME_UNCONFIRMED' },
      },
    })
    const evidenceBindings = await currentBindings(adoptedLedger)
    const document = await evaluateTca(
      { input: scenario, boundary, ledger: adoptedLedger, evidenceBindings },
      deps.hasher,
    )
    const record = {
      ...base.scope,
      id: randomUUID(),
      createdBy: USER_ID,
      createdAt: EVIDENCE_TIME,
      document,
    }
    await uow.writeSnapshot(async (tx) => {
      await tx.costLedgers.insertLedger({
        ...base.scope,
        id: adoptedLedger.entityId,
        currentRevisionId: null,
        generation: 0,
        createdBy: USER_ID,
        createdAt: EVIDENCE_TIME,
        updatedAt: EVIDENCE_TIME,
      })
      await tx.costLedgers.insertBoundaryRevision(boundary)
      await tx.costLedgers.insertCostLineRevision(adoptedLine)
      if (
        !(await tx.costLedgers.saveLedgerRevision(base.scope, {
          revision: adoptedLedger,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }))
      )
        throw new Error('초기 원장 CAS 실패')
      await tx.tcaEvaluations.insert(record)
    })
    savedRecordId = record.id
    savedDocument = document
    activeLine = adoptedLine
    activeLedger = adoptedLedger
    return { boundary, line: adoptedLine, ledger: adoptedLedger, record }
  }
  async function prepareCandidate(at = EVIDENCE_TIME) {
    if (savedDocument === null) throw new Error('먼저 실제 고정 기록을 저장해야 함')
    const scenario = parseTcaScenarioInput({
      ...savedDocument.scenario,
      tca: {
        ...savedDocument.scenario.tca,
        outcome: { status: 'unknown', reasonCode: 'CROSS_NEW_EXECUTION' },
      },
    })
    const evidenceBindings = await currentBindings(activeLedger)
    const document = await evaluateTca(
      { input: scenario, boundary, ledger: activeLedger, evidenceBindings },
      deps.hasher,
    )
    return { ...base.scope, id: randomUUID(), createdBy: USER_ID, createdAt: at, document }
  }
  /** 불변 문서의 JSONB text와 서버의 strict 복원 값을 함께 비교한다. */
  async function snapshot() {
    if (savedRecordId === null) throw new Error('실제 저장 후 비교해야 함')
    const raw = await client.query(
      'select id,boundary_revision_id,ledger_revision_id,input_hash,result_hash,fingerprint,document::text as document from tca_evaluations where id=$1',
      [savedRecordId],
    )
    const ledgerRaw = await client.query(
      'select id,payload_hash,payload::text as payload from tca_ledger_revisions where id=$1',
      [ledger.id],
    )
    const lineRaw = await client.query(
      'select id,payload_hash,payload::text as payload from tca_cost_line_revisions where id=$1',
      [line.id],
    )
    const restored = await uow.readSnapshot(async (tx) => ({
      ledger: await tx.costLedgers.getLedgerRevision(base.scope, ledger.id),
      evaluation: await tx.tcaEvaluations.getById(base.scope, savedRecordId!),
      binding: await tx.evidence.readFixedEvidenceBinding(
        base.context,
        base.evidence.id,
        base.applicability.id,
        base.query.targetRevisionId,
      ),
    }))
    return {
      raw: canonicalJson({ evaluation: raw.rows, ledger: ledgerRaw.rows, line: lineRaw.rows }),
      restored: canonicalJson(restored),
      restoredValues: restored,
    }
  }
  async function advanceLedgerHead() {
    const at = '2026-10-07T00:01:00Z'
    const value: CostLineRevision = {
      ...activeLine,
      id: id(8901),
      revisionNo: 2,
      parentRevisionId: line.id,
      createdAt: at,
      originalAmount: calculatedCost(money('6000000')),
    }
    const nextLine = { ...value, payloadHash: computeTcaRevisionHash(value) }
    const revisionValue: CostLedgerRevision = {
      ...activeLedger,
      id: id(8902),
      revisionNo: 2,
      parentRevisionId: ledger.id,
      createdAt: at,
      lines: [nextLine],
    }
    const revision = { ...revisionValue, payloadHash: computeTcaRevisionHash(revisionValue) }
    await uow.writeSnapshot(async (tx) => {
      await tx.costLedgers.insertCostLineRevision(nextLine)
      if (
        !(await tx.costLedgers.saveLedgerRevision(base.scope, {
          revision,
          expectedRevisionId: ledger.id,
          expectedGeneration: 1,
        }))
      )
        throw new Error('후속 원장 CAS 실패')
    })
    return revision
  }
  const readView = (at = EVIDENCE_TIME) =>
    new ReadEnterpriseEvidenceState({
      readUow: uow,
      currentAccess,
      clock: { now: () => at },
    }).execute(base.actor, base.scope, base.query)
  const evidenceRecordInput = (rightsRevisionId: string) => ({
    sourceRevisionId: base.source.id,
    rightsRevisionId,
    capture: base.capture.capture,
    storage: base.capture.storage,
    fields: { ...base.evidence, syntheticDependency: true },
  })
  const captureCount = async () =>
    (
      await client.query<{ count: number }>(
        'select count(*)::int as count from enterprise_evidence_capture_revisions',
      )
    ).rows[0]!.count
  return {
    ...base,
    boundary,
    line,
    ledger,
    saveRecords,
    snapshot,
    advanceLedgerHead,
    readView,
    prepareCandidate,
    evidenceRecordInput,
    captureCount,
    evidenceBytes,
    bytesHash: createHash('sha256').update(evidenceBytes).digest('hex'),
  }
}
