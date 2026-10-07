import { describe, expect, it } from 'vitest'
import { FixedEnterprisePublicObservationReader } from '@/infrastructure/enterprise/fixed-public-observation-reader'
import { ReviewEnterprisePublicObservations } from '@/application/enterprise/use-cases/review-public-observations'
import {
  enterprisePowerValidity,
  enterpriseBenchmarkReliability,
  enterprisePublicReferenceFreshness,
  summarizeEnterprisePublicAudit,
} from '@/domain/enterprise/public-evidence-observation'
describe('실제 고정한 P04/P05 공개 표본의 적용 범위', () => {
  it('실제 154개 표본을 조건으로 재검사하여 선택64·제외90을 재현한다', async () => {
    const useCase = new ReviewEnterprisePublicObservations(
      new FixedEnterprisePublicObservationReader(),
      { now: () => '2026-10-07T00:00:00Z' },
    )
    const result = await useCase.execute('inferencex-observed-2026-10-05', {
      model: 'dsv4',
      inputTokens: 8192,
      outputTokens: 1024,
    })
    expect(result.selection).toMatchObject({
      requestRows: 154,
      selectedRows: 64,
      excludedRows: 90,
      availabilityMeaning: 'measured_configuration_found',
      providerInventoryConfirmed: false,
      customerQualityConfirmed: false,
    })
    expect(new Set(result.selection.selected.map((row) => row.hardware))).toEqual(
      new Set(['b200', 'mi355x']),
    )
    expect(result.fixed).toMatchObject({
      syntheticDependency: false,
      rawBytesHash: null,
      rights: 'unconfirmed',
    })
    expect(result.reliability).toMatchObject({ total: 0, status: 'unmeasured', successRate: null })
    expect(result.auditFreshness).toMatchObject({
      status: 'stale',
      automaticPublicationAllowed: false,
    })
  })
  it('strictV2 유효·미유효·미확인과 미측정 성공률을 구분한다', () => {
    expect(enterprisePowerValidity({ power_valid: 1, power_metric_schema_version: 2 })).toBe(
      'valid',
    )
    expect(enterprisePowerValidity({ power_valid: 0, power_metric_schema_version: 2 })).toBe(
      'invalid',
    )
    expect(enterprisePowerValidity({ power_valid: 1 })).toBe('unconfirmed')
    expect(enterpriseBenchmarkReliability(0, 0)).toEqual({
      status: 'unmeasured',
      successes: 0,
      total: 0,
      successRate: null,
    })
    expect(enterpriseBenchmarkReliability(0, 3)).toMatchObject({
      status: 'measured',
      successRate: 0,
    })
  })
  it('조회 시각으로 오래된 원문 생성일을 덮거나 skipped를 pass로 집계하지 않는다', () => {
    expect(
      enterprisePublicReferenceFreshness(
        '2026-08-27T10:33:28Z',
        10,
        '2026-10-07T00:00:00Z',
        'current',
      ),
    ).toMatchObject({ status: 'stale', automaticPublicationAllowed: false })
    expect(
      summarizeEnterprisePublicAudit([
        { id: 'one', status: 'pass' },
        { id: 'two', status: 'skipped' },
      ]),
    ).toMatchObject({
      passed: 1,
      skipped: 1,
      allChecksPassed: false,
      checks: [{ status: 'pass' }, { status: 'skipped' }],
    })
  })
})
