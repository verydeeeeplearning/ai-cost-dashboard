import type { ResultDocumentDto } from '@/application/dtos/result-document'

/** 내보낼 표다. 모든 값은 문자열이며, 금액이 없는 칸은 빈 문자열이다. */
export interface ExportTable {
  readonly columns: readonly string[]
  readonly rows: readonly (readonly string[])[]
}

export interface ExportedFile {
  readonly fileName: string
  readonly mimeType: string
  readonly content: string
}

export interface ResultExporter {
  exportTable(table: ExportTable, baseName: string): ExportedFile
}

/** 결과 문서를 파일로 만든다. 문서의 내용은 유스케이스가 정하고, 어댑터는 파일 형식만 정한다. */
export interface DocumentExporter {
  exportDocument(document: ResultDocumentDto, baseName: string): ExportedFile
}
