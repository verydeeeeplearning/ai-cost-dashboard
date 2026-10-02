import { describe, expect, it } from 'vitest'
import { valueOrThrow } from '@/application/errors'
import { toResultDocument } from '@/application/mappers/result-document'
import { prepareScenario } from '@/application/scenario/prepare-scenario'
import { reportOf } from '@/application/use-cases/build-report'
import { ExportResultCsv } from '@/application/use-cases/export-result-csv'
import { resultTableFromDocument } from '@/application/platform/calculation/result-table'
import { CsvResultExporter } from '@/infrastructure/export/csv-result-exporter'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { parseResultDocument } from '@/infrastructure/persistence/result-document-schema'
import {
  FakeReferenceDataRepository,
  releaseWithDiscounts,
  syntheticScenario,
} from '../../../support/application'

const dependencies = () => ({
  referenceData: new FakeReferenceDataRepository(releaseWithDiscounts()),
  hasher: new Sha256Hasher(),
})
function input() {
  const raw = syntheticScenario()
  return {
    ...raw,
    schemaVersion: 6 as const,
    selection: raw.baselineSelection,
    adoptedImprovements: {
      modelRouting: {
        enabled: true,
        workloadIds: ['agent'],
        topShare: '0.5',
        routedOptionId: 'api-basic',
      },
      contextReduction: { enabled: true, workloadIds: ['agent'], reduction: '0.2' },
      promptCaching: { enabled: true, workloadIds: ['agent'], readShare: '0.5', writeShare: '0' },
      batchProcessing: { enabled: true, workloadIds: ['agent'], share: '0.5' },
    },
  }
}

describe('채택한 결과 문서와 출력의 동일성', () => {
  it.each(['비중', '숫자가 아닌 비중', '요청 수', '원래 업무', '통화', '채택 규칙'] as const)(
    '조작한 처리 분기 근거를 읽지 않는다: %s',
    async (change) => {
      const original = input()
      const document = structuredClone(
        toResultDocument(reportOf(await prepareScenario(original, dependencies())), original),
      )
      if (document.version !== 2) throw new Error('결과 형식이 다르다')
      const first = document.decisionEvidence.processingBranches[0]!
      const branch = {
        ...first,
        ...(change === '비중' ? { requestShare: '1.1' } : {}),
        ...(change === '숫자가 아닌 비중' ? { requestShare: 'invalid' } : {}),
        ...(change === '요청 수' ? { monthlyRequests: '-1' } : {}),
        ...(change === '원래 업무' ? { originalWorkloadId: 'missing' } : {}),
        ...(change === '통화' ? { cost: { ...first.cost!, currency: 'JPY' } } : {}),
      }
      expect(() =>
        parseResultDocument({
          ...document,
          decisionEvidence: {
            ...document.decisionEvidence,
            ...(change === '채택 규칙' ? { adoptedImprovements: null } : {}),
            processingBranches: [branch, ...document.decisionEvidence.processingBranches.slice(1)],
          },
        }),
      ).toThrow()
    },
  )

  it('실제 처리 분기에 요청 비중·월 요청·비용을 기록하고 원래 업무와 기간 합계를 유지한다', async () => {
    const original = input()
    const document = toResultDocument(
      reportOf(await prepareScenario(original, dependencies())),
      original,
    )
    if (document.version !== 2) throw new Error('결과 형식이 다르다')
    const branches = document.decisionEvidence.processingBranches.filter(
      (row) =>
        row.selection === 'selected' && row.periodId === 'Y1' && row.originalWorkloadId === 'agent',
    )
    expect(
      branches.map((row) => [
        row.workloadId,
        row.requestShare,
        row.monthlyRequests,
        row.cost?.amount,
      ]),
    ).toEqual([
      ['agent', '0.5', '1000', '648'],
      ['agent-routed', '0.5', '1000', '129.6'],
    ])
    expect(document.workloads.find((row) => row.workloadId === 'agent')).toMatchObject({
      optionName: '여러 처리 경로',
      cumulative: { amount: '2332.8' },
    })
    expect(document.selected.cumulative.amount).toBe('14212.8')
    expect(parseResultDocument(document)).toEqual(document)
  })

  it('브라우저 CSV와 서버 CSV가 같은 결과 문서를 투영하고 모델별 처리 경로를 함께 내보낸다', async () => {
    const original = input()
    const deps = dependencies()
    const document = toResultDocument(reportOf(await prepareScenario(original, deps)), original)
    const exporter = new CsvResultExporter()
    const expected = exporter.exportTable(
      resultTableFromDocument(document),
      `ai-cost-${document.record.runId}`,
    )
    const actual = valueOrThrow(await new ExportResultCsv({ ...deps, exporter }).execute(original))
    expect(actual).toEqual(expected)
    expect(actual.content).toContain('처리 분기')
    expect(actual.content).toContain('API api-flagship')
    expect(actual.content).toContain('API api-basic')
    expect(actual.content).toContain('agent-routed')
    expect(actual.content.charCodeAt(0)).toBe(0xfeff)
    expect(actual.content).toContain('\r\n')
  })
})
