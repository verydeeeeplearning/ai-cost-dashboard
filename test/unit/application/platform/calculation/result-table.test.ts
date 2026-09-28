import { describe, expect, it } from 'vitest'
import { toResultDocument } from '@/application/mappers/result-document'
import { resultTableFromDocument } from '@/application/platform/calculation/result-table'
import { ExportResultCsv, EXPORT_COLUMNS } from '@/application/use-cases/export-result-csv'
import { prepareScenario } from '@/application/scenario/prepare-scenario'
import { reportOf } from '@/application/use-cases/build-report'
import type { ExportTable } from '@/application/ports/result-exporter'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { JsonReferenceDataRepository } from '@/infrastructure/reference-data/json-reference-data-repository'
import workbook from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import { PARITY_SCENARIOS } from '../../../../support/scenarios'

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
})
