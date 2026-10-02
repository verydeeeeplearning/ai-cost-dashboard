'use client'
import { useEffect, useState } from 'react'
import type { StoredReportDto } from '@/application/platform/dtos/calculations'
import { StoredReport } from '@/presentation/components/platform/stored-report'
import { platformScreenError } from '@/presentation/platform/platform-error'
import { usePlatformOrganization } from '@/app/use-platform-organization'
import { PlatformPageGate } from '@/app/platform-page-gate'

export function StoredReportClient({ runId }: { readonly runId: string }) {
  const context = usePlatformOrganization()
  const [data, setData] = useState<{
      readonly ownerId: string
      readonly report: StoredReportDto
    } | null>(null),
    [error, setError] = useState<string | null>(null),
    [refresh, setRefresh] = useState(0)
  const ownerId = context.me?.user?.id
  useEffect(() => {
    if (!ownerId) return
    let active = true
    void context.api.request<StoredReportDto>(`/api/calculations/${runId}/report`).then(
      (report) => {
        if (active) {
          setData({ ownerId, report })
          setError(null)
        }
      },
      (cause: unknown) => {
        if (active) setError(platformScreenError(cause).message)
      },
    )
    return () => {
      active = false
    }
  }, [context.api, runId, ownerId, refresh])
  return (
    <PlatformPageGate
      title="저장한 계산 보고서"
      path={`/calculations/${runId}/report`}
      loaded={context.isLoaded}
      signedIn={context.isSignedIn}
      error={error ?? context.error}
      loading={data?.ownerId !== ownerId || data === null || data.report.run.id !== runId}
      onRetry={() => {
        setRefresh((value) => value + 1)
        context.reload()
      }}
    >
      {data ? <StoredReport key={data.report.run.id} report={data.report} /> : null}
    </PlatformPageGate>
  )
}
