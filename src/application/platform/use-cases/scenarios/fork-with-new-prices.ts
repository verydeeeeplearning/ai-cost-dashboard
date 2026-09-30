import { ENGINE_VERSION } from '@/application/engine-version'
import type {
  PriceRefreshComparisonDto,
  PriceRefreshResultDto,
} from '@/application/platform/dtos/comparisons'
import { PlatformError } from '@/application/platform/platform-errors'
import type { StoredRun } from '@/application/platform/ports/project-repositories'
import type { ProjectTransactionalPorts } from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import type { RevisionWriter } from '@/application/platform/revision-writer'
import type { ComparisonBasis } from '@/domain/platform/calculations/calculation-run'
import {
  changeDimensionsOf,
  comparabilityIssues,
  comparisonKindOf,
  requiresEngineBaseline,
  type RunComparisonFacts,
} from '@/domain/platform/comparisons/comparison'
import { RunCalculation, type RunCalculationDependencies } from '../calculations/run-calculation'
import { withProjectTransaction } from '../projects/project-context'
import { ForkScenario } from './fork-scenario'

export interface ForkWithNewPricesRequest {
  readonly sourceRevisionId: string
  readonly name: string
  /** 새 공개 가격 버전이다. */
  readonly publicReleaseId: string
  /** 새 계약 가격 버전이다. 형식 5 시나리오만 지정할 수 있고, 없으면 공개 가격만 사용한다. */
  readonly contractReleaseId?: string | null
  readonly targetProjectId?: string
}

/** 실행 기록의 가격 참조와 비교 기준이다. 3-1 이전 실행의 manifest에 공개 버전이 없으면 계산 버전을 사용한다. */
export function comparisonFactsOf(run: StoredRun): RunComparisonFacts {
  const manifest = (run.manifest ?? {}) as {
    readonly publicReleaseId?: string
    readonly contractReleaseId?: string | null
  }
  return {
    status: run.status,
    completeness: run.completeness,
    basis: run.comparisonBasis as ComparisonBasis | null,
    engineVersion: run.engineVersion,
    prices: {
      catalogReleaseId: run.catalogReleaseId,
      publicReleaseId: manifest.publicReleaseId ?? run.catalogReleaseId,
      contractReleaseId: manifest.contractReleaseId ?? null,
    },
  }
}

/**
 * UC24: 원본 개정본의 수요·환율·성능·비용 범위를 유지하고 가격 버전만 바꾼 시나리오를 복제한다(D15의 price_refresh).
 * 복제는 기존 ForkScenario(RevisionWriter·사용량·감사)를 사용한다. 원본 실행의 엔진이 현재 엔진과 다르면, 과거 실행을
 * 새 가격 실행과 직접 비교하지 않고 원본 조건의 현재 엔진 실행을 먼저 만든다. 마지막으로 비교 기준 실행과 새 가격
 * 실행의 변경 종류를 판단하며, 가격 외 변경이 있으면 NON_PRICE_CHANGE로 알리고 가격 효과로 표시하지 않는다.
 */
export class ForkWithNewPrices {
  constructor(
    private readonly dependencies: RunCalculationDependencies & {
      readonly writer: RevisionWriter
    },
  ) {}

  execute(
    context: RequestContext,
    request: ForkWithNewPricesRequest,
    transaction?: ProjectTransactionalPorts | null,
  ): Promise<PriceRefreshResultDto> {
    const { unitOfWork, ids, writer } = this.dependencies
    return withProjectTransaction(unitOfWork, transaction, context, true, async (tx) => {
      const saved = await new ForkScenario({ unitOfWork, ids, writer }).execute(
        context,
        {
          sourceRevisionId: request.sourceRevisionId,
          purpose: 'price_refresh',
          name: request.name,
          referenceReleaseId: request.publicReleaseId,
          contractReleaseId: request.contractReleaseId ?? null,
          ...(request.targetProjectId === undefined
            ? {}
            : { targetProjectId: request.targetProjectId }),
        },
        tx,
      )
      // 복제는 원본과 같은 조직에만 만들므로, 원본 개정본의 조직에서 실행을 찾는다.
      const memberships = context.actor.kind === 'user' ? context.actor.memberships : []
      const source = await tx.revisions.findInOrganizations(
        request.sourceRevisionId,
        memberships.map((membership) => membership.organizationId),
      )
      if (source === null) throw new PlatformError('INTEGRITY_VIOLATION')
      const organizationId = source.organizationId
      const find = async (id: string) => {
        const run = await tx.runs.findInOrganizations(id, [organizationId])
        if (run === null) throw new PlatformError('INTEGRITY_VIOLATION')
        return run
      }
      const sourceRun =
        (await tx.runs.listByRevision(organizationId, request.sourceRevisionId)).find(
          (run) => run.status === 'completed',
        ) ?? null
      let engineBaseline: StoredRun | null = null
      if (
        sourceRun === null ||
        requiresEngineBaseline(comparisonFactsOf(sourceRun), ENGINE_VERSION)
      ) {
        const calculated = await new RunCalculation(this.dependencies).execute(
          context,
          { scenarioRevisionId: request.sourceRevisionId },
          tx,
        )
        engineBaseline = await find(calculated.run.id)
      }
      const baseline = engineBaseline ?? sourceRun
      const target = await find(saved.run.id)
      return {
        ...saved,
        comparison: comparisonOf(sourceRun, engineBaseline, baseline, target),
      }
    })
  }
}

function comparisonOf(
  source: StoredRun | null,
  engineBaseline: StoredRun | null,
  baseline: StoredRun | null,
  target: StoredRun,
): PriceRefreshComparisonDto {
  const ids = {
    sourceRunId: source?.id ?? null,
    engineBaselineRunId: engineBaseline?.id ?? null,
    baselineRunId: baseline?.id ?? null,
    targetRunId: target.id,
  }
  if (baseline === null)
    return { kind: null, dimensions: [], ...ids, issues: [{ code: 'BASIS_MISSING', details: {} }] }
  const left = comparisonFactsOf(baseline),
    right = comparisonFactsOf(target)
  const dimensions = changeDimensionsOf(left, right)
  const kind = comparisonKindOf(dimensions)
  const nonPrice = dimensions.filter((dimension) => dimension !== 'price')
  return {
    kind,
    dimensions,
    ...ids,
    issues: [
      ...comparabilityIssues(left, right),
      ...(nonPrice.length > 0
        ? [{ code: 'NON_PRICE_CHANGE', details: { dimensions: nonPrice } }]
        : []),
    ],
  }
}
