'use client'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import type {
  ProjectDto,
  ScenarioDto,
  RevisionDetailDto,
  RevisionSummaryDto,
  SaveResultDto,
} from '@/application/platform/dtos/projects'
import type { CalculationRunDto } from '@/application/platform/dtos/calculations'
import type { ApproveBaselineDto } from '@/application/platform/dtos/budgets'
import { ScenarioPage } from '@/presentation/components/platform/scenario-page'
import { RevisionPublicLinks } from '@/app/public-links-clients'
import { BaselineReasonDialog } from '@/presentation/components/platform/baseline-reason-dialog'
import { platformScreenError } from '@/presentation/platform/platform-error'
import { storedCostText } from '@/presentation/view-models/stored-report-view'
import { formatLocalDateTime } from '@/presentation/view-models/format'
import { listAllPages } from '@/app/platform-pages'
import {
  usePlatformOrganization,
  selectPlatformOrganization,
} from '@/app/use-platform-organization'
import { PlatformPageGate } from '@/app/platform-page-gate'

interface ScenarioData {
  readonly target: string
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
  const [approval, setApproval] = useState<{
    readonly target: string
    readonly runId: string
    readonly baseline: ProjectDto['currentBaseline']
    readonly calculation: CalculationRunDto | null
  } | null>(null)
  const target = JSON.stringify([ownerId, projectId, scenarioId, selectedRevisionId, refresh])
  const activeTarget = useRef<string | undefined>(undefined)
  useEffect(() => {
    activeTarget.current = target
    return () => {
      activeTarget.current = undefined
    }
  }, [target])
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
          setData({ target, ownerId, project, scenario, revision, revisions, calculation, targets })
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
  }, [context.api, projectId, scenarioId, selectedRevisionId, ownerId, refresh, target])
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
      loading={
        data === null ||
        data.target !== target ||
        data.ownerId !== ownerId ||
        data.scenario.id !== scenarioId ||
        (selectedRevisionId !== undefined && data.revision.id !== selectedRevisionId)
      }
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
          onApprove={(runId) =>
            setApproval({
              target,
              runId,
              baseline: data.project.currentBaseline,
              calculation: data.calculation,
            })
          }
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
      {approval?.target === target && data && data.ownerId === ownerId ? (
        <BaselineReasonDialog
          mode="approve"
          onClose={() => {
            if (activeTarget.current === target) setApproval(null)
          }}
          onConflict={reload}
          onSubmit={async (reason, idempotencyKey) => {
            if (activeTarget.current !== target) return
            const approved = await context.api.request<ApproveBaselineDto>(
              `/api/projects/${projectId}/budget-baselines`,
              {
                method: 'POST',
                idempotencyKey,
                body: {
                  runId: approval.runId,
                  reason,
                  expectedCurrentBaselineId: approval.baseline?.id ?? null,
                },
              },
            )
            if (activeTarget.current === target)
              router.push(`/projects/${projectId}/budget?baselineId=${approved.baseline.id}`)
          }}
        >
          <p>
            {data.project.name} · {data.scenario.name} · 개정 {data.revision.number} · 실행{' '}
            {approval.runId}
          </p>
          {approval.calculation ? (
            <p>
              계산 {formatLocalDateTime(approval.calculation.createdAt)} · 가격 기준{' '}
              {approval.calculation.manifest.valuationDate} · 승인 대상 금액{' '}
              {approval.calculation.summary
                ? storedCostText(approval.calculation.summary.cumulative)
                : '금액 미산정'}
            </p>
          ) : null}
          {approval.baseline ? (
            <p>
              현재 승인 금액: {approval.baseline.cumulative} {approval.baseline.currency}
            </p>
          ) : (
            <p>현재 승인 예산이 없다.</p>
          )}
        </BaselineReasonDialog>
      ) : null}
    </PlatformPageGate>
  )
}
