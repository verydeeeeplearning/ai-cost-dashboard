import 'server-only'
import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import manifest from '@/infrastructure/import/archives/billing-csv-1/manifest.json'
import { ArchivedBillingCsvParser1 } from '@/infrastructure/import/archives/billing-csv-1/billing-csv-parser'
import { Decimal } from '@/domain/value-objects/decimal'
import type { BillingOriginalRecord } from '@/domain/enterprise/billing-scope-comparison'
import { presentationBillingFixture } from './presentation-billing-inputs'
export const BILLING_DEMO_FIXTURE_IDS = [
  'B-CASH-BASE',
  'B-CASH-CORRECTED',
  'B-CASH-PARTIAL',
  'B-CASH-TAX-CREDIT',
] as const
export const BILLING_PARSER_ARTIFACT_HASH = manifest.artifactHash
const header =
  'external_account_id,period_start,period_end,record_kind,source_record_id,cost_kind,amount,currency,component,external_project_id,workspace_id,model_id,tax_included,credits_included,finalized,note'
const row = (
  amount: string,
  component = 'charge',
  source = 'synthetic-invoice-1',
  end = '2026-11-01',
  tax = 'false',
) =>
  `enterprise-demo-account,2026-10-01,${end},cost,${source},invoiced_cost,${amount},USD,${component},synthetic-project,synthetic-workspace,synthetic-model,${tax},false,true,SERVER BUNDLED SYNTHETIC DEMO`
export function billingDemoFixture(id: string, expectedOrganizationId?: string) {
  if (id.startsWith('presentation-g06-v1:'))
    return presentationBillingFixture(id, expectedOrganizationId).fixture
  if (!(BILLING_DEMO_FIXTURE_IDS as readonly string[]).includes(id))
    throw new PlatformError('VALIDATION_FAILED')
  const rows =
    id === 'B-CASH-TAX-CREDIT'
      ? [
          row('25', 'charge', 'synthetic-invoice-1', '2026-11-01', 'true'),
          row('2', 'tax', 'synthetic-tax-1'),
          row('-3', 'credit', 'synthetic-credit-1'),
        ]
      : [
          row(
            id === 'B-CASH-CORRECTED' ? '30' : '25',
            'charge',
            'synthetic-invoice-1',
            id === 'B-CASH-PARTIAL' ? '2026-10-02' : '2026-11-01',
          ),
        ]
  const bytes = new TextEncoder().encode([header, ...rows].join('\n'))
  const rawBytesHash = createHash('sha256').update(bytes).digest('hex')
  const parsed = new ArchivedBillingCsvParser1().parse({ bytes })
  return {
    fixtureId: id,
    provider: 'openai',
    externalAccountId: 'enterprise-demo-account',
    costKind: 'invoiced_cost' as const,
    period: {
      start: '2026-10-01T00:00:00.000Z',
      end: id === 'B-CASH-PARTIAL' ? '2026-10-02T00:00:00.000Z' : '2026-11-01T00:00:00.000Z',
      timeZone: 'UTC',
    },
    rawBytesHash,
    parser: {
      version: 'billing-csv/1' as const,
      artifactHash: BILLING_PARSER_ARTIFACT_HASH,
      fieldMappingHash: createHash('sha256')
        .update(
          canonicalJson({
            header,
            columns: parsed.rows[0]?.values ? Object.keys(parsed.rows[0].values) : [],
          }),
        )
        .digest('hex'),
    },
    origin: 'bundled_synthetic_fixture' as const,
    syntheticDependency: true as const,
    bytes,
  }
}

/** 고정 parser로 원래 열을 복원한다. 현재 parser/업무 mapping으로 암묵 전환하지 않는다. */
export function billingDemoOriginals(id: string): readonly BillingOriginalRecord[] {
  const fixture = billingDemoFixture(id),
    parsed = new ArchivedBillingCsvParser1().parse({ bytes: fixture.bytes })
  return parsed.rows.map(({ values: v }) => ({
    recordKind: 'cost',
    periodStart: v.periodStart,
    periodEnd: v.periodEnd,
    costKind: v.costKind,
    component: v.component,
    amount: Decimal.parse(v.amount).toString(),
    currency: v.currency,
    quantity: v.quantity === '' ? '' : Decimal.parse(v.quantity).toString(),
    unit: v.unit,
    sourceRecordId: v.sourceRecordId,
    externalProjectId: v.externalProjectId || null,
    workspaceId: v.workspaceId || null,
    modelId: v.modelId || null,
    dimension: v.dimension || null,
    taxIncluded: v.taxIncluded === '' ? null : v.taxIncluded === 'true',
    creditsIncluded: v.creditsIncluded === '' ? null : v.creditsIncluded === 'true',
    finalized: v.finalized === '' ? null : v.finalized === 'true',
    note: v.note || null,
  }))
}
