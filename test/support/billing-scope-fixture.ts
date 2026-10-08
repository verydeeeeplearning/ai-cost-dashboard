import { sql } from 'drizzle-orm'
import { createTestDatabase } from './db'
import { ORG_ID, USER_ID } from './platform-db'
import { seedBudgetFoundation, insertBaseline } from './platform-budget-db'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import { DrizzleBillingScopeReader } from '@/infrastructure/db/repositories/billing-scope-reader'
import { DrizzleEnterpriseCurrentAccessReader } from '@/infrastructure/db/repositories/enterprise-current-access-reader'
import { createEnterpriseReadPorts } from '@/infrastructure/db/enterprise-unit-of-work'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import { BillingCsvParser } from '@/infrastructure/import/billing-csv-parser'
import { PrepareBillingImport } from '@/application/platform/use-cases/billing/prepare-billing-import'
import { ConfirmBillingImport } from '@/application/platform/use-cases/billing/confirm-billing-import'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { CryptoIdGenerator } from '@/infrastructure/system/system-services'
import { CompareBillingScope } from '@/application/enterprise/use-cases/compare-billing-scope'
import type {
  BillingScopeProjection,
  BillingScopeProjectionReader,
  BillingScopeReadUnitOfWork,
  BillingScopeSelection,
} from '@/application/enterprise/ports/billing-scope-reader'
import type {
  BillingScopeMapping,
  BillingScopePlan,
} from '@/domain/enterprise/billing-scope-comparison'

export const billingScopePlan: BillingScopePlan = {
  organizationId: ORG_ID,
  dataMode: 'demo',
  serviceId: '00000000-0000-4000-8000-000000008001',
  period: { start: '2026-09-01T00:00:00.000Z', end: '2026-10-01T00:00:00.000Z', timeZone: 'UTC' },
  currency: 'USD',
  recognitionBasis: 'period_cost',
  scopeKey: 'api',
  amount: '25',
  complete: true,
  boundaryRevisionId: '00000000-0000-4000-8000-000000008002',
  definitionRevisionId: '00000000-0000-4000-8000-000000008003',
  components: ['charge', 'tax', 'credit', 'refund'],
}
export const BILLING_SCOPE_MAPPING_ID = '00000000-0000-4000-8000-000000008004'
export const billingScopeSelection: BillingScopeSelection = {
  organizationId: ORG_ID,
  dataMode: 'demo',
  serviceId: billingScopePlan.serviceId,
  period: billingScopePlan.period,
  provider: 'openai',
  externalAccountId: 'acct',
  costKind: 'invoiced_cost',
  mappingRevisionId: BILLING_SCOPE_MAPPING_ID,
  join: 'cost_only',
}
export const BILLING_SCOPE_HEADER =
  'external_account_id,period_start,period_end,record_kind,source_record_id,cost_kind,amount,currency,component,external_project_id,workspace_id,model_id,tax_included,credits_included,finalized'
export const billingScopeCsvRow = (
  amount = '20',
  component = 'charge',
  sourceRecordId = 'invoice-1',
  periodStart = '2026-09-01',
  periodEnd = '2026-10-01',
  costKind = 'invoiced_cost',
) =>
  `acct,${periodStart},${periodEnd},cost,${sourceRecordId},${costKind},${amount},USD,${component},proj_a,workspace_a,model_a,true,false,true`

/** 물리 입력은 모두 합성이다. projection/mapping은 계약 fixture이고, DB/parser/access는 실제 로컬 adapter다. */
export async function createBillingScopeFixture() {
  const database = await createTestDatabase()
  try {
    await seedBudgetFoundation(database)
    await insertBaseline(database)
    const context = {
      actor: {
        kind: 'user' as const,
        userId: USER_ID,
        verifiedEmail: 'owner@example.com',
        memberships: [{ organizationId: ORG_ID, roles: ['admin' as const] }],
        platformRoles: [],
      },
      requestId: 'billing-scope-synthetic',
      now: new Date('2026-10-01T00:00:00.000Z'),
    }
    const legacy = new DrizzleUnitOfWork(database.db)
    const importer = new PrepareBillingImport({
      unitOfWork: legacy,
      parser: new BillingCsvParser(),
      ids: new CryptoIdGenerator(),
      hasher: new Sha256Hasher(),
    })
    const confirm = new ConfirmBillingImport(legacy)
    let projection: BillingScopeProjection = {
      syntheticDependency: true,
      plan: billingScopePlan,
      outcome: null,
      values: [],
      counterfactual: null,
    }
    let mappingOverrides: Partial<BillingScopeMapping> = {},
      missingMapping = false,
      projectionMissing = false
    let beforeRevalidate: (() => Promise<void>) | null = null
    const projectionReader: BillingScopeProjectionReader = {
      requiredReadReferences: () => [],
      readProjection: async () => (projectionMissing ? null : projection),
      mapRecord: async (_selection, record) =>
        missingMapping
          ? null
          : {
              organizationId: ORG_ID,
              dataMode: 'demo',
              serviceId: billingScopePlan.serviceId,
              recognitionBasis: 'period_cost',
              scopeKey: 'api',
              boundaryRevisionId: billingScopePlan.boundaryRevisionId,
              definitionRevisionId: billingScopePlan.definitionRevisionId,
              mappingRevisionId: BILLING_SCOPE_MAPPING_ID,
              economicEventId: String(
                (record.original as unknown as Record<string, unknown>).sourceRecordId,
              ),
              complete: true,
              ...mappingOverrides,
            },
    }
    // 시험에서 공통 builder와 leaf reader를 같은 DB transaction에 주입한다.
    const unitOfWork: BillingScopeReadUnitOfWork = {
      readSnapshot: (work) =>
        database.db.transaction(async (transaction) => {
          const db = transaction as unknown as PlatformDatabase
          await db.execute(sql`set transaction isolation level repeatable read read only`)
          const common = createEnterpriseReadPorts(db)
          return work({
            currentAccess: common.currentAccess,
            billingScope: new DrizzleBillingScopeReader(db, projectionReader),
          })
        }),
      revalidateReadAccess: async (request) => {
        await beforeRevalidate?.()
        await new DrizzleEnterpriseCurrentAccessReader(database.db).requireReadAccess(request)
      },
    }
    const compare = new CompareBillingScope({ unitOfWork, hasher: new Sha256Hasher() })
    async function upload(rows: readonly string[]) {
      const csv = [BILLING_SCOPE_HEADER, ...rows].join('\n')
      const prepared = await importer.prepare({
        organizationId: ORG_ID,
        provider: 'openai',
        fileName: 'billing-scope-synthetic.csv',
        bytes: new TextEncoder().encode(csv),
      })
      const detail = await importer.execute(context, prepared)
      return { detail, csv }
    }
    return {
      database,
      context,
      compare,
      confirm,
      legacy,
      projectionReader,
      upload,
      setProjection: (value: Omit<BillingScopeProjection, 'syntheticDependency'>) => {
        projection = { ...value, syntheticDependency: true }
      },
      setMapping: (value: Partial<BillingScopeMapping>) => {
        mappingOverrides = value
      },
      setMissingMapping: (value: boolean) => {
        missingMapping = value
      },
      setProjectionMissing: (value: boolean) => {
        projectionMissing = value
      },
      beforeRevalidate: (callback: () => Promise<void>) => {
        beforeRevalidate = callback
      },
    }
  } catch (error) {
    await database.close()
    throw error
  }
}
