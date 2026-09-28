import { ApproveBudgetBaseline } from '@/application/platform/use-cases/budgets/approve-budget-baseline'
import { ListBudgetBaselines } from '@/application/platform/use-cases/budgets/list-budget-baselines'
import { CompareForecast } from '@/application/platform/use-cases/budgets/compare-forecast'
import { GetProject } from '@/application/platform/use-cases/projects/get-project'
import { createProjectFakes } from './platform-project-fakes'

export async function platformBudgetViews() {
  const f = createProjectFakes(),
    scenario = f.seedScenario()
  const saved = await f.unitOfWork.run(async (tx) =>
    f.writer.write(f.context, scenario, await f.writer.prepare({ input: f.input() }, tx), tx),
  )
  const approved = await new ApproveBudgetBaseline(f).execute(f.context, scenario.projectId, {
    runId: saved.run.id,
    reason: '도입 승인',
    expectedCurrentBaselineId: null,
  })
  return {
    ...f,
    saved,
    approved,
    project: await new GetProject(f.unitOfWork).execute(f.context, scenario.projectId),
    baselines: await new ListBudgetBaselines(f.unitOfWork).execute(f.context, scenario.projectId),
    comparison: await new CompareForecast(f.unitOfWork).execute(f.context, approved.baseline.id),
  }
}
