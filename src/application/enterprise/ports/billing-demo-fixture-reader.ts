import type { EnterprisePeriod } from '@/domain/enterprise/context'
export interface BillingDemoFixture {
  readonly fixtureId: string
  readonly provider: string
  readonly externalAccountId: string
  readonly costKind: 'invoiced_cost'
  readonly period: EnterprisePeriod
  readonly rawBytesHash: string
  readonly parser: {
    readonly version: 'billing-csv/1'
    readonly artifactHash: string
    readonly fieldMappingHash: string
  }
  readonly origin: 'bundled_synthetic_fixture'
  readonly syntheticDependency: true
  readonly bytes: Uint8Array
}
export interface BillingDemoFixtureReader {
  list(): readonly Omit<BillingDemoFixture, 'bytes'>[]
  get(id: string): BillingDemoFixture
}
