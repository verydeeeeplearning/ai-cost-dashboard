'use client'
import { useEffect, useRef, useState } from 'react'
import type {
  ApproveBaselineDto,
  BaselineListDto,
  ForecastComparisonDto,
} from '@/application/platform/dtos/budgets'
import type { ProjectDto, RevisionSummaryDto } from '@/application/platform/dtos/projects'
import { BudgetScreen } from '@/presentation/components/platform/budget-screen'
import { platformScreenError } from '@/presentation/platform/platform-error'
import {
  usePlatformOrganization,
  selectPlatformOrganization,
} from '@/app/use-platform-organization'
import { PlatformPageGate } from '@/app/platform-page-gate'
import { PlatformApiError } from '@/infrastructure/api-client/platform-api-client'
import { listAllPages } from '@/app/platform-pages'

interface BudgetData {
  readonly target: string
  readonly ownerId: string
  readonly project: ProjectDto
  readonly baselines: BaselineListDto
  readonly comparison: ForecastComparisonDto | null
  readonly runs: readonly { id: string; label: string }[]
}
export function BudgetPageClient({
  projectId,
  initialBaselineId,
}: {
  readonly projectId: string
  readonly initialBaselineId?: string
}) {
  const context = usePlatformOrganization(),
    ownerId = context.me?.user?.id
  const [data, setData] = useState<BudgetData | null>(null),
    [error, setError] = useState<string | null>(null)
  const [selectedBaseline, setSelectedBaseline] = useState<string | null>(
      initialBaselineId ?? null,
    ),
    [selectedRun, setSelectedRun] = useState<string | null>(null)
  const [version, setVersion] = useState(0)
  const target = JSON.stringify([ownerId, projectId, selectedBaseline, selectedRun, version])
  const activeTarget = useRef<string | undefined>(undefined)
  useEffect(() => {
    activeTarget.current = target
    return () => {
      activeTarget.current = undefined
    }
  }, [target])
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
          selectedBaseline === null
            ? (baselines.current ?? baselines.history[0])
            : [baselines.current, ...baselines.history].find((row) => row?.id === selectedBaseline)
        if (selectedBaseline !== null && baseline == null)
          throw new PlatformApiError(404, {
            code: 'NOT_FOUND',
            message: '선택한 승인 예산을 찾을 수 없다. 승인 이력을 다시 확인한다.',
          })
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
            target,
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
  }, [context.api, ownerId, projectId, selectedBaseline, selectedRun, target, version])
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
      loading={
        !data || data.ownerId !== ownerId || data.project.id !== projectId || data.target !== target
      }
      onRetry={reload}
    >
      {data ? (
        <BudgetScreen
          key={target}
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
            if (!data.comparison || activeTarget.current !== target) return
            const approved = await context.api.request<ApproveBaselineDto>(
              `/api/projects/${projectId}/budget-baselines`,
              {
                method: 'POST',
                idempotencyKey,
                body: {
                  runId: data.comparison.forecast.id,
                  reason,
                  expectedCurrentBaselineId: data.baselines.current?.id ?? null,
                },
              },
            )
            if (activeTarget.current !== target) return
            setSelectedBaseline(approved.baseline.id)
            setSelectedRun(null)
            reload()
          }}
          onWithdraw={async (reason, idempotencyKey) => {
            if (!data.baselines.current || activeTarget.current !== target) return
            await context.api.request(
              `/api/budget-baselines/${data.baselines.current.id}/withdraw`,
              { method: 'POST', idempotencyKey, body: { reason } },
            )
            if (activeTarget.current === target) reload()
          }}
        />
      ) : null}
    </PlatformPageGate>
  )
}
