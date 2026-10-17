import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { DecisionCsvDownload } from '@/app/enterprise/decision-csv-download'
import type { ReviewExportFile } from '@/infrastructure/api-client/enterprise-review-export-api-client'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
const file: ReviewExportFile = {
  bytes: new Uint8Array([65]),
  fileName: 'fixed.csv',
  mimeType: 'text/csv; charset=utf-8',
  contentHash: 'a'.repeat(64),
}
it('대상이 바뀌어 해제된 화면의 늦은 CSV를 저장하지 않습니다', async () => {
  let complete!: (value: ReviewExportFile) => void, signal: AbortSignal | undefined
  const create = vi.fn(),
    failure = vi.fn()
  vi.stubGlobal(
    'URL',
    class extends URL {
      static override createObjectURL = create
    },
  )
  const download = vi.fn((current: AbortSignal) => {
    signal = current
    return new Promise<ReviewExportFile>((resolve) => {
      complete = resolve
    })
  })
  const ui = render(
    <DecisionCsvDownload label="비교 CSV" download={download} onFailure={failure} />,
  )
  fireEvent.click(screen.getByRole('button', { name: '비교 CSV' }))
  expect(screen.getByRole('button', { name: 'CSV 준비 중' })).toBeDisabled()
  ui.unmount()
  expect(signal?.aborted).toBe(true)
  await act(async () => {
    complete(file)
    await Promise.resolve()
  })
  expect(create).not.toHaveBeenCalled()
  expect(failure).not.toHaveBeenCalled()
})
it('현재 권리 검사가 거부한 CSV는 파일로 만들지 않고 상위 화면에 실패를 전달합니다', async () => {
  const failure = vi.fn(),
    error = new Error('현재 보고 권한 없음'),
    create = vi.fn()
  vi.stubGlobal(
    'URL',
    class extends URL {
      static override createObjectURL = create
    },
  )
  render(
    <DecisionCsvDownload
      label="비교 CSV"
      download={async () => {
        throw error
      }}
      onFailure={failure}
    />,
  )
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: '비교 CSV' }))
  })
  expect(failure).toHaveBeenCalledWith(error)
  expect(create).not.toHaveBeenCalled()
})
