import 'server-only'
import { z } from 'zod'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { CreateDefaultScenario } from '@/application/use-cases/create-default-scenario'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  createProjectApiRoutes,
  type ProjectApiDependencies,
} from '@/infrastructure/http/routes/project-api'
import { createBudgetApiRoutes } from '@/infrastructure/http/routes/budget-api'
import type { RouteHandler } from '@/infrastructure/http/route'
import { createPresentationSeedCommands } from './presentation-seed-commands'

/** 기존 장기 전망에서 승인 예산을 만듭니다. 분기 비용으로 환산하거나 결과를 직접 저장하지 않습니다. */
export async function seedPresentationProjectBudget(
  deps: ProjectApiDependencies,
  defaults: Pick<CreateDefaultScenario, 'execute'>,
  input: EnterpriseScope & {
    readonly sessionId: string
    readonly datasetVersion: string
    readonly origin: string
  },
) {
  const commands = createPresentationSeedCommands(deps.hasher, input)
  const organizationId = input.organizationId.toLowerCase()
  const routes = createProjectApiRoutes(deps)
  const budgets = createBudgetApiRoutes(deps)
  const post = async (
    handler: RouteHandler,
    path: string,
    params: Record<string, string>,
    body: unknown,
    kind: string,
  ) => {
    const response = await handler(
      new Request(new URL(path, input.origin), {
        method: 'POST',
        headers: {
          Origin: new URL(input.origin).origin,
          Authorization: 'Bearer presentation-local-seed',
          'Content-Type': 'application/json',
          'Idempotency-Key': await commands.stable(kind, 'CS-J03'),
        },
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve(params) },
    )
    const value: unknown = await response.json()
    if (!response.ok)
      throw new PlatformError(
        'VALIDATION_FAILED',
        `프로젝트 예산의 ${kind} 명령을 완료하지 못했습니다.`,
      )
    return value
  }
  const project = z.object({ id: z.uuid(), organizationId: z.uuid() }).parse(
    await post(
      routes.D2,
      '/api/projects',
      {},
      {
        organizationId,
        name: '전사 AI 도입 예산',
        purpose: '기존 장기 도입 전망의 승인 예산에서 분기 업무 한도를 별도로 배정합니다.',
        defaultCurrency: 'USD',
      },
      'review-project-create',
    ),
  )
  if (project.organizationId !== organizationId) throw new PlatformError('INTEGRITY_VIOLATION')
  const base = await defaults.execute('2026-06-workbook', 'enterprise')
  if (!base.ok) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
  const scenario = z
    .object({
      scenario: z.object({ id: z.uuid(), projectId: z.uuid() }),
      revision: z.object({ id: z.uuid(), referenceReleaseId: z.string() }),
      run: z.object({
        id: z.uuid(),
        status: z.literal('completed'),
        completeness: z.literal('complete'),
      }),
    })
    .parse(
      await post(
        routes.D8,
        `/api/projects/${project.id}/scenarios`,
        { projectId: project.id },
        {
          name: '장기 도입 예산의 기준 전망',
          input: base.value,
          note: '고정 기준정보의 장기 전망입니다. 분기 지출·실적·지급 기록으로 해석하지 않습니다.',
          assumptions: {
            memo: '2026-06-workbook의 검증 전 고정 기준과 기본 수요 가정입니다. 최신 공급 가격이나 고객 실측을 뜻하지 않습니다.',
            openItems: ['공급 가격과 수요 가정의 적용 범위 재검토'],
          },
        },
        'review-project-scenario',
      ),
    )
  if (scenario.scenario.projectId !== project.id) throw new PlatformError('INTEGRITY_VIOLATION')
  const { baseline } = z
    .object({
      baseline: z
        .object({
          id: z.uuid(),
          status: z.literal('approved'),
          run: z.object({ id: z.uuid() }),
          snapshot: z
            .object({
              calculationCurrency: z.literal('USD'),
              periods: z
                .array(z.object({ periodId: z.string(), label: z.string(), amount: z.string() }))
                .min(1),
              cumulative: z.string(),
            })
            .passthrough(),
        })
        .passthrough(),
    })
    .parse(
      await post(
        budgets.F2,
        `/api/projects/${project.id}/budget-baselines`,
        { projectId: project.id },
        {
          runId: scenario.run.id,
          reason: '고정 장기 전망에 따른 예산 한도입니다. 분기 배정과 실제 지급은 별도입니다.',
          expectedCurrentBaselineId: null,
        },
        'review-project-budget-approve',
      ),
    )
  if (baseline.run.id !== scenario.run.id) throw new PlatformError('INTEGRITY_VIOLATION')
  return { project, scenario, baseline }
}
