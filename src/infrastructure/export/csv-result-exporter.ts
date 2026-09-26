import type { ExportTable, ExportedFile, ResultExporter } from '@/application/ports/result-exporter'
import { exportFileName } from './file-name'

const BOM = '﻿'
const LINE_BREAK = '\r\n'
const NUMBER_PATTERN = /^-?\d+(\.\d+)?$/
const FORMULA_PREFIX_PATTERN = /^[=+\-@\t\r]/
const QUOTE_REQUIRED_PATTERN = /[",\r\n]/

/**
 * 표를 RFC 4180 형식의 CSV로 만든다. 스프레드시트가 한글을 올바르게 읽도록 UTF-8 BOM을 붙이고,
 * 수식으로 해석될 수 있는 문자열은 작은따옴표로 시작하게 바꾼다. 숫자는 음수여도 바꾸지 않는다.
 */
export class CsvResultExporter implements ResultExporter {
  exportTable(table: ExportTable, baseName: string): ExportedFile {
    const lines = [table.columns, ...table.rows].map((row) => row.map(csvField).join(','))
    return {
      fileName: exportFileName(baseName, 'csv'),
      mimeType: 'text/csv;charset=utf-8',
      content: BOM + lines.map((line) => line + LINE_BREAK).join(''),
    }
  }
}

function csvField(value: string): string {
  const guarded =
    !NUMBER_PATTERN.test(value) && FORMULA_PREFIX_PATTERN.test(value) ? `'${value}` : value
  return QUOTE_REQUIRED_PATTERN.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded
}
