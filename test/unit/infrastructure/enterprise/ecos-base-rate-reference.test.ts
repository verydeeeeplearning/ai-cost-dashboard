import { expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { assertEvidenceLocation } from '@/domain/enterprise/evidence-source'
import {
  EcosBaseRateReference,
  ecosBaseRateDocument,
  prepareEcosBaseRateSource,
} from '@/infrastructure/enterprise/ecos-base-rate-reference'
it('실제 ECOS 계열·일별 관측·연% 원문과 한국은행 작성분의 출처 조건을 고정합니다', async () => {
  const source = ecosBaseRateDocument()
  const bytes = readFileSync(
    'src/infrastructure/reference-data/public-economic/raw/ecos-base-rate-20241128.json',
  )
  expect(createHash('sha256').update(bytes).digest('hex')).toBe(source.rawBytesHash)
  expect(JSON.parse(bytes.toString('utf8')).StatisticSearch.row[0]).toMatchObject({
    STAT_CODE: '722Y001',
    ITEM_CODE1: '0101000',
    TIME: '20241128',
    UNIT_NAME: '연%',
    DATA_VALUE: '3',
  })
  const reader = new EcosBaseRateReference({ findSourceRevision: async () => null })
  const request = {
    kind: 'macro_series' as const,
    revisionId: source.revisionId,
    itemId: source.itemId,
  }
  expect(await reader.readFixed(request)).toMatchObject({
    timestamps: { observedAt: '2024-11-28', publishedAt: '2024-11-28' },
    unit: 'annual_percent',
    conditions: { seriesCode: '722Y001', frequency: 'daily', companyWacc: 'unconfirmed' },
    syntheticDependency: false,
  })
  expect(await reader.readInput(request)).toBeNull()
  expect(prepareEcosBaseRateSource().rights.permissions).toMatchObject({
    process: 'allowed',
    internal_report: 'allowed',
  })
  expect(() =>
    assertEvidenceLocation(prepareEcosBaseRateSource().rights.evidenceLocation!),
  ).not.toThrow()
  expect(prepareEcosBaseRateSource().rights.restrictions).toContain(
    `공식 이용지침 공지: ${source.licenseEvidenceLocation}`,
  )
})
