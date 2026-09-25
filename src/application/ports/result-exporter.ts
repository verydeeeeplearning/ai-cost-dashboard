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
