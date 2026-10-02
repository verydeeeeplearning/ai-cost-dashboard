'use client'
import { useEffect, useId, useRef, useState } from 'react'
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
import {
  platformScreenError,
  type PlatformScreenError,
} from '@/presentation/platform/platform-error'
import { formatLocalDateTime } from '@/presentation/view-models/format'
import {
  selectPlatformOrganization,
  usePlatformOrganization,
} from '@/app/use-platform-organization'
import { PlatformPageGate } from '@/app/platform-page-gate'
import { PlatformTabs } from '@/presentation/components/platform/platform-tabs'
import { PlatformApiError } from '@/infrastructure/api-client/platform-api-client'
import { ProjectDetailClient } from '../project-detail-client'

const BASELINE_STATUS = {
  approved: '현재 승인',
  superseded: '이전 승인',
  withdrawn: '철회',
} as const

interface ActualsData {
  readonly target: string
  readonly ownerId: string
  readonly project: ProjectDto
  readonly baselines: readonly ActualsBaselineOption[]
  readonly selection: ActualsSelection
  readonly periodMappings: ActualPeriodMappingListDto['items']
  readonly summary: ActualsSummaryDto | null
  readonly notice: string | null
  readonly withdrawn: boolean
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
 * 조회한다. 철회한 예산은 읽기 전용으로 유지하며, 실적 권한이 없으면 관련 자료를 요청하지 않고 필요한 역할을 안내한다.
 */
export function ActualsPageClient({
  projectId,
  initialBaselineId,
}: {
  readonly projectId: string
  readonly initialBaselineId?: string
}) {
  const [tab, setTab] = useState<'actuals' | 'changes'>('actuals')
  const panelId = useId()
  return (
    <>
      <PlatformTabs
        label="실적·변경"
        items={[
          { id: 'actuals', label: '예산 대비 실적' },
          { id: 'changes', label: '모델·가격·조건 변경' },
        ]}
        selected={tab}
        onSelect={setTab}
        panelId={panelId}
      />
      <div id={panelId} role="tabpanel" aria-labelledby={`${panelId}-${tab}`}>
        {tab === 'changes' ? (
          <ProjectDetailClient projectId={projectId} />
        ) : (
          <ActualsPanel
            projectId={projectId}
            {...(initialBaselineId === undefined ? {} : { initialBaselineId })}
          />
        )}
      </div>
    </>
  )
}

function ActualsPanel({
  projectId,
  initialBaselineId,
}: {
  readonly projectId: string
  readonly initialBaselineId?: string
}) {
  const context = usePlatformOrganization(),
    ownerId = context.me?.user?.id
  const [data, setData] = useState<ActualsData | null>(null)
  const [error, setError] = useState<(PlatformScreenError & { readonly status?: number }) | null>(
    null,
  )
  const [wanted, setWanted] = useState<ActualsSelection>({
    baselineId: initialBaselineId ?? null,
    periodMappingId: null,
    costKind: 'reported_cost',
  })
  const [version, setVersion] = useState(0)
  const permissionKey = JSON.stringify(
    context.me?.organizations.map(({ id, permissions }) => [id, [...permissions].sort()]),
  )
  const target = JSON.stringify([ownerId, projectId, wanted, permissionKey])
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
  const permissions = (organizationId: string) =>
    context.me?.organizations.find((item) => item.id === organizationId)?.permissions ?? []

  useEffect(() => {
    if (!ownerId) return
    let active = true
    const api = context.api
    void (async () => {
      const project = await api.request<ProjectDto>(`/api/projects/${projectId}`)
      if (!active) return
      const base = {
        target,
        ownerId,
        project,
        baselines: [] as readonly ActualsBaselineOption[],
        periodMappings: [] as ActualPeriodMappingListDto['items'],
        summary: null,
        withdrawn: false,
      }
      const canRead =
        context.me?.organizations
          .find((item) => item.id === project.organizationId)
          ?.permissions.includes('billing.read') ?? false
      if (!canRead) {
        return {
          ...base,
          selection: { ...wanted, periodMappingId: null },
          notice:
            '실적을 보려면 예산 승인자 또는 관리자 역할이 필요하다. 조직 관리자에게 역할을 요청한다.',
        }
      }
      const list = await api.request<BaselineListDto>(`/api/projects/${projectId}/budget-baselines`)
      if (!active) return
      const usable = [...(list.current ? [list.current] : []), ...list.history].filter(
        (item, index, all) => all.findIndex(({ id }) => id === item.id) === index,
      )
      const selected =
        wanted.baselineId === null ? usable[0] : usable.find(({ id }) => id === wanted.baselineId)
      if (wanted.baselineId !== null && selected === undefined)
        throw new PlatformApiError(404, {
          code: 'NOT_FOUND',
          message: '선택한 승인 예산을 찾을 수 없다. 이력을 다시 확인한다.',
        })
      const baselineId = selected?.id ?? null
      if (baselineId === null)
        return {
          ...base,
          baselines: usable.map(baselineOption),
          selection: { ...wanted, baselineId, periodMappingId: null },
          notice: null,
        }
      const mappings = await api.request<ActualPeriodMappingListDto>(
        `/api/projects/${projectId}/actual-periods?baselineId=${baselineId}`,
      )
      if (!active) return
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
        baselines: usable.map(baselineOption),
        periodMappings: mappings.items,
        summary,
        selection: { baselineId, periodMappingId, costKind: wanted.costKind },
        notice:
          selected?.status === 'withdrawn'
            ? '철회한 예산은 읽기 전용으로 실적 이력을 확인한다. 기간 대응은 새로 만들지 않는다.'
            : null,
        withdrawn: selected?.status === 'withdrawn',
      }
    })()
      .then((next) => {
        if (!active || next === undefined) return
        setData(next)
        setError(null)
        selectPlatformOrganization(next.project.organizationId)
      })
      .catch((cause: unknown) => {
        if (active)
          setError({
            ...platformScreenError(cause),
            ...(cause instanceof PlatformApiError ? { status: cause.status } : {}),
          })
      })
    return () => {
      active = false
    }
    // 같은 계정의 역할 변경도 permissionKey로 다시 확인한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [context.api, ownerId, projectId, wanted, version, permissionKey, target])

  const granted = data === null ? [] : permissions(data.project.organizationId)
  const preservePrevious =
    data?.target === target &&
    data.ownerId === ownerId &&
    error !== null &&
    context.error == null &&
    ![401, 403, 404].includes(error.status ?? 0) &&
    !['UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND'].includes(error.code)
  return (
    <PlatformPageGate
      title="예산 대비 실적"
      path={`/projects/${projectId}/actuals`}
      loaded={context.isLoaded}
      signedIn={context.isSignedIn}
      error={preservePrevious ? null : (error?.message ?? context.error)}
      loading={
        !data || data.ownerId !== ownerId || data.project.id !== projectId || data.target !== target
      }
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
          notice={data.notice}
          error={
            preservePrevious
              ? `이전 조회 결과(UTC 기준일 ${data.summary?.asOf ?? '미기록'})를 유지했다. ${error.message}`
              : null
          }
          canRead={granted.includes('billing.read')}
          canManageBilling={granted.includes('billing.manage')}
          canCreatePeriods={
            !data.withdrawn &&
            granted.includes('budget.approve') &&
            granted.includes('billing.read')
          }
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
            if (activeTarget.current !== target) return
            const created = await context.api.request<{ id: string }>(
              `/api/projects/${projectId}/actual-periods`,
              { method: 'POST', body: input },
            )
            if (activeTarget.current !== target) return
            setWanted({ ...data.selection, periodMappingId: created.id })
            reload()
          }}
        />
      ) : null}
    </PlatformPageGate>
  )
}
