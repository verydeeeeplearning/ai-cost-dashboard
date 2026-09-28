import type { ResultDocumentDto } from '@/application/dtos/result-document'
import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { withProjectTransaction } from '../projects/project-context'
import { calculationRunDto, requireRun } from './calculation-context'

/** U39: 실패한 실행도 상태와 사유를 조회할 수 있다. */
export class GetCalculationRun {
  constructor(private readonly unitOfWork: UnitOfWork<ProjectTransactionalPorts>) {}
  execute(context: RequestContext, id: string) {
    return withProjectTransaction(this.unitOfWork, null, context, false, async (tx) => {
      const { run } = await requireRun(tx, context, id)
      return {
        ...(await calculationRunDto(tx, run)),
        resultDocument: run.resultDocument as ResultDocumentDto | null,
      }
    })
  }
}
