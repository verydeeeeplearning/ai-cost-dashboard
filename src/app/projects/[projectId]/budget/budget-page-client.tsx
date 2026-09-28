'use client'
import { useEffect, useState } from 'react'
import type { BaselineListDto, ForecastComparisonDto } from '@/application/platform/dtos/budgets'
import type { ProjectDto, RevisionSummaryDto } from '@/application/platform/dtos/projects'
import { BudgetScreen } from '@/presentation/components/platform/budget-screen'
import { platformScreenError } from '@/presentation/platform/platform-error'
import {
  usePlatformOrganization,
  selectPlatformOrganization,
} from '@/app/use-platform-organization'
import { PlatformPageGate } from '@/app/platform-page-gate'
import { listAllPages } from '@/app/platform-pages'

interface BudgetData {
  readonly ownerId: string
  readonly project: ProjectDto
  readonly baselines: BaselineListDto
  readonly comparison: ForecastComparisonDto | null
  readonly runs: readonly { id: string; label: string }[]
}
export function BudgetPageClient({ projectId }: { readonly projectId: string }) {
  const context = usePlatformOrganization(),
    ownerId = context.me?.user?.id
  const [data, setData] = useState<BudgetData | null>(null),
    [error, setError] = useState<string | null>(null)
  const [selectedBaseline, setSelectedBaseline] = useState<string | null>(null),
    [selectedRun, setSelectedRun] = useState<string | null>(null)
  const [version, setVersion] = useState(0)
  const reload = () => {
    setVersion((value) => value + 1)
    context.reload()
  }
  useEffect(() => {
    if (!ownerId) return
    let active = true
    void Promise.all([
      context.api.request<ProjectDto>(`/api/projects/${projectId}`),
      context.api.request<BaselineListDto>(`/api/projects/${projectId}/budget-baselines`),
    ])
      .then(async ([project, baselines]) => {
        const baseline =
          baselines.history.find((row) => row.id === selectedBaseline) ??
          baselines.current ??
          baselines.history[0]
        const [comparison, revisions] = baseline
          ? await Promise.all([
              context.api.request<ForecastComparisonDto>(
                `/api/budget-baselines/${baseline.id}/comparison${selectedRun ? `?runId=${selectedRun}` : ''}`,
              ),
              listAllPages<RevisionSummaryDto>(
                context.api,
                `/api/scenarios/${baseline.scenario.id}/revisions`,
              ),
            ])
          : ([null, []] as const)
        if (active) {
          setData({
            ownerId,
            project,
            baselines,
            comparison,
            runs: revisions.flatMap((rev) =>
              rev.run
                ? [
                    {
                      id: rev.run.id,
                      label: `개정 ${rev.number} · ${rev.run.status === 'completed' ? (rev.run.completeness === 'complete' ? '완전' : '미산정 포함') : '계산 실패'}`,
                    },
                  ]
                : [],
            ),
          })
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
  }, [context.api, ownerId, projectId, selectedBaseline, selectedRun, version])
  const organization = context.me?.organizations.find(
    (item) => item.id === data?.project.organizationId,
  )
  return (
    <PlatformPageGate
      title="승인 예산"
      path={`/projects/${projectId}/budget`}
      loaded={context.isLoaded}
      signedIn={context.isSignedIn}
      error={error ?? context.error}
      loading={!data || data.ownerId !== ownerId || data.project.id !== projectId}
      onRetry={reload}
    >
      {data ? (
        <BudgetScreen
          project={data.project}
          baselines={data.baselines}
          comparison={data.comparison}
          runs={data.runs}
          canApprove={organization?.permissions.includes('budget.approve') ?? false}
          onSelectBaseline={(id) => {
            setSelectedBaseline(id)
            setSelectedRun(null)
          }}
          onSelectRun={setSelectedRun}
          onConflict={reload}
          onApprove={async (reason, idempotencyKey) => {
            if (!data.comparison) return
            await context.api.request(`/api/projects/${projectId}/budget-baselines`, {
              method: 'POST',
              idempotencyKey,
              body: {
                runId: data.comparison.forecast.id,
                reason,
                expectedCurrentBaselineId: data.baselines.current?.id ?? null,
              },
            })
            setSelectedBaseline(null)
            setSelectedRun(null)
            reload()
          }}
          onWithdraw={async (reason, idempotencyKey) => {
            if (!data.baselines.current) return
            await context.api.request(
              `/api/budget-baselines/${data.baselines.current.id}/withdraw`,
              { method: 'POST', idempotencyKey, body: { reason } },
            )
            reload()
          }}
        />
      ) : null}
    </PlatformPageGate>
  )
}
