import { describe, expect, it } from 'vitest'
import { toResultDocument } from '@/application/mappers/result-document'
import { resultTableFromDocument } from '@/application/platform/calculation/result-table'
import { ExportResultCsv, EXPORT_COLUMNS } from '@/application/use-cases/export-result-csv'
import { prepareScenario } from '@/application/scenario/prepare-scenario'
import { reportOf } from '@/application/use-cases/build-report'
import type { ExportTable } from '@/application/ports/result-exporter'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { JsonReferenceDataRepository } from '@/infrastructure/reference-data/json-reference-data-repository'
import workbook from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import {
  createBundledBenchmarkRepository,
  createBundledCandidateRepository,
} from '@/infrastructure/reference-data/bundled-benchmarks'
import { hardwareParityScenario, PARITY_SCENARIOS } from '../../../../support/scenarios'

describe('저장 결과 문서의 CSV 표', () => {
  it.each(PARITY_SCENARIOS)('%s의 표는 2A 내보내기와 모든 셀이 같다', async (_name, input) => {
    const deps = {
      referenceData: new JsonReferenceDataRepository([workbook], workbook.releaseId),
      hasher: new Sha256Hasher(),
    }
    const prepared = await prepareScenario(input, deps)
    const document = toResultDocument(reportOf(prepared), input)
    let original: ExportTable | undefined
    const exported = await new ExportResultCsv({
      ...deps,
      exporter: {
        exportTable: (table) => {
          original = table
          return { content: '', fileName: '', mimeType: '' }
        },
      },
    }).execute(input)
    expect(exported.ok).toBe(true)
    const stored = resultTableFromDocument(document)
    expect(stored.columns).toEqual(EXPORT_COLUMNS)
    expect(stored).toEqual(original)
  })

  it('형식 4 하드웨어 대안 시나리오의 표는 하드웨어 출처 열까지 2A 내보내기와 모든 셀이 같다', async () => {
    const input = await hardwareParityScenario()
    const deps = {
      referenceData: new JsonReferenceDataRepository([workbook], workbook.releaseId),
      hasher: new Sha256Hasher(),
      benchmarks: createBundledBenchmarkRepository(),
      candidates: createBundledCandidateRepository(),
    }
    const prepared = await prepareScenario(input, deps)
    const document = toResultDocument(reportOf(prepared), input)
    let original: ExportTable | undefined
    const exported = await new ExportResultCsv({
      ...deps,
      exporter: {
        exportTable: (table) => {
          original = table
          return { content: '', fileName: '', mimeType: '' }
        },
      },
    }).execute(input)
    expect(exported.ok).toBe(true)
    const stored = resultTableFromDocument(document)
    expect(stored.columns).toEqual([
      ...EXPORT_COLUMNS,
      '측정 곡선',
      '스냅숏 해시',
      '근사값',
      '가격 출처',
    ])
    expect(stored.rows.some((row) => row.at(-1)?.startsWith('public_list('))).toBe(true)
    expect(stored).toEqual(original)
  })

  it('형식 5에서 환율 개정을 선택한 시나리오의 표는 적용 환율·기준일·출처·개정 열을 추가하고, 2A 내보내기와 모든 셀이 같다', async () => {
    // Arrange
    const base = PARITY_SCENARIOS[0]![1]
    const revisionId = '00000000-0000-4000-8000-00000000f001'
    const input: ScenarioInput = {
      ...base,
      schemaVersion: 5,
      displayCurrency: 'KRW',
      references: {
        publicReleaseId: base.releaseId,
        contractReleaseId: null,
        contractPolicy: 'public_only',
        valuationDate: '2026-10-01',
        exchangeRateRevisionId: revisionId,
        exchangeRate: { rate: '1355.40', asOf: '2026-09-30', provider: 'ECB' },
        throughputSelections: [],
      },
    }
    const deps = {
      referenceData: new JsonReferenceDataRepository([workbook], workbook.releaseId),
      hasher: new Sha256Hasher(),
    }
    const prepared = await prepareScenario(input, deps)
    const document = toResultDocument(reportOf(prepared), input)
    let original: ExportTable | undefined

    // Act
    const exported = await new ExportResultCsv({
      ...deps,
      exporter: {
        exportTable: (table) => {
          original = table
          return { content: '', fileName: '', mimeType: '' }
        },
      },
    }).execute(input)
    const stored = resultTableFromDocument(document)

    // Assert
    expect(exported.ok).toBe(true)
    expect(stored.columns).toEqual([
      ...EXPORT_COLUMNS,
      '적용 환율',
      '환율 기준일',
      '환율 출처',
      '환율 개정',
    ])
    expect(
      stored.rows.every((row) => row.slice(-4).join('|') === `1355.4|2026-09-30|ECB|${revisionId}`),
    ).toBe(true)
    expect(stored).toEqual(original)
  })
})
