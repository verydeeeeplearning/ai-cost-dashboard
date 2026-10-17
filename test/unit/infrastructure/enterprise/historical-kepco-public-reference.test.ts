import { expect, it } from 'vitest'
import {
  HistoricalKepcoPublicReference,
  historicalKepcoReference,
  prepareHistoricalKepcoPublicSource,
} from '@/infrastructure/enterprise/historical-kepco-public-reference'
import { kepcoElectricitySnapshot } from '@/infrastructure/enterprise/kepco-public-electricity-leaf'
import { syntheticCompanyElectricityProfile } from '@/infrastructure/enterprise/synthetic-company-electricity-policy'

it('2024 과거표를 별도 고정하며 기존 2026 KEPCO 이용 제한과 미확인 효력기간을 보존합니다', async () => {
  const snapshot = historicalKepcoReference(),
    reader = new HistoricalKepcoPublicReference({ findSourceRevision: async () => null })
  const metadata = await reader.readFixed({
    kind: 'korean_electricity',
    revisionId: snapshot.revisionId,
    itemId: snapshot.itemId,
  })
  expect(metadata).toMatchObject({
    sourceRevisionId: null,
    effectivePeriod: null,
    rawBytesHash: '2c612e31e9a910f3cf26c890fcd3a4f7e68b38b398a41f2945a749c86c2877cb',
    conditions: { sourceDate: '2024-07-01' },
  })
  expect(await reader.readInput()).toBeNull()
  expect(prepareHistoricalKepcoPublicSource().rights.permissions.process).toBe('allowed')
  expect(kepcoElectricitySnapshot().rights.permissions.process).toBe('denied')
  snapshot.seasons[0]!.months[0] = 12
  expect(historicalKepcoReference().seasons[0]!.months[0]).toBe(6)
})

it('고정 한 청구월만 합성 설정을 공급하고 부분월·복수월·임의 시작일을 거절합니다', () => {
  const input = {
    organizationId: '00000000-0000-4000-8000-000000000201',
    dataMode: 'demo' as const,
    caseId: '00000000-0000-4000-8000-000000000202',
    caseRevisionId: '00000000-0000-4000-8000-000000000203',
    evaluationRunId: '00000000-0000-4000-8000-000000000204',
    evaluationFingerprint: 'a'.repeat(64),
    alternativeRevisionId: '00000000-0000-4000-8000-000000000205',
    serviceId: '00000000-0000-4000-8000-000000000206',
    serviceRevisionId: '00000000-0000-4000-8000-000000000207',
    period: { start: '2026-09-01T00:00:00Z', end: '2026-10-01T00:00:00Z', timeZone: 'Asia/Seoul' },
  }
  expect(syntheticCompanyElectricityProfile(input).input.basicCharges[0]!.billedMonths).toBe('1')
  for (const period of [
    { ...input.period, end: '2026-09-15T00:00:00Z' },
    { ...input.period, end: '2026-11-01T00:00:00Z' },
    { ...input.period, start: '2026-09-05T00:00:00Z', end: '2026-10-05T00:00:00Z' },
  ])
    expect(() => syntheticCompanyElectricityProfile({ ...input, period })).toThrow()
})
