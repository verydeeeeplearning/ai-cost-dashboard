import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { EnterpriseDocumentExtractionAdapter } from '@/infrastructure/enterprise/document-extraction'
import { ReviewEnterpriseDocumentExtraction } from '@/application/enterprise/use-cases/review-document-extraction'
import {
  evidenceRights,
  evidenceContext,
  evidenceSource,
  EVIDENCE_TIME,
} from '../../../support/enterprise-evidence'
const input = (text: string) => ({
  bytes: new TextEncoder().encode(text),
  mimeType: 'text/csv',
  expectedColumns: ['rate', 'currency', 'unit', 'region'],
  mappingVersion: 'price-map/1',
  coverage: { capturedPages: 1, totalPages: 1 },
})
describe('자료 추출의 원문·열 순서·부분 범위', () => {
  const adapter = new EnterpriseDocumentExtractionAdapter()
  it('실제 바이트 해시와 정규화 해시를 분리하고 단위·통화·지역을 보존한다', async () => {
    const source = input('rate,currency,unit,region\n6.88,USD,gpu_hour,us-east-1')
    const result = await adapter.extract(source)
    expect(result.rawBytesHash).toBe(createHash('sha256').update(source.bytes).digest('hex'))
    expect(result.normalizationHash).not.toBe(result.rawBytesHash)
    expect(result.rows).toEqual([
      { rate: '6.88', currency: 'USD', unit: 'gpu_hour', region: 'us-east-1' },
    ])
  })
  it('부분 페이지·거부 행·빈 응답을 전체 또는 확정 0으로 표시하지 않는다', async () => {
    const source = input(
      'rate,currency,unit,region\n6.88,USD,gpu_hour,us-east-1\n5,,gpu_hour,us-east-1',
    )
    expect(
      await adapter.extract({ ...source, coverage: { capturedPages: 1, totalPages: 2 } }),
    ).toMatchObject({
      completeness: 'partial',
      rejectedRows: [{ reasonCode: 'ROW_FIELDS_INCOMPLETE' }],
    })
    expect(await adapter.extract(input('rate,currency,unit,region'))).toMatchObject({
      completeness: 'unknown',
      rows: [],
      reasonCode: 'EMPTY_RESPONSE_NOT_MEASURED',
    })
  })
  it('열 순서 변경과 PDF/DOCX 미검토 배치는 수동 검토 대상으로 남긴다', async () => {
    expect(
      await adapter.extract(input('currency,rate,unit,region\nUSD,6.88,gpu_hour,us-east-1')),
    ).toMatchObject({
      status: 'manual_review_required',
      rows: [],
      reasonCode: 'COLUMN_ORDER_CHANGED',
    })
    for (const mimeType of [
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ])
      expect(await adapter.extract({ ...input('합성 문서 시험'), mimeType })).toMatchObject({
        status: 'manual_review_required',
        completeness: 'unknown',
        normalizationHash: null,
      })
  })
  it('현재 권리가 없으면 추출 원문을 처리하지 않는다', async () => {
    const extractor = {
      extract: vi.fn(async () => adapter.extract(input('rate,currency,unit,region'))),
    }
    const review = new ReviewEnterpriseDocumentExtraction({
      extractor,
      clock: { now: () => EVIDENCE_TIME },
      currentRights: {
        requireCurrentRights: async () => {
          throw new Error('권리 회수')
        },
      },
    })
    await expect(
      review.execute(evidenceContext, evidenceSource.id, input('rate,currency,unit,region')),
    ).rejects.toThrow('권리 회수')
    expect(extractor.extract).not.toHaveBeenCalled()
    const authorized = new ReviewEnterpriseDocumentExtraction({
      extractor,
      clock: { now: () => EVIDENCE_TIME },
      currentRights: { requireCurrentRights: async () => evidenceRights },
    })
    expect(
      await authorized.execute(
        evidenceContext,
        evidenceSource.id,
        input('rate,currency,unit,region'),
      ),
    ).toMatchObject({ rightsRevisionId: evidenceRights.id, automaticAdoptionAllowed: false })
  })
})
