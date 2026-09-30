import type { ResultCostDto, ResultDocumentDto } from '@/application/dtos/result-document'
import type { BaselineDto } from '@/application/platform/dtos/budgets'
import type { StoredBudgetBaseline } from '@/application/platform/ports/budget-baselines'
import type { StoredRun } from '@/application/platform/ports/project-repositories'
import type { ProjectTransactionalPorts } from '@/application/platform/ports/unit-of-work'
import { PlatformError } from '@/application/platform/platform-errors'
import { createBaselineSnapshot } from '@/domain/platform/budgets/baseline-snapshot'
import type { ForecastInput, ComparisonIssue } from '@/domain/platform/budgets/forecast-comparison'
import type { ComparisonBasis } from '@/domain/platform/calculations/calculation-run'
import type { ResultSummary } from '@/application/platform/calculation/result-summary'
import { projectUserRef } from '../projects/project-mappers'

export async function baselineDto(
  tx: ProjectTransactionalPorts,
  baseline: StoredBudgetBaseline,
): Promise<BaselineDto> {
  const scenario = await tx.scenarios.findInOrganizations(baseline.scenarioId, [
    baseline.organizationId,
  ])
  const revision = await tx.revisions.findInOrganizations(baseline.revisionId, [
    baseline.organizationId,
  ])
  if (!scenario || !revision) throw new PlatformError('INTEGRITY_VIOLATION')
  return {
    id: baseline.id,
    status: baseline.status,
    scenario: { id: scenario.id, name: scenario.name },
    revision: { id: revision.id, number: revision.number },
    run: { id: baseline.runId, calculationKey: baseline.snapshot.calculationKey },
    snapshot: baseline.snapshot,
    previousBaselineId: baseline.previousBaselineId,
    approvedBy: await projectUserRef(tx, baseline.approvedBy),
    approvedAt: baseline.approvedAt.toISOString(),
    approvalReason: baseline.approvalReason,
    supersededBy: baseline.supersededBy,
    supersededAt: baseline.supersededAt?.toISOString() ?? null,
    withdrawnBy:
      baseline.withdrawnBy === null ? null : await projectUserRef(tx, baseline.withdrawnBy),
    withdrawnAt: baseline.withdrawnAt?.toISOString() ?? null,
    withdrawalReason: baseline.withdrawalReason,
  }
}
function calculationAmount(cost: ResultCostDto, currency: string): string | null {
  if (cost.status !== 'calculated') return null
  if (cost.original?.currency === currency) return cost.original.amount
  return cost.currency === currency ? cost.amount : null
}
export function snapshotOfRun(run: StoredRun) {
  const document = run.resultDocument as ResultDocumentDto | null
  if (!document) throw new PlatformError('RUN_FAILED')
  const currency = document.currency.calculation,
    rate = document.currency.exchangeRate
  return createBaselineSnapshot({
    status: run.status,
    completeness: run.completeness,
    calculationKey: run.calculationKey,
    resultHash: run.resultHash,
    engineVersion: run.engineVersion,
    catalogReleaseId: run.catalogReleaseId,
    calculationCurrency: currency,
    periods: document.selected.periods.map((period) => ({
      periodId: period.periodId,
      label:
        document.periods.find((item) => item.periodId === period.periodId)?.label ??
        period.periodId,
      amount: calculationAmount(period.total, currency),
    })),
    cumulative: calculationAmount(document.selected.cumulative, currency),
    display: {
      currency: document.currency.display,
      exchangeRate: rate?.value ?? null,
      exchangeRateAsOf: rate?.selected?.asOf ?? rate?.reference.asOf ?? null,
      userInput: rate?.userInput ?? false,
      periods: document.selected.periods.map((period) => ({
        periodId: period.periodId,
        amount: period.total.status === 'calculated' ? period.total.amount : null,
      })),
      cumulative:
        document.selected.cumulative.status === 'calculated'
          ? document.selected.cumulative.amount
          : null,
    },
  })
}
export function forecastOfRun(run: StoredRun): ForecastInput {
  const summary = run.resultSummary as ResultSummary | null
  const basis = run.comparisonBasis as ComparisonBasis | null
  const currency = basis?.calculationCurrency ?? summary?.calculationCurrency ?? ''
  return {
    status: run.status,
    completeness: run.completeness,
    basis,
    engineVersion: run.engineVersion,
    catalogReleaseId: run.catalogReleaseId,
    periods:
      summary?.periods.map((period) => ({
        periodId: period.periodId,
        amount: calculationAmount(period.total, currency),
      })) ?? [],
    cumulative: summary ? calculationAmount(summary.cumulative, currency) : null,
  }
}

/** 비교 안내의 업무·대안 이름은 승인·전망 실행에 저장한 문서에서 조회한다. */
export function namedComparisonNotes(
  notes: readonly ComparisonIssue[],
  baselineRun: StoredRun,
  forecastRun: StoredRun,
): readonly ComparisonIssue[] {
  const before = baselineRun.resultDocument as ResultDocumentDto | null
  const after = forecastRun.resultDocument as ResultDocumentDto | null
  return notes.map((note) => ({
    ...note,
    details: {
      ...note.details,
      changes: Array.isArray(note.details.changes)
        ? note.details.changes.map((value: unknown) => {
            const change = value as { workloadId: string; components: string[] }
            const baseline = before?.workloads.find(
              (workload) => workload.workloadId === change.workloadId,
            )
            const forecast = after?.workloads.find(
              (workload) => workload.workloadId === change.workloadId,
            )
            return {
              ...Object(value),
              workloadName: forecast?.name ?? baseline?.name ?? '업무',
              baselineOptionName: baseline?.optionName ?? '이전 대안',
              forecastOptionName: forecast?.optionName ?? '새 대안',
            }
          })
        : [],
    },
  }))
}
