import 'server-only'
import { createHash } from 'node:crypto'
import type { Hasher, ByteHasher } from '@/application/ports/hasher'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  BillingDemoFixture,
  BillingDemoFixtureReader,
} from '@/application/enterprise/ports/billing-demo-fixture-reader'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { ArchivedBillingCsvParser1 } from '@/infrastructure/import/archives/billing-csv-1/billing-csv-parser'
import parserManifest from '@/infrastructure/import/archives/billing-csv-1/manifest.json'
import { createPresentationSeedCommands } from './presentation-seed-commands'

export function presentationBillingFixture(id: string, expectedOrganizationId?: string) {
  const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}'
  const match = new RegExp(`^presentation-g06-v1:(${uuid}):(${uuid})$`, 'i').exec(id)
  if (
    !match ||
    (expectedOrganizationId && match[1]!.toLowerCase() !== expectedOrganizationId.toLowerCase())
  )
    throw new PlatformError('NOT_FOUND')
  const suffix = createHash('sha256')
    .update(
      canonicalJson({
        organizationId: match[1]!.toLowerCase(),
        sessionId: match[2]!.toLowerCase(),
        version: 'presentation-g06-v1',
      }),
    )
    .digest('hex')
    .slice(0, 32)
  const externalAccountId = `hb-${suffix}`
  const sourceRecordId = `event-${suffix}`
  const header =
    'external_account_id,period_start,period_end,record_kind,source_record_id,cost_kind,amount,currency,component,external_project_id,workspace_id,model_id,tax_included,credits_included,finalized,note'
  const row = (kind: string, amount: string) =>
    `${externalAccountId},2026-09-01,2026-10-01,cost,${sourceRecordId},${kind},${amount},USD,charge,quality-reports,quality-reports,report-model,false,false,true,같은 비용 사건의 다른 표현`
  const invoiceCsv = [header, row('invoiced_cost', '110')].join('\n')
  const mixedCsv = [header, row('usage_estimate', '100'), row('invoiced_cost', '110')].join('\n')
  const bytes = new TextEncoder().encode(invoiceCsv)
  const parsed = new ArchivedBillingCsvParser1().parse({ bytes })
  const fixture: BillingDemoFixture = {
    fixtureId: id.toLowerCase(),
    provider: 'openai',
    externalAccountId,
    costKind: 'invoiced_cost',
    period: { start: '2026-09-01T00:00:00.000Z', end: '2026-10-01T00:00:00.000Z', timeZone: 'UTC' },
    rawBytesHash: createHash('sha256').update(bytes).digest('hex'),
    parser: {
      version: 'billing-csv/1',
      artifactHash: parserManifest.artifactHash,
      fieldMappingHash: createHash('sha256')
        .update(canonicalJson({ header, columns: Object.keys(parsed.rows[0]!.values) }))
        .digest('hex'),
    },
    origin: 'bundled_synthetic_fixture',
    syntheticDependency: true,
    bytes,
  }
  return { fixture, mixedCsv, invoiceCsv, sourceRecordId }
}

export async function createPresentationBillingInputs(
  hasher: Hasher & ByteHasher,
  input: EnterpriseScope & {
    readonly sessionId: string
    readonly datasetVersion: string
    readonly origin: string
  },
) {
  createPresentationSeedCommands(hasher, input)
  if (input.datasetVersion !== 'enterprise-presentation/2026-10-v1')
    throw new PlatformError('NOT_FOUND')
  const id = `presentation-g06-v1:${input.organizationId.toLowerCase()}:${input.sessionId.toLowerCase()}`
  const { fixture, mixedCsv, invoiceCsv, sourceRecordId } = presentationBillingFixture(
    id,
    input.organizationId,
  )
  if ((await hasher.sha256HexOfBytes(fixture.bytes)) !== fixture.rawBytesHash)
    throw new PlatformError('INTEGRITY_VIOLATION')
  const fixtureReader: BillingDemoFixtureReader = {
    list: () => {
      const { bytes: _bytes, ...metadata } = fixture
      void _bytes
      return [structuredClone(metadata)]
    },
    get: (id) => {
      if (id !== fixture.fixtureId) throw new PlatformError('NOT_FOUND')
      return structuredClone(fixture)
    },
  }
  return {
    mixedCsv,
    invoiceCsv,
    fixtureId: fixture.fixtureId,
    sourceRecordId,
    period: fixture.period,
    externalAccountId: fixture.externalAccountId,
    fixtureReader,
  }
}
