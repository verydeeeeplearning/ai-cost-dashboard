import type { StoredReportDto } from '@/application/platform/dtos/calculations'
import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { withProjectTransaction } from '../projects/project-context'
import { calculationRunDto, completedDocument, requireRun } from './calculation-context'

/** U40: 저장한 결과 문서와 현재 대상 이름을 보고서 읽기 모델로 반환한다. */
export class GetStoredReport {
  constructor(private readonly unitOfWork: UnitOfWork<ProjectTransactionalPorts>) {}
  execute(context: RequestContext, id: string): Promise<StoredReportDto> {
    return withProjectTransaction(this.unitOfWork, null, context, false, async (tx) => {
      const { run, project, scenario, revision } = await requireRun(tx, context, id)
      return {
        run: await calculationRunDto(tx, run),
        project: { id: project.id, name: project.name },
        scenario: { id: scenario.id, name: scenario.name },
        revision: {
          id: revision.id,
          number: revision.number,
          createdAt: revision.createdAt.toISOString(),
        },
        resultDocument: completedDocument(run),
      }
    })
  }
}
