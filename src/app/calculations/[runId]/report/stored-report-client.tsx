'use client'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import type { StoredReportDto } from '@/application/platform/dtos/calculations'
import type { ApproveBaselineDto } from '@/application/platform/dtos/budgets'
import type { ProjectDto } from '@/application/platform/dtos/projects'
import { StoredReport } from '@/presentation/components/platform/stored-report'
import { BaselineReasonDialog } from '@/presentation/components/platform/baseline-reason-dialog'
import { storedCostText } from '@/presentation/view-models/stored-report-view'
import { formatLocalDateTime, formatMoneyFull } from '@/presentation/view-models/format'
import { platformScreenError } from '@/presentation/platform/platform-error'
import { usePlatformOrganization } from '@/app/use-platform-organization'
import { PlatformPageGate } from '@/app/platform-page-gate'

export function StoredReportClient({ runId }: { readonly runId: string }) {
  const context = usePlatformOrganization()
  const [data, setData] = useState<{
      readonly target: string
      readonly ownerId: string
      readonly report: StoredReportDto
      readonly project: ProjectDto
    } | null>(null),
    [error, setError] = useState<string | null>(null),
    [refresh, setRefresh] = useState(0)
  const ownerId = context.me?.user?.id
  const identity = JSON.stringify([ownerId, runId])
  const target = JSON.stringify([identity, refresh])
  const activeTarget = useRef<string | undefined>(undefined)
  const [approval, setApproval] = useState<{
    readonly target: string
    readonly expectedCurrentBaselineId: string | null
  }>()
  const [approved, setApproved] = useState<{ readonly target: string; readonly id: string }>()
  useEffect(() => {
    activeTarget.current = target
    return () => {
      activeTarget.current = undefined
    }
  }, [target])
  useEffect(() => {
    if (!ownerId) return
    let active = true
    void context.api
      .request<StoredReportDto>(`/api/calculations/${runId}/report`)
      .then(async (report) => {
        const project = await context.api.request<ProjectDto>(`/api/projects/${report.project.id}`)
        if (active) {
          setData({ target, ownerId, report, project })
          setError(null)
        }
      })
      .catch((cause: unknown) => {
        if (active) setError(platformScreenError(cause).message)
      })
    return () => {
      active = false
    }
  }, [context.api, runId, ownerId, refresh, target])
  const canApprove =
    context.me?.organizations
      .find((row) => row.id === data?.project.organizationId)
      ?.permissions.includes('budget.approve') ?? false
  const approvable =
    data?.report.run.status === 'completed' && data.report.run.completeness === 'complete'
  const current = data?.project.currentBaseline
  return (
    <PlatformPageGate
      title="저장한 계산 보고서"
      path={`/calculations/${runId}/report`}
      loaded={context.isLoaded}
      signedIn={context.isSignedIn}
      error={error ?? context.error}
      loading={
        data?.ownerId !== ownerId ||
        data === null ||
        data.report.run.id !== runId ||
        data.target !== target
      }
      onRetry={() => {
        setRefresh((value) => value + 1)
        context.reload()
      }}
    >
      {data ? (
        <StoredReport
          key={data.report.run.id}
          report={data.report}
          approval={
            <>
              {canApprove ? (
                <button
                  type="button"
                  disabled={!approvable}
                  onClick={() =>
                    setApproval({ target, expectedCurrentBaselineId: current?.id ?? null })
                  }
                >
                  이 실행으로 예산 승인
                </button>
              ) : (
                <p>승인하려면 예산 승인자 역할이 필요하다.</p>
              )}
              {approvable ? null : <p>미산정 비용을 확인한 뒤 완전한 실행을 승인한다.</p>}
              {approved?.target === identity ? (
                <>
                  <p role="status">이 실행을 승인 예산으로 저장했다.</p>
                  <Link href={`/projects/${data.project.id}/budget?baselineId=${approved.id}`}>
                    승인 예산 확인
                  </Link>
                  <Link href={`/projects/${data.project.id}/actuals?baselineId=${approved.id}`}>
                    이 예산의 실적 확인
                  </Link>
                </>
              ) : null}
              {canApprove && approval?.target === target ? (
                <BaselineReasonDialog
                  key={target}
                  mode="approve"
                  onClose={() => {
                    if (activeTarget.current === target) setApproval(undefined)
                  }}
                  onConflict={() => setRefresh((value) => value + 1)}
                  onSubmit={async (reason, idempotencyKey) => {
                    if (activeTarget.current !== target) return
                    const result = await context.api.request<ApproveBaselineDto>(
                      `/api/projects/${data.project.id}/budget-baselines`,
                      {
                        method: 'POST',
                        idempotencyKey,
                        body: {
                          runId,
                          reason,
                          expectedCurrentBaselineId: approval.expectedCurrentBaselineId,
                        },
                      },
                    )
                    if (activeTarget.current === target) {
                      setApproved({ target: identity, id: result.baseline.id })
                      setRefresh((value) => value + 1)
                    }
                  }}
                >
                  <p>
                    {data.project.name} · {data.report.scenario.name} · 개정{' '}
                    {data.report.revision.number} · 실행 {runId}
                  </p>
                  <p>
                    계산 {formatLocalDateTime(data.report.run.createdAt)} · 가격 기준{' '}
                    {data.report.resultDocument.record.priceAsOf} ·{' '}
                    {data.report.resultDocument.periods.map((row) => row.label).join('~')}
                  </p>
                  <p>
                    승인 대상 금액: {storedCostText(data.report.resultDocument.selected.cumulative)}
                  </p>
                  <p>
                    승인 예산은 계산 통화 {data.report.resultDocument.currency.calculation}로
                    고정한다.
                    {data.report.resultDocument.selected.cumulative.original === null
                      ? null
                      : ` 계산 금액 ${formatMoneyFull(data.report.resultDocument.selected.cumulative.original)}`}
                  </p>
                  <p>
                    {current
                      ? `현재 승인 금액: ${current.cumulative} ${current.currency} · ${current.id}`
                      : '현재 승인 예산이 없다.'}
                  </p>
                </BaselineReasonDialog>
              ) : null}
            </>
          }
        />
      ) : null}
    </PlatformPageGate>
  )
}
