import { describe, expect, it } from 'vitest'
import {
  j08QuoteFields,
  j08RevenueRows,
} from '../../../support/enterprise-ui-j08-commercial-fields'
import { assertCommercialContractRevision } from '@/domain/enterprise/commercial-contract'
import { assertRevenueDataset, summarizeRevenue } from '@/domain/enterprise/revenue-dataset'
import { EnterpriseRevenueParser } from '@/infrastructure/enterprise/revenue-parser'
const id = '00000000-0000-4000-8000-000000000601',
  period = { start: '2026-10-01T00:00:00Z', end: '2026-10-08T00:00:00Z', timeZone: 'UTC' },
  scope = { organizationId: '00000000-0000-4000-8000-000000000201', dataMode: 'customer' as const },
  meta = {
    ...scope,
    id,
    entityId: '00000000-0000-4000-8000-000000000602',
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: 'a'.repeat(64),
    createdAt: period.end,
    createdBy: id,
  }
describe('J08 typed 합성 계약·매출 후보의 근거 경계', () => {
  it('견적은 native 계약으로 유효하며 체결·확정 지급으로 승격할 수 없다', () => {
    const fields = j08QuoteFields(period, {
        ...scope,
        scope: 'organization',
        dataType: 'synthetic_fixture',
        revisionId: id,
        applicabilityRevisionId: id,
      }),
      contract = { ...fields, ...meta, paymentEvents: [] }
    expect(() => assertCommercialContractRevision(contract)).not.toThrow()
    expect(contract).toMatchObject({
      status: 'quote',
      executedAt: null,
      termination: 'unknown',
      paymentEvents: [],
      publicPriceReleaseId: null,
    })
    expect(() => assertCommercialContractRevision({ ...contract, status: 'executed' })).toThrow()
  })
  it('native parser는 원매출·할인·환불을 분리하고 인식 7을 가정·합성으로 유지한다', () => {
    const records = j08RevenueRows(period),
      parsed = new EnterpriseRevenueParser().parse(
        new TextEncoder().encode(JSON.stringify(records)),
        'enterprise-revenue-json/1',
      )
    expect(parsed.errors).toEqual([])
    expect(parsed.records).toEqual(records)
    const dataset = {
      ...meta,
      serviceId: id,
      definitionRevisionId: id,
      segmentRevisionId: id,
      sourceImportId: id,
      sourceHash: 'b'.repeat(64),
      mappingRevisionId: id,
      period,
      records: parsed.records,
      completeness: 'complete' as const,
      missingScope: null,
      datumBasis: 'assumed' as const,
      syntheticDependency: true,
    }
    expect(() => assertRevenueDataset(dataset)).not.toThrow()
    expect(
      summarizeRevenue(dataset, {
        period,
        currency: 'USD',
        unit: 'effective_completion',
        recognitionPolicy: 'service_period',
      }),
    ).toEqual({
      status: 'calculated',
      revenue: '7',
      currency: 'USD',
      basis: 'assumed',
      syntheticDependency: true,
    })
    expect(() => assertRevenueDataset({ ...dataset, datumBasis: 'observed' })).toThrow()
  })
})
