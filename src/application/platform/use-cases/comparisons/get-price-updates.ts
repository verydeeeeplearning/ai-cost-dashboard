import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { PriceUpdateItemDto, PriceUpdatesDto } from '@/application/platform/dtos/comparisons'
import type { StoredScenario } from '@/application/platform/ports/project-repositories'
import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import type { ReferenceRelease } from '@/application/reference-data/reference-release'
import { requireProject, withProjectTransaction } from '../projects/project-context'

const PAGE = 100

/** 가격 판단에 사용하는 대안의 내용이다. 표시 이름은 가격이 아니므로 비교에서 뺀다. */
function priceContentOf(option: ReferenceRelease['options'][number]): string {
  return canonicalJson({ ...option, name: undefined })
}

async function activeScenarios(
  tx: ProjectTransactionalPorts,
  organizationId: string,
  projectId: string,
): Promise<StoredScenario[]> {
  const scenarios: StoredScenario[] = []
  let cursor: string | null = null
  do {
    const page = await tx.scenarios.listByProject(organizationId, projectId, 'active', PAGE, cursor)
    scenarios.push(...page.items)
    cursor = page.nextCursor
  } while (cursor !== null)
  return scenarios
}

/**
 * UC23(J4): 프로젝트의 활성 시나리오마다 최신 개정본의 공개 가격 버전과 현재 공개 버전을 비교한다. 선택 조합과
 * 기준안이 사용하는 대안의 가격 변경·중단과 환율 변경만 알리고, 사용하지 않은 대안만 바뀐 발행은 알리지 않는다.
 * 알림 조회는 개정본·입력·승인 예산을 바꾸지 않으며, 알림 전용 저장도 하지 않는다.
 */
export class GetPriceUpdates {
  constructor(private readonly unitOfWork: UnitOfWork<ProjectTransactionalPorts>) {}

  execute(context: RequestContext, projectId: string): Promise<PriceUpdatesDto> {
    return withProjectTransaction(this.unitOfWork, null, context, false, async (tx) => {
      const project = await requireProject(tx, context, projectId, 'project.read')
      const currentReleaseId = await tx.referenceData.getDefaultReleaseId()
      const releases = new Map<string, Promise<ReferenceRelease>>()
      const releaseOf = (id: string) => {
        const cached = releases.get(id)
        if (cached !== undefined) return cached
        const loading = tx.referenceData.getRelease(id)
        releases.set(id, loading)
        return loading
      }
      const current = await releaseOf(currentReleaseId)
      const items: PriceUpdateItemDto[] = []
      for (const scenario of await activeScenarios(tx, project.organizationId, project.id)) {
        if (scenario.latestRevisionId === null) continue
        const revision = await tx.revisions.findInOrganizations(scenario.latestRevisionId, [
          project.organizationId,
        ])
        if (revision === null) continue
        const input = revision.input as ScenarioInput
        const releaseId = input.references?.publicReleaseId ?? revision.referenceReleaseId
        if (releaseId === currentReleaseId) continue
        const previous = await releaseOf(releaseId)
        const used = [
          ...new Set([
            ...Object.values(input.selection),
            ...Object.values(input.baselineSelection),
          ]),
        ].sort()
        const changedOptionIds: string[] = []
        const discontinuedOptionIds: string[] = []
        for (const optionId of used) {
          const before = previous.options.find((option) => option.id === optionId)
          const after = current.options.find((option) => option.id === optionId)
          if (after === undefined) discontinuedOptionIds.push(optionId)
          else if (before === undefined || priceContentOf(before) !== priceContentOf(after))
            changedOptionIds.push(optionId)
        }
        const otherChanges: 'exchange_rate'[] =
          canonicalJson(previous.exchangeRates) === canonicalJson(current.exchangeRates)
            ? []
            : ['exchange_rate']
        if (changedOptionIds.length + discontinuedOptionIds.length + otherChanges.length === 0)
          continue
        items.push({
          scenarioId: scenario.id,
          scenarioName: scenario.name,
          revisionId: revision.id,
          revisionNumber: revision.number,
          releaseId,
          changedOptionIds,
          discontinuedOptionIds,
          otherChanges,
          canRefresh: discontinuedOptionIds.length === 0,
        })
      }
      return { currentReleaseId, items }
    })
  }
}
