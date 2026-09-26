import type { ResultDocumentDto } from '@/application/dtos/result-document'
import type { DocumentExporter, ExportedFile } from '@/application/ports/result-exporter'
import { exportFileName } from './file-name'

const INDENT = 2

/**
 * 결과 문서를 들여쓰기 2칸의 JSON 파일로 만든다. 금액은 문서가 정한 10진 문자열을 그대로 기록하므로, 숫자로 바꾸면서
 * 자릿수를 잃지 않는다. 파일 끝에는 줄바꿈을 붙인다.
 */
export class JsonResultExporter implements DocumentExporter {
  exportDocument(document: ResultDocumentDto, baseName: string): ExportedFile {
    return {
      fileName: exportFileName(baseName, 'json'),
      mimeType: 'application/json;charset=utf-8',
      content: `${JSON.stringify(document, null, INDENT)}\n`,
    }
  }
}
