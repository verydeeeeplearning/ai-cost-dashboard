'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import type {
  ProjectDto,
  ScenarioDto,
  RevisionDetailDto,
  RevisionSummaryDto,
  SaveResultDto,
} from '@/application/platform/dtos/projects'
import type { CalculationRunDto } from '@/application/platform/dtos/calculations'
import { ScenarioPage } from '@/presentation/components/platform/scenario-page'
import { RevisionPublicLinks } from '@/app/public-links-clients'
import { BaselineReasonDialog } from '@/presentation/components/platform/baseline-reason-dialog'
import { platformScreenError } from '@/presentation/platform/platform-error'
import { listAllPages } from '@/app/platform-pages'
import {
  usePlatformOrganization,
  selectPlatformOrganization,
} from '@/app/use-platform-organization'
import { PlatformPageGate } from '@/app/platform-page-gate'

interface ScenarioData {
  readonly ownerId: string
  readonly project: ProjectDto
  readonly scenario: ScenarioDto
  readonly revision: RevisionDetailDto
  readonly revisions: readonly RevisionSummaryDto[]
  readonly calculation: CalculationRunDto | null
  readonly targets: readonly ProjectDto[]
}
export function ScenarioPageClient({
  projectId,
  scenarioId,
  selectedRevisionId,
}: {
  readonly projectId: string
  readonly scenarioId: string
  readonly selectedRevisionId?: string
}) {
  const context = usePlatformOrganization(),
    router = useRouter()
  const ownerId = context.me?.user?.id
  const [data, setData] = useState<ScenarioData | null>(null),
    [error, setError] = useState<string | null>(null),
    [refresh, setRefresh] = useState(0)
  const [approvalRunId, setApprovalRunId] = useState<string | null>(null)
  const path = `/projects/${projectId}/scenarios/${scenarioId}`
  const reload = () => {
    setRefresh((value) => value + 1)
    context.reload()
  }
  useEffect(() => {
    if (!ownerId) return
    let active = true
    void Promise.all([
      context.api.request<ProjectDto>(`/api/projects/${projectId}`),
      context.api.request<ScenarioDto>(`/api/scenarios/${scenarioId}`),
      listAllPages<RevisionSummaryDto>(context.api, `/api/scenarios/${scenarioId}/revisions`),
    ])
      .then(async ([project, scenario, revisions]) => {
        if (scenario.projectId !== projectId) throw new Error('프로젝트의 시나리오를 찾을 수 없다.')
        const revisionId = selectedRevisionId ?? scenario.latestRevision.id
        const [revision, targets] = await Promise.all([
          context.api.request<RevisionDetailDto>(
            `/api/scenarios/${scenarioId}/revisions/${revisionId}`,
          ),
          listAllPages<ProjectDto>(
            context.api,
            `/api/projects?organizationId=${project.organizationId}`,
          ),
        ])
        const runId = revision.runs[0]?.id
        const calculation = runId
          ? await context.api.request<CalculationRunDto>(`/api/calculations/${runId}`)
          : null
        if (active) {
          setData({ ownerId, project, scenario, revision, revisions, calculation, targets })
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
  }, [context.api, projectId, scenarioId, selectedRevisionId, ownerId, refresh])
  const organization = context.me?.organizations.find(
    (item) => item.id === data?.project.organizationId,
  )
  return (
    <PlatformPageGate
      title="시나리오와 개정 이력"
      path={path}
      loaded={context.isLoaded}
      signedIn={context.isSignedIn}
      error={error ?? context.error}
      loading={data === null || data.ownerId !== ownerId || data.scenario.id !== scenarioId}
      onRetry={reload}
    >
      {data ? (
        <ScenarioPage
          project={data.project}
          scenario={data.scenario}
          revision={data.revision}
          revisions={data.revisions}
          calculation={data.calculation}
          targetProjects={data.targets}
          canWrite={organization?.permissions.includes('scenario.write') ?? false}
          canApprove={organization?.permissions.includes('budget.approve') ?? false}
          publicLinks={
            <RevisionPublicLinks
              key={`${ownerId}:${data.revision.id}`}
              api={context.api}
              revisionId={data.revision.id}
              canIssue={organization?.permissions.includes('scenario.write') ?? false}
              canRevoke={Boolean(
                organization?.permissions.includes('scenario.write') ||
                organization?.permissions.includes('membership.manage'),
              )}
            />
          }
          onApprove={setApprovalRunId}
          onSelectRevision={(id) => router.replace(`${path}?revision=${id}`, { scroll: false })}
          onRename={async (name) => {
            await context.api.request(`/api/scenarios/${scenarioId}`, {
              method: 'PATCH',
              body: { name },
            })
            reload()
          }}
          onFork={async (fields) => {
            const saved = await context.api.request<SaveResultDto>(
              `/api/scenarios/${scenarioId}/fork`,
              { method: 'POST', body: { sourceRevisionId: data.revision.id, ...fields } },
            )
            router.push(`/projects/${saved.scenario.projectId}/scenarios/${saved.scenario.id}`)
          }}
          onArchive={async () => {
            await context.api.request(`/api/scenarios/${scenarioId}/archive`, {
              method: 'POST',
              body: {},
            })
            reload()
          }}
          onRestore={async () => {
            await context.api.request(`/api/scenarios/${scenarioId}/restore`, {
              method: 'POST',
              body: {},
            })
            reload()
          }}
          onRecalculate={async () => {
            await context.api.request('/api/calculations', {
              method: 'POST',
              body: { scenarioRevisionId: data.revision.id },
            })
            reload()
          }}
        />
      ) : null}
      {approvalRunId && data ? (
        <BaselineReasonDialog
          mode="approve"
          onClose={() => setApprovalRunId(null)}
          onConflict={reload}
          onSubmit={async (reason, idempotencyKey) => {
            await context.api.request(`/api/projects/${projectId}/budget-baselines`, {
              method: 'POST',
              idempotencyKey,
              body: {
                runId: approvalRunId,
                reason,
                expectedCurrentBaselineId: data.project.currentBaseline?.id ?? null,
              },
            })
            router.push(`/projects/${projectId}/budget`)
          }}
        >
          <p>
            {data.scenario.name} · 개정 {data.revision.number}
          </p>
          {data.project.currentBaseline ? (
            <p>
              현재 승인 금액: {data.project.currentBaseline.cumulative}{' '}
              {data.project.currentBaseline.currency}
            </p>
          ) : (
            <p>현재 승인 예산이 없다.</p>
          )}
        </BaselineReasonDialog>
      ) : null}
    </PlatformPageGate>
  )
}
