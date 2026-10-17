'use client'
import {
  presentationBusinessValue,
  presentationFlatRows,
  presentationCsv,
} from '@/presentation/enterprise/presentation-values'

/** 호출자가 현재 원문·보고 권리를 확인한 고정 결과만 전달합니다. */
export function downloadPresentationCsv(fileName: string, source: unknown) {
  const content = presentationCsv([
    ['항목', '값'],
    ...presentationFlatRows(presentationBusinessValue(source)),
  ])
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }))
  try {
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = fileName
    anchor.click()
  } finally {
    URL.revokeObjectURL(url)
  }
  return content
}
