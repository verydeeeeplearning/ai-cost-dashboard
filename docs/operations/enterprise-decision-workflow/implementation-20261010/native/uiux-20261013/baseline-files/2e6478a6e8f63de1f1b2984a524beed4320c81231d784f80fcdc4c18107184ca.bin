'use client'
import { useEffect, useRef, useState } from 'react'
import type { ReviewExportFile } from '@/infrastructure/api-client/enterprise-review-export-api-client'
import { ScreenAction } from '@/presentation/enterprise/screen-primitives'

/** 고정 대상이 바뀌면 진행 중인 출력도 취소합니다. 받은 파일 URL은 화면에 보관하지 않습니다. */
export function DecisionCsvDownload({
  label,
  download,
  onFailure,
}: {
  readonly label: string
  readonly download: (signal: AbortSignal) => Promise<ReviewExportFile>
  readonly onFailure: (error: unknown) => void
}) {
  const controller = useRef<AbortController | null>(null),
    [busy, setBusy] = useState(false),
    [saved, setSaved] = useState(false)
  useEffect(() => () => controller.current?.abort(), [])
  const run = async () => {
    if (controller.current && !controller.current.signal.aborted) return
    const current = new AbortController()
    controller.current = current
    setBusy(true)
    setSaved(false)
    try {
      const file = await download(current.signal)
      current.signal.throwIfAborted()
      const url = URL.createObjectURL(new Blob([file.bytes], { type: file.mimeType })),
        anchor = document.createElement('a')
      try {
        anchor.href = url
        anchor.download = file.fileName
        document.body.appendChild(anchor)
        anchor.click()
        setSaved(true)
      } finally {
        anchor.remove()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
      }
    } catch (error) {
      if (!current.signal.aborted) onFailure(error)
    } finally {
      if (controller.current === current) {
        controller.current = null
        if (!current.signal.aborted) setBusy(false)
      }
    }
  }
  return (
    <div>
      <ScreenAction
        unavailable={busy}
        unavailableReason="현재 권한과 고정 자료를 확인하고 있습니다."
        onClick={() => void run()}
      >
        {busy ? 'CSV 준비 중' : label}
      </ScreenAction>
      {saved && <p role="status">고정 자료와 현재 이용 권한을 확인해 CSV를 내려받았습니다.</p>}
    </div>
  )
}
