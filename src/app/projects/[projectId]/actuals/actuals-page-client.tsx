'use client'
import { useEffect, useState } from 'react'
import type {
  ActualPeriodMappingListDto,
  ActualsSummaryDto,
} from '@/application/platform/dtos/actuals'
import type { BaselineDto, BaselineListDto } from '@/application/platform/dtos/budgets'
import type { ProjectDto } from '@/application/platform/dtos/projects'
import {
  BudgetActualsScreen,
  type ActualsBaselineOption,
  type ActualsSelection,
} from '@/presentation/components/platform/budget-actuals'
import { platformScreenError } from '@/presentation/platform/platform-error'
import { formatLocalDateTime } from '@/presentation/view-models/format'
import {
  selectPlatformOrganization,
  usePlatformOrganization,
} from '@/app/use-platform-organization'
import { PlatformPageGate } from '@/app/platform-page-gate'

const BASELINE_STATUS = {
  approved: '현재 승인',
  superseded: '이전 승인',
  withdrawn: '철회',
} as const

interface ActualsData {
  readonly ownerId: string
  readonly project: ProjectDto
  readonly baselines: readonly ActualsBaselineOption[]
  readonly selection: ActualsSelection
  readonly periodMappings: ActualPeriodMappingListDto['items']
  readonly summary: ActualsSummaryDto | null
  readonly notice: string | null
}

function baselineOption(baseline: BaselineDto): ActualsBaselineOption {
  return {
    id: baseline.id,
    label: `${baseline.scenario.name} 개정 ${baseline.revision.number} · ${BASELINE_STATUS[baseline.status]} · ${formatLocalDateTime(baseline.approvedAt)}`,
    periods: baseline.snapshot.periods.map(({ periodId, label }) => ({ periodId, label })),
    calculationCurrency: baseline.snapshot.calculationCurrency,
    displayCurrency: baseline.snapshot.display.currency,
  }
}

/**
 * 프로젝트의 예산 대비 실적 화면을 API에 연결한다(2C 7-9). 승인 예산(F1)과 기간 대응(M11L)을 읽고, 선택한 조건의 실적(M12)을
 * 조회한다. 철회한 예산은 비교 대상에서 제외하며, 실적 읽기 권한이 없으면 API를 호출하지 않고 필요한 역할을 안내한다.
 */
export function ActualsPageClient({ projectId }: { readonly projectId: string }) {
  const context = usePlatformOrganization(),
    ownerId = context.me?.user?.id
  const [data, setData] = useState<ActualsData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [wanted, setWanted] = useState<ActualsSelection>({
    baselineId: null,
    periodMappingId: null,
    costKind: 'reported_cost',
  })
  const [version, setVersion] = useState(0)
  const reload = () => {
    setVersion((value) => value + 1)
    context.reload()
  }
  const permissions = (organizationId: string) =>
    context.me?.organizations.find((item) => item.id === organizationId)?.permissions ?? []

  useEffect(() => {
    if (!ownerId) return
    let active = true
    const api = context.api
    void (async () => {
      const [project, list] = await Promise.all([
        api.request<ProjectDto>(`/api/projects/${projectId}`),
        api.request<BaselineListDto>(`/api/projects/${projectId}/budget-baselines`),
      ])
      const usable = [...(list.current ? [list.current] : []), ...list.history].filter(
        (item, index, all) =>
          item.status !== 'withdrawn' && all.findIndex(({ id }) => id === item.id) === index,
      )
      const baselineId =
        usable.find(({ id }) => id === wanted.baselineId)?.id ?? usable[0]?.id ?? null
      const base = {
        ownerId,
        project,
        baselines: usable.map(baselineOption),
        periodMappings: [] as ActualPeriodMappingListDto['items'],
        summary: null,
      }
      const canRead =
        context.me?.organizations
          .find((item) => item.id === project.organizationId)
          ?.permissions.includes('billing.read') ?? false
      if (!canRead || baselineId === null) {
        return {
          ...base,
          selection: { ...wanted, baselineId, periodMappingId: null },
          notice: canRead
            ? null
            : '실적을 보려면 예산 승인자 또는 관리자 역할이 필요하다. 조직 관리자에게 역할을 요청한다.',
        }
      }
      const mappings = await api.request<ActualPeriodMappingListDto>(
        `/api/projects/${projectId}/actual-periods?baselineId=${baselineId}`,
      )
      const periodMappingId =
        mappings.items.find(({ id }) => id === wanted.periodMappingId)?.id ??
        mappings.items[0]?.id ??
        null
      const summary =
        periodMappingId === null
          ? null
          : await api.request<ActualsSummaryDto>(
              `/api/projects/${projectId}/actuals?baselineId=${baselineId}&periodMappingId=${periodMappingId}&costKind=${wanted.costKind}`,
            )
      return {
        ...base,
        periodMappings: mappings.items,
        summary,
        selection: { baselineId, periodMappingId, costKind: wanted.costKind },
        notice: null,
      }
    })()
      .then((next) => {
        if (!active) return
        setData(next)
        setError(null)
        selectPlatformOrganization(next.project.organizationId)
      })
      .catch((cause: unknown) => {
        if (active) setError(platformScreenError(cause).message)
      })
    return () => {
      active = false
    }
    // context.me는 ownerId와 함께 바뀌므로 의존성에서 제외한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [context.api, ownerId, projectId, wanted, version])

  const granted = data === null ? [] : permissions(data.project.organizationId)
  return (
    <PlatformPageGate
      title="예산 대비 실적"
      path={`/projects/${projectId}/actuals`}
      loaded={context.isLoaded}
      signedIn={context.isSignedIn}
      error={error ?? context.error}
      loading={!data || data.ownerId !== ownerId || data.project.id !== projectId}
      onRetry={reload}
    >
      {data ? (
        <BudgetActualsScreen
          projectId={projectId}
          projectName={data.project.name}
          baselines={data.baselines}
          selection={data.selection}
          periodMappings={data.periodMappings}
          summary={data.summary}
          error={data.notice}
          canCreatePeriods={granted.includes('budget.approve') && granted.includes('billing.read')}
          onSelect={setWanted}
          onRetry={reload}
          onExport={(format, summary) =>
            context.api.download(
              `/api/projects/${projectId}/actuals?${new URLSearchParams({
                baselineId: summary.baselineId,
                periodMappingId: summary.periodMappingId,
                costKind: summary.costKind,
                format,
                expectedFingerprint: summary.dataFingerprint,
              })}`,
            )
          }
          onCreatePeriods={async (input) => {
            const created = await context.api.request<{ id: string }>(
              `/api/projects/${projectId}/actual-periods`,
              { method: 'POST', body: input },
            )
            setWanted({ ...data.selection, periodMappingId: created.id })
            reload()
          }}
        />
      ) : null}
    </PlatformPageGate>
  )
}
