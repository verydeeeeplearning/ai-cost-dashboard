'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import type {
  ComparisonDetailDto,
  ComparisonSummaryDto,
} from '@/application/platform/dtos/comparisons'
import type {
  ProjectDto,
  RevisionSummaryDto,
  ScenarioDto,
} from '@/application/platform/dtos/projects'
import {
  ComparisonList,
  type ComparisonRunChoice,
} from '@/presentation/components/platform/comparisons'
import { platformScreenError } from '@/presentation/platform/platform-error'
import { PlatformPageGate } from '@/app/platform-page-gate'
import { listAllPages } from '@/app/platform-pages'
import {
  usePlatformOrganization,
  selectPlatformOrganization,
} from '@/app/use-platform-organization'

interface ComparisonsData {
  readonly ownerId: string
  readonly project: ProjectDto
  readonly comparisons: readonly ComparisonSummaryDto[]
  readonly runs: readonly ComparisonRunChoice[]
}
export function ComparisonsPageClient({ projectId }: { readonly projectId: string }) {
  const context = usePlatformOrganization(),
    router = useRouter(),
    ownerId = context.me?.user?.id
  const [data, setData] = useState<ComparisonsData | null>(null),
    [error, setError] = useState<string | null>(null),
    [version, setVersion] = useState(0)
  useEffect(() => {
    if (!ownerId) return
    let active = true
    void Promise.all([
      context.api.request<ProjectDto>(`/api/projects/${projectId}`),
      listAllPages<ComparisonSummaryDto>(context.api, `/api/projects/${projectId}/comparisons`),
      listAllPages<ScenarioDto>(context.api, `/api/projects/${projectId}/scenarios?status=active`),
    ])
      .then(async ([project, comparisons, scenarios]) => {
        // 비교할 수 있는 실행은 완료한 완전 결과다. 따라서 시나리오별 개정 이력에서 해당 실행만 모은다.
        const revisions = await Promise.all(
          scenarios.map((scenario) =>
            listAllPages<RevisionSummaryDto>(
              context.api,
              `/api/scenarios/${scenario.id}/revisions`,
            ).then((rows) => rows.map((revision) => ({ scenario, revision }))),
          ),
        )
        const runs = revisions
          .flat()
          .flatMap(({ scenario, revision }) =>
            revision.run?.status === 'completed' && revision.run.completeness === 'complete'
              ? [{ id: revision.run.id, label: `${scenario.name} · 개정 ${revision.number}` }]
              : [],
          )
        if (active) {
          setData({ ownerId, project, comparisons, runs })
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
  }, [context.api, projectId, ownerId, version])
  const organization = context.me?.organizations.find(
    (item) => item.id === data?.project.organizationId,
  )
  return (
    <PlatformPageGate
      title="저장 비교"
      path={`/projects/${projectId}/comparisons`}
      loaded={context.isLoaded}
      signedIn={context.isSignedIn}
      error={error ?? context.error}
      loading={data?.ownerId !== ownerId || data === null}
      onRetry={() => {
        setVersion((value) => value + 1)
        context.reload()
      }}
    >
      {data ? (
        <ComparisonList
          projectId={projectId}
          projectName={data.project.name}
          comparisons={data.comparisons}
          runs={data.runs}
          canWrite={
            (organization?.permissions.includes('scenario.write') ?? false) &&
            data.project.status === 'active'
          }
          onCreate={async (fields) => {
            const saved = await context.api.request<ComparisonDetailDto>('/api/comparisons', {
              method: 'POST',
              body: { projectId, ...fields },
            })
            router.push(`/comparisons/${saved.id}`)
          }}
        />
      ) : null}
    </PlatformPageGate>
  )
}
