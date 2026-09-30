'use client'
import { useEffect, useState } from 'react'
import type { ComparisonDetailDto } from '@/application/platform/dtos/comparisons'
import type { ProjectDto } from '@/application/platform/dtos/projects'
import { ComparisonDetailView } from '@/presentation/components/platform/comparisons'
import { platformScreenError } from '@/presentation/platform/platform-error'
import { PlatformPageGate } from '@/app/platform-page-gate'
import {
  usePlatformOrganization,
  selectPlatformOrganization,
} from '@/app/use-platform-organization'

interface DetailData {
  readonly ownerId: string
  readonly comparison: ComparisonDetailDto
}
export function ComparisonDetailClient({ comparisonId }: { readonly comparisonId: string }) {
  const context = usePlatformOrganization(),
    ownerId = context.me?.user?.id
  const [data, setData] = useState<DetailData | null>(null),
    [error, setError] = useState<string | null>(null),
    [version, setVersion] = useState(0)
  useEffect(() => {
    if (!ownerId) return
    let active = true
    void context.api
      .request<ComparisonDetailDto>(`/api/comparisons/${comparisonId}`)
      .then(async (comparison) => {
        const project = await context.api.request<ProjectDto>(
          `/api/projects/${comparison.projectId}`,
        )
        if (active) {
          setData({ ownerId, comparison })
          setError(null)
          selectPlatformOrganization(project.organizationId)
        }
      })
      .catch((cause: unknown) => {
        if (active) setError(platformScreenError(cause).message)
      })
    return () => {
      active = false
    }
  }, [context.api, comparisonId, ownerId, version])
  return (
    <PlatformPageGate
      title="저장 비교"
      path={`/comparisons/${comparisonId}`}
      loaded={context.isLoaded}
      signedIn={context.isSignedIn}
      error={error ?? context.error}
      loading={data?.ownerId !== ownerId || data === null}
      onRetry={() => {
        setVersion((value) => value + 1)
        context.reload()
      }}
    >
      {data ? <ComparisonDetailView comparison={data.comparison} /> : null}
    </PlatformPageGate>
  )
}
