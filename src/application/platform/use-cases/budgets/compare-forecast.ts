import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { toCostValueDto, toRatioDto } from '@/application/mappers/domain-dto'
import { costOf } from '@/application/mappers/result-document'
import type { ForecastComparisonDto } from '@/application/platform/dtos/budgets'
import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { compareForecast } from '@/domain/platform/budgets/forecast-comparison'
import type { ComparisonBasis } from '@/domain/platform/calculations/calculation-run'
import { diffScenarioInputs } from '@/domain/platform/projects/scenario-input-diff'
import { withProjectTransaction } from '../projects/project-context'
import { requireRun } from '../calculations/calculation-context'
import { runSummary } from '../projects/project-mappers'
import { requireBaseline } from './budget-context'
import { baselineDto, forecastOfRun, namedComparisonNotes } from './budget-mappers'

export class CompareForecast {
  constructor(private readonly unitOfWork: UnitOfWork<ProjectTransactionalPorts>) {}
  execute(context: RequestContext, id: string, runId?: string): Promise<ForecastComparisonDto> {
    return withProjectTransaction(this.unitOfWork, null, context, false, async (tx) => {
      const { baseline, project } = await requireBaseline(tx, context, id, 'budget.read')
      const baselineRun = await tx.runs.findInOrganizations(baseline.runId, [
        baseline.organizationId,
      ])
      const baselineRevision = await tx.revisions.findInOrganizations(baseline.revisionId, [
        baseline.organizationId,
      ])
      if (!baselineRun || !baselineRevision) throw new PlatformError('INTEGRITY_VIOLATION')
      let selected = runId
      if (!selected) {
        const scenario = await tx.scenarios.findInOrganizations(baseline.scenarioId, [
          baseline.organizationId,
        ])
        if (!scenario?.latestRevisionId) throw new PlatformError('NOT_FOUND')
        selected = (
          await tx.runs.listByRevision(baseline.organizationId, scenario.latestRevisionId)
        )[0]?.id
      }
      if (!selected) throw new PlatformError('NOT_FOUND')
      const forecast = await requireRun(tx, context, selected)
      if (forecast.project.id !== project.id) throw new PlatformError('NOT_FOUND')
      const result = compareForecast(
        {
          snapshot: baseline.snapshot,
          basis: baselineRun.comparisonBasis as ComparisonBasis | null,
          status: baselineRun.status,
          completeness: baselineRun.completeness,
        },
        forecastOfRun(forecast.run),
      )
      const base = {
        baseline: await baselineDto(tx, baseline),
        forecast: {
          ...runSummary(forecast.run),
          revision: {
            id: forecast.revision.id,
            number: forecast.revision.number,
            createdAt: forecast.revision.createdAt.toISOString(),
          },
        },
        kind: result.kind,
        issues: result.issues,
        notes: namedComparisonNotes(result.notes, baselineRun, forecast.run),
        changedFields:
          result.kind === 'assumption_change' || result.kind === 'mixed_change'
            ? diffScenarioInputs(
                baselineRevision.input as ScenarioInput,
                forecast.revision.input as ScenarioInput,
              )
            : [],
      }
      if (!result.comparable) return { ...base, comparable: false }
      const map = (row: typeof result.cumulative) => ({
        baseline: row.baseline,
        forecast: costOf(toCostValueDto(row.forecast)),
        difference: costOf(toCostValueDto(row.difference)),
        changeRate: toRatioDto(row.changeRate),
      })
      return {
        ...base,
        comparable: true,
        currency: result.currency,
        periods: result.periods.map((period) => ({
          periodId: period.periodId,
          label: period.label,
          ...map(period),
        })),
        cumulative: map(result.cumulative),
      }
    })
  }
}
