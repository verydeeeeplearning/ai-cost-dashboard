import { createHash, randomUUID } from 'node:crypto'
import type {
  BillingImportRecord,
  BillingRecordRow,
  NewBillingImport,
} from '@/application/platform/ports/billing'
import { DrizzleBillingRepository } from '@/infrastructure/db/repositories/billing-repository'
import { DrizzleIngestionRepository } from '@/infrastructure/db/repositories/ingestion-repository'
import type { TestDatabase } from './db'
import { USER_ID } from './platform-db'

export const BILLING_T0 = new Date('2026-10-01T00:00:00.000Z')

/** 실적 행이다. 기본값은 2026-09-01의 보고 비용 사용 요금 10 USD다. */
export function billingRow(
  importId: string,
  organizationId: string,
  rowNumber: number,
  overrides: Partial<BillingRecordRow> = {},
): BillingRecordRow {
  return {
    id: randomUUID(),
    importId,
    organizationId,
    rowNumber,
    recordKey: `acct|cost|reported_cost|2026-09-01|2026-09-02|r${rowNumber}`,
    recordKind: 'cost',
    costKind: 'reported_cost',
    component: 'charge',
    sourceRecordId: `r${rowNumber}`,
    periodStart: '2026-09-01',
    periodEnd: '2026-09-02',
    externalProjectId: 'proj_a',
    workspaceId: null,
    modelId: null,
    dimension: null,
    amount: '10',
    currency: 'USD',
    quantity: null,
    unit: null,
    taxIncluded: null,
    creditsIncluded: null,
    finalized: null,
    note: null,
    issues: [],
    valid: true,
    included: true,
    ...overrides,
  }
}

/**
 * 조직의 청구 CSV 출처·수집 실행·원문 근거·미리보기 배치를 만든다. 배치 필드는 overrides로 바꿀 수 있고, 원문은
 * 배치마다 다른 바이트이므로 파일 해시가 겹치지 않는다.
 */
export async function seedBillingImport(
  database: TestDatabase,
  organizationId: string,
  overrides: Partial<NewBillingImport> = {},
): Promise<BillingImportRecord> {
  const billing = new DrizzleBillingRepository(database.db)
  const ingestion = new DrizzleIngestionRepository(database.db)
  const sourceId = await billing.ensureCsvSource(organizationId, randomUUID())
  const scope = { kind: 'organization', organizationId } as const
  const bytes = new TextEncoder().encode(`billing ${randomUUID()}`)
  const fileHash = createHash('sha256').update(bytes).digest('hex')
  const runId = randomUUID()
  await ingestion.insertRun({
    id: runId,
    sourceId,
    scope,
    trigger: 'manual_import',
    dedupKey: `billing-upload:org:${organizationId}:${fileHash}`,
    parserVersion: 'billing-csv/1',
    status: 'running',
    pageCount: 0,
    recordCount: 0,
    lastErrorCode: null,
    requestId: 'request-billing',
    createdBy: USER_ID,
  })
  const evidence = await ingestion.addEvidence({
    id: randomUUID(),
    sourceId,
    runId,
    scope,
    sourceUrl: 'upload:billing.csv',
    pageIndex: 0,
    rawHash: fileHash,
    byteLength: bytes.byteLength,
    contentType: 'text/csv',
    observedAt: BILLING_T0,
    parserVersion: 'billing-csv/1',
    bytes,
    safeResponseMetadata: { contentType: 'text/csv' },
  })
  const id = randomUUID()
  await billing.insertImport({
    id,
    organizationId,
    sourceId,
    runId,
    evidenceId: evidence.id,
    connectionId: null,
    provider: 'openai',
    externalAccountId: 'acct',
    sourceKind: 'csv',
    recordKind: 'cost',
    costKind: 'reported_cost',
    grain: 'day',
    periodStart: '2026-09-01',
    periodEnd: '2026-09-03',
    fileHash,
    fileName: 'billing.csv',
    completeness: 'complete',
    rowCount: 2,
    errorCount: 0,
    validation: {
      fileIssues: [],
      validRowCount: 2,
      totals: { costs: [{ component: 'charge', currency: 'USD', amount: '20' }], usage: [] },
    },
    createdBy: USER_ID,
    createdAt: BILLING_T0,
    requestId: 'request-billing',
    ...overrides,
  })
  const stored = await billing.findImport(organizationId, id)
  if (stored === null) throw new Error('시험 배치를 저장하지 못했다.')
  return stored
}
