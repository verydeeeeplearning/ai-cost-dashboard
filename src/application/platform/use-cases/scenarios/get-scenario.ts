import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { withProjectTransaction } from '../projects/project-context'
import { scenarioDto } from '../projects/project-mappers'
import { requireScenario } from './scenario-context'

/** U30: 보관한 시나리오도 같은 읽기 권한으로 최신 개정 요약을 반환한다. */
export class GetScenario {
  constructor(private readonly unitOfWork: UnitOfWork<ProjectTransactionalPorts>) {}
  execute(context: RequestContext, id: string) {
    return withProjectTransaction(this.unitOfWork, null, context, false, async (tx) =>
      scenarioDto(tx, (await requireScenario(tx, context, id, 'scenario.read')).scenario),
    )
  }
}
