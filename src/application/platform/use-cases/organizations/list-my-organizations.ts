import type { OrganizationSummary } from '@/application/platform/dtos/me'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  IdentityTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { listOrganizationSummaries } from './list-organization-summaries'

/** U10: 행위자의 활성 구성원 자격에 속한 조직만 반환한다. */
export class ListMyOrganizations {
  constructor(private readonly unitOfWork: UnitOfWork<IdentityTransactionalPorts>) {}

  async execute(context: RequestContext): Promise<readonly OrganizationSummary[]> {
    if (context.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
    const userId = context.actor.userId
    return this.unitOfWork.run((tx) => listOrganizationSummaries(tx, userId))
  }
}
