import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import { assertEnterpriseWriterEnabled } from '@/application/enterprise/capabilities'
import type { EnterpriseDecisionApiDependencies } from './enterprise-decisions-api'
import { createDecisionAnalysisServices } from './enterprise-decision-analysis-jobs-api'
import {
  enterpriseDataModeSchema,
  enterpriseUuidSchema,
} from '@/infrastructure/persistence/enterprise-context-schema'
import { defineMutationRoute, type RouteParams } from '../route'

const uuid = enterpriseUuidSchema.transform((v) => v.toLowerCase())
const hash = z.string().regex(/^[a-f0-9]{64}$/)
const common = {
  contractVersion: z.literal('token-supply-chain/1'),
  dataMode: enterpriseDataModeSchema,
  expectedCaseRevisionId: uuid,
}
export const supplyChainAnalysisBodySchema = z.strictObject({
  ...common,
  expectedCostBasis: z.enum(['cash', 'period_cost']),
  scenarioIds: z
    .array(uuid)
    .max(16)
    .refine((v) => new Set(v).size === v.length)
    .optional(),
})
export const supplyChainFreezeBodySchema = z.strictObject({
  ...common,
  completedJobId: uuid,
  expectedInputHash: hash,
  expectedResultHash: hash,
  expectedProjectionHash: hash,
  expectedSourceManifestHash: hash,
})
const id = (params: RouteParams, key: string) => {
  const parsed = uuid.safeParse(params[key])
  if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
  return parsed.data
}
export function createSupplyChainAnalysisRoutes(deps: EnterpriseDecisionApiDependencies) {
  const { jobs, freezeSupplyChain } = createDecisionAnalysisServices(deps)
  const route = '/api/organizations/:organizationId/enterprise/decision-cases/:caseId'
  const scope = (params: RouteParams, dataMode: 'demo' | 'customer') => ({
    organizationId: id(params, 'organizationId'),
    dataMode,
  })
  const headers = { 'Cache-Control': 'private, no-store' }
  return {
    supplyChainAnalyses: defineMutationRoute(
      {
        method: 'POST',
        route: `${route}/supply-chain-analyses`,
        schema: supplyChainAnalysisBodySchema,
        maxBodyBytes: 4000,
        idempotencyExempt: true,
        authorizeReplay: async () => {},
        handle: async (ctx) => {
          assertEnterpriseWriterEnabled(deps.capabilities, 'decision_evaluations')
          const command = uuid.safeParse(ctx.idempotencyKey)
          if (!command.success) throw new PlatformError('IDEMPOTENCY_KEY_REQUIRED')
          const { dataMode, ...input } = ctx.body
          const saved = await jobs.enqueue(ctx, {
            ...input,
            scope: scope(ctx.params, dataMode),
            caseId: id(ctx.params, 'caseId'),
            commandId: command.data,
            analysisKind: 'supply_chain_comparison',
          })
          return { status: 202, headers: { ...headers, 'Retry-After': '2' }, body: saved.job }
        },
      },
      deps,
    ),
    supplyChainFreeze: defineMutationRoute(
      {
        method: 'POST',
        route: `${route}/evaluations/workflow/supply-chain`,
        schema: supplyChainFreezeBodySchema,
        maxBodyBytes: 4000,
        authorizeReplay: async (ctx) => {
          if (!ctx.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          const command = uuid.safeParse(ctx.idempotencyKey)
          if (!command.success) throw new PlatformError('IDEMPOTENCY_KEY_REQUIRED')
          const { dataMode, ...input } = ctx.body
          await freezeSupplyChain.authorizeReplay(
            ctx,
            {
              ...input,
              scope: scope(ctx.params, dataMode),
              caseId: id(ctx.params, 'caseId'),
              logicalCommandId: command.data,
            },
            ctx.transaction,
          )
        },
        handle: async (ctx) => {
          if (!ctx.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          const command = uuid.safeParse(ctx.idempotencyKey)
          if (!command.success) throw new PlatformError('IDEMPOTENCY_KEY_REQUIRED')
          const { dataMode, ...input } = ctx.body
          const saved = await freezeSupplyChain.execute(
            ctx,
            {
              ...input,
              scope: scope(ctx.params, dataMode),
              caseId: id(ctx.params, 'caseId'),
              logicalCommandId: command.data,
            },
            ctx.transaction,
          )
          return { status: 201, headers, body: saved }
        },
      },
      deps,
    ),
  }
}
