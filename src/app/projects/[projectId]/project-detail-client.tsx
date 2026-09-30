'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import type { ProjectDto, ScenarioDto, SaveResultDto } from '@/application/platform/dtos/projects'
import type {
  ComparisonDetailDto,
  PriceRefreshResultDto,
  PriceUpdatesDto,
} from '@/application/platform/dtos/comparisons'
import { valueOrThrow } from '@/application/errors'
import { ProjectDetail } from '@/presentation/components/platform/project-detail'
import { platformScreenError } from '@/presentation/platform/platform-error'
import { container } from '@/app/app-services'
import { listAllPages } from '@/app/platform-pages'
import { PlatformPageGate } from '@/app/platform-page-gate'
import { BrowserImportDialog } from '@/app/browser-import-dialog'
import {
  usePlatformOrganization,
  selectPlatformOrganization,
} from '@/app/use-platform-organization'

interface ProjectData {
  readonly ownerId: string
  readonly project: ProjectDto
  readonly scenarios: readonly ScenarioDto[]
  readonly targets: readonly ProjectDto[]
  readonly priceUpdates: PriceUpdatesDto
}
export function ProjectDetailClient({ projectId }: { readonly projectId: string }) {
  const context = usePlatformOrganization(),
    router = useRouter()
  const ownerId = context.me?.user?.id
  const [data, setData] = useState<ProjectData | null>(null),
    [error, setError] = useState<string | null>(null),
    [refresh, setRefresh] = useState(0)
  const [importOpen, setImportOpen] = useState(false)
  const reload = () => {
    setRefresh((value) => value + 1)
    context.reload()
  }
  useEffect(() => {
    if (!ownerId) return
    let active = true
    void context.api
      .request<ProjectDto>(`/api/projects/${projectId}`)
      .then(async (project) => {
        const [scenarios, targets, priceUpdates] = await Promise.all([
          listAllPages<ScenarioDto>(context.api, `/api/projects/${projectId}/scenarios?status=all`),
          listAllPages<ProjectDto>(
            context.api,
            `/api/projects?organizationId=${project.organizationId}`,
          ),
          context.api.request<PriceUpdatesDto>(`/api/projects/${projectId}/price-updates`),
        ])
        if (active) {
          setData({ ownerId, project, scenarios, targets, priceUpdates })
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
  }, [context.api, projectId, ownerId, refresh])
  const organization = context.me?.organizations.find(
    (item) => item.id === data?.project.organizationId,
  )
  const canWrite = organization?.permissions.includes('scenario.write') ?? false
  return (
    <PlatformPageGate
      title="프로젝트 상세"
      path={`/projects/${projectId}`}
      loaded={context.isLoaded}
      signedIn={context.isSignedIn}
      error={error ?? context.error}
      loading={data?.ownerId !== ownerId || data === null}
      onRetry={reload}
    >
      {data ? (
        <ProjectDetail
          project={data.project}
          scenarios={data.scenarios}
          targetProjects={data.targets}
          canWrite={canWrite}
          priceUpdates={{
            updates: data.priceUpdates,
            canWrite: canWrite && data.project.status === 'active',
            onRefresh: async (item) => {
              // 가격 갱신 복제(D15)는 원본 입력을 유지하고 현재 공개 가격 버전만 바꾼다.
              const result = await context.api.request<PriceRefreshResultDto>(
                `/api/scenarios/${item.scenarioId}/fork`,
                {
                  method: 'POST',
                  body: {
                    sourceRevisionId: item.revisionId,
                    purpose: 'price_refresh',
                    name: `${item.scenarioName.slice(0, 90)} (새 가격)`,
                    referenceReleaseId: data.priceUpdates.currentReleaseId,
                  },
                },
              )
              setRefresh((value) => value + 1)
              return result
            },
            onSaveComparison: async (result) => {
              const { kind, baselineRunId, targetRunId } = result.comparison
              if (kind === null) return
              const saved = await context.api.request<ComparisonDetailDto>('/api/comparisons', {
                method: 'POST',
                body: {
                  projectId,
                  kind,
                  baselineRunId,
                  runIds: [baselineRunId, targetRunId],
                  title: `${result.scenario.name} 가격 갱신 비교`.slice(0, 120),
                },
              })
              router.push(`/comparisons/${saved.id}`)
            },
          }}
          onImport={() => setImportOpen(true)}
          onCreateScenario={async (name, mode) => {
            const input = valueOrThrow(
              await container.createDefaultScenario.execute(
                undefined,
                mode === 'enterprise' ? 'enterprise' : 'tasks',
              ),
            )
            const saved = await context.api.request<SaveResultDto>(
              `/api/projects/${projectId}/scenarios`,
              {
                method: 'POST',
                body: { name, input: { ...input, displayCurrency: data.project.defaultCurrency } },
              },
            )
            router.push(`/?rev=${saved.revision.id}`)
          }}
          onUpdate={async (fields) => {
            await context.api.request(`/api/projects/${projectId}`, {
              method: 'PATCH',
              body: fields,
            })
            reload()
          }}
          onArchive={async () => {
            await context.api.request(`/api/projects/${projectId}/archive`, {
              method: 'POST',
              body: {},
            })
            reload()
          }}
          onRestore={async () => {
            await context.api.request(`/api/projects/${projectId}/restore`, {
              method: 'POST',
              body: {},
            })
            reload()
          }}
          onFork={async (scenario, fields) => {
            const saved = await context.api.request<SaveResultDto>(
              `/api/scenarios/${scenario.id}/fork`,
              { method: 'POST', body: { sourceRevisionId: scenario.latestRevision.id, ...fields } },
            )
            router.push(`/projects/${saved.scenario.projectId}/scenarios/${saved.scenario.id}`)
          }}
          onArchiveScenario={async (id) => {
            await context.api.request(`/api/scenarios/${id}/archive`, { method: 'POST', body: {} })
            reload()
          }}
        />
      ) : null}
      {importOpen && organization?.permissions.includes('scenario.write') ? (
        <BrowserImportDialog
          api={context.api}
          projectId={projectId}
          onClose={() => setImportOpen(false)}
          onSaved={reload}
        />
      ) : null}
    </PlatformPageGate>
  )
}
