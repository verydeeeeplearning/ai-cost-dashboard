import type { BillingProduction } from '@/application/enterprise/use-cases/billing-production'
import type { BillingDemoFixtureReader } from '@/application/enterprise/ports/billing-demo-fixture-reader'
import type { BillingMappingFields } from '@/domain/enterprise/billing-scope-mapping'
import type { BillingScopeComparisonDto } from '@/application/enterprise/dtos/billing-scope-comparison'
import type { BillingImportDetailDto } from '@/application/platform/dtos/billing'
import type { ConfirmBillingImportInput } from '@/application/platform/use-cases/billing/confirm-billing-import'
import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import { PlatformApiClient } from './platform-api-client'
import { enterpriseId } from './enterprise-path'
import { enterpriseServerPath } from './enterprise-wire'
export type BillingPreviewView = Awaited<ReturnType<BillingProduction['preview']>>
export type BillingMappingView = Awaited<ReturnType<BillingProduction['read']>>
export type BillingFixtureView = ReturnType<BillingDemoFixtureReader['list']>[number]
export class EnterpriseBillingScopeApiClient {
  constructor(private readonly api: PlatformApiClient) {}
  private path(scope: EnterpriseScopeDto, leaf: string) {
    if (scope.dataMode !== 'demo') throw new TypeError('고정 합성 청구는 demo 범위로만 처리합니다.')
    return enterpriseServerPath(scope, leaf)
  }
  fixtures(
    scope: EnterpriseScopeDto,
    signal?: AbortSignal,
  ): Promise<readonly BillingFixtureView[]> {
    return this.api.request(`${this.path(scope, 'billing-demo-fixtures')}?dataMode=demo`, {
      signal,
    })
  }
  preview(
    scope: EnterpriseScopeDto,
    fixtureId: string,
    key: string,
    signal?: AbortSignal,
  ): Promise<BillingPreviewView> {
    const path = this.path(scope, 'billing-demo-imports')
    enterpriseId(key)
    return this.api.request(path, {
      method: 'POST',
      body: { fixtureId },
      idempotencyKey: key,
      signal,
    })
  }
  readImport(importId: string, signal?: AbortSignal): Promise<BillingImportDetailDto> {
    return this.api.request(`/api/billing/imports/${enterpriseId(importId)}`, { signal })
  }
  confirm(
    importId: string,
    body: ConfirmBillingImportInput,
    key: string,
    signal?: AbortSignal,
  ): Promise<BillingImportDetailDto> {
    enterpriseId(key)
    return this.api.request(`/api/billing/imports/${enterpriseId(importId)}/confirm`, {
      method: 'POST',
      body,
      idempotencyKey: key,
      signal,
    })
  }
  create(
    scope: EnterpriseScopeDto,
    body: BillingMappingFields,
    key: string,
    signal?: AbortSignal,
  ): Promise<BillingMappingView> {
    const path = this.path(scope, 'billing-scope-mappings')
    enterpriseId(key)
    return this.api.request(path, { method: 'POST', body, idempotencyKey: key, signal })
  }
  revise(
    scope: EnterpriseScopeDto,
    id: string,
    fields: BillingMappingFields,
    expected: { revisionId: string; generation: number },
    key: string,
    signal?: AbortSignal,
  ): Promise<BillingMappingView> {
    const path = `${this.path(scope, 'billing-scope-mappings')}/${enterpriseId(id)}/revisions`
    enterpriseId(key)
    return this.api.request(path, {
      method: 'POST',
      body: { ...fields, expected },
      idempotencyKey: key,
      signal,
    })
  }
  read(
    scope: EnterpriseScopeDto,
    id: string,
    revisionId?: string,
    signal?: AbortSignal,
  ): Promise<BillingMappingView> {
    return this.api.request(
      `${this.path(scope, 'billing-scope-mappings')}/${enterpriseId(id)}?dataMode=demo${revisionId ? `&revisionId=${enterpriseId(revisionId)}` : ''}`,
      { signal },
    )
  }
  compare(
    scope: EnterpriseScopeDto,
    revisionId: string,
    join: 'cost_only' | 'cost_outcome_value',
    expectedFingerprint?: string,
    signal?: AbortSignal,
  ): Promise<BillingScopeComparisonDto> {
    const query = new URLSearchParams({
      dataMode: 'demo',
      mappingRevisionId: enterpriseId(revisionId),
      join,
    })
    if (expectedFingerprint) query.set('expectedFingerprint', expectedFingerprint)
    return this.api.request(`${this.path(scope, 'billing-scope-comparisons')}?${query}`, { signal })
  }
}
