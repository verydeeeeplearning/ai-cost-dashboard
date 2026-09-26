import { describe, expect, it } from 'vitest'
import type { ResultDocumentDto } from '@/application/dtos/result-document'
import type { DocumentExporter, ExportedFile } from '@/application/ports/result-exporter'
import { ExportResultJson } from '@/application/use-cases/export-result-json'
import { JsonResultExporter } from '@/infrastructure/export/json-result-exporter'
import {
  FakeHasher,
  FakeReferenceDataRepository,
  syntheticScenario,
} from '../../support/application'

/** 합성 기준정보로 만든 결과 문서다. 원화 표시와 미산정 금액을 포함한다. */
async function documentOf(): Promise<ResultDocumentDto> {
  let captured: ResultDocumentDto | undefined
  const exporter: DocumentExporter = {
    exportDocument(document, baseName): ExportedFile {
      captured = document
      return { fileName: baseName, mimeType: '', content: '' }
    },
  }
  const result = await new ExportResultJson({
    referenceData: new FakeReferenceDataRepository(),
    hasher: new FakeHasher(),
    exporter,
  }).execute(
    syntheticScenario({
      displayCurrency: 'KRW',
      selection: { chat: 'api-basic', analysis: 'gpu-instance', agent: 'api-flagship' },
    }),
  )
  if (!result.ok || captured === undefined) throw new Error('문서를 만들지 못했다')
  return captured
}

describe('JsonResultExporter', () => {
  it('결과 문서를 들여쓰기 2칸의 UTF-8 JSON 파일로 만들고, 다시 읽으면 같은 문서다', async () => {
    // Arrange
    const document = await documentOf()

    // Act
    const file = new JsonResultExporter().exportDocument(document, 'ai-cost-run-0123456789abcdef')

    // Assert
    expect(file.fileName).toBe('ai-cost-run-0123456789abcdef.json')
    expect(file.mimeType).toBe('application/json;charset=utf-8')
    expect(
      file.content.startsWith('{\n  "format": "ai-cost-dashboard/result",\n  "version": 1,'),
    ).toBe(true)
    expect(file.content.endsWith('}\n')).toBe(true)
    expect(JSON.parse(file.content)).toStrictEqual(document)
  })

  it('금액은 자릿수를 잃지 않도록 숫자가 아니라 10진 문자열로 기록하고, 미산정 금액은 null로 기록한다', async () => {
    // Arrange
    const document = await documentOf()

    // Act
    const { content } = new JsonResultExporter().exportDocument(document, 'ai-cost')

    // Assert
    expect(content).toContain('"amount": "23400000"')
    expect(content).toContain('"amount": null')
    expect(content).not.toMatch(/"amount": \d/)
  })

  it('파일 이름에 사용할 수 없는 문자는 하이픈으로 바꾼다', async () => {
    // Arrange
    const document = await documentOf()

    // Act
    const file = new JsonResultExporter().exportDocument(document, 'ai cost/run:1?')

    // Assert
    expect(file.fileName).toBe('ai-cost-run-1-.json')
  })
})
