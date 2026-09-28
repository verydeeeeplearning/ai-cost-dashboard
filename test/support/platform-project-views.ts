import { CreateScenario } from '@/application/platform/use-cases/scenarios/create-scenario'
import { GetProject } from '@/application/platform/use-cases/projects/get-project'
import { GetStoredReport } from '@/application/platform/use-cases/calculations/get-stored-report'
import { GetCalculationRun } from '@/application/platform/use-cases/calculations/get-calculation-run'
import { createProjectFakes } from './platform-project-fakes'

/** 화면 시험의 금액과 입력은 실제 애플리케이션 계산 결과로 만든다. */
export async function platformProjectViews() {
  const f = createProjectFakes()
  const project = f.seedProject()
  const saved = await new CreateScenario({
    unitOfWork: f.unitOfWork,
    ids: f.ids,
    writer: f.writer,
  }).execute(f.context, project.id, { name: '검토 시나리오', input: f.input() })
  return {
    project: await new GetProject(f.unitOfWork).execute(f.context, project.id),
    ...saved,
    storedReport: await new GetStoredReport(f.unitOfWork).execute(f.context, saved.run.id),
    calculation: await new GetCalculationRun(f.unitOfWork).execute(f.context, saved.run.id),
  }
}
