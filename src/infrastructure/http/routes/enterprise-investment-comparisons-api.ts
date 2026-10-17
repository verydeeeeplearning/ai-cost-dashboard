import 'server-only'
import { z } from 'zod'
import { EnterpriseInvestmentComparisons } from '@/application/enterprise/use-cases/investment-comparisons'
import { EnterpriseInvestments } from '@/application/enterprise/use-cases/investments'
import { EnterpriseInvestmentPlans } from '@/application/enterprise/use-cases/investment-plans'
import {
  enterpriseUuidSchema,
  enterpriseDataModeSchema,
  enterprisePeriodSchema,
  enterpriseDecimalSchema,
} from '@/infrastructure/persistence/enterprise-context-schema'
import type { ContractTransitionRecognitionReader } from '@/application/enterprise/ports/contract-transition-recognition-reader'
import { assertEnterpriseTimestamp } from '@/domain/enterprise/context'
import type { EnterpriseInvestmentApiDependencies } from './enterprise-investments-api'
import { defineMutationRoute, type RouteParams } from '../route'
const ref = z.strictObject({ entityId: enterpriseUuidSchema, revisionId: enterpriseUuidSchema })
const base = '/api/organizations/:organizationId/enterprise'
const common = {
  dataMode: enterpriseDataModeSchema,
  currency: z.string().length(3),
  period: enterprisePeriodSchema,
}
const scope = (params: RouteParams, dataMode: 'demo' | 'customer') => ({
  organizationId: enterpriseUuidSchema.parse(params.organizationId),
  dataMode,
})
/** 계산 미리보기는 업무 저장·승인·지급 명령과 분리한다. */
export function createEnterpriseInvestmentComparisonRoutes(
  deps: EnterpriseInvestmentApiDependencies & {
    readonly contractTransitionRecognitionReader?: ContractTransitionRecognitionReader
  },
) {
  const commands = new EnterpriseInvestmentComparisons({
    ...deps,
    investments: new EnterpriseInvestments(deps),
    plans: new EnterpriseInvestmentPlans(deps),
  })
  const policyBase = {
    version: z.literal(1),
    rate: enterpriseDecimalSchema.nullable(),
    allowNegativeRate: z.boolean(),
  }
  const policy = z.discriminatedUnion('kind', [
    z.strictObject({ ...policyBase, kind: z.literal('periodic_discrete') }),
    z.strictObject({
      ...policyBase,
      kind: z.literal('dated_effective_annual'),
      originDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      dayCount: z.literal('actual_365_fixed'),
      timeZone: z.literal('UTC'),
    }),
  ])
  return {
    contractPrepaymentPreview: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/contract-prepayment-previews`,
        idempotencyExempt: true,
        schema: z.strictObject({
          dataMode: enterpriseDataModeSchema,
          contract: ref,
          prepaidEventId: z.string().min(1).max(200),
          asOfMonth: z.string().regex(/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/),
          refundPolicy: z.enum(['non_refundable', 'unknown']),
        }),
        authorizeReplay: async () => {},
        handle: async (context) => ({
          status: 200,
          body: await commands.contractPrepayment(
            context,
            {
              ...context.body,
              scope: scope(context.params, context.body.dataMode),
            },
            deps.contractTransitionRecognitionReader ?? null,
          ),
          headers: { 'Cache-Control': 'private, no-store' },
        }),
      },
      deps,
    ),
    resourceChangePreview: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/resource-change-previews`,
        idempotencyExempt: true,
        schema: z.strictObject({
          ...common,
          basis: z.enum(['cash', 'period_cost', 'commitment', 'incremental', 'avoidable']),
          allocationChanges: z
            .array(
              z.strictObject({
                beforeRevisionId: enterpriseUuidSchema,
                afterRevisionId: enterpriseUuidSchema,
              }),
            )
            .max(1000)
            .optional(),
          sources: z
            .array(
              z.strictObject({
                resourceId: enterpriseUuidSchema,
                resourceRevisionId: enterpriseUuidSchema,
                costLineId: enterpriseUuidSchema,
                kind: z.enum(['direct', 'shared']),
                removed: z.boolean(),
                removable: z.boolean().nullable(),
              }),
            )
            .min(1)
            .max(1000),
        }),
        authorizeReplay: async () => {},
        handle: async (context) => ({
          status: 200,
          body: await commands.resourceChange(context, {
            ...context.body,
            scope: scope(context.params, context.body.dataMode),
          }),
        }),
      },
      deps,
    ),
    contractTransitionPreview: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/contract-transition-previews`,
        idempotencyExempt: true,
        schema: z.strictObject({
          ...common,
          asOf: z.string().refine((value) => {
            try {
              assertEnterpriseTimestamp(value, 'asOf')
              return true
            } catch {
              return false
            }
          }),
          keep: z.array(ref).min(1).max(1000),
          change: z.array(ref).min(1).max(1000),
        }),
        authorizeReplay: async () => {},
        handle: async (context) => ({
          status: 200,
          body: await commands.contractTransition(
            context,
            {
              ...context.body,
              scope: scope(context.params, context.body.dataMode),
            },
            deps.contractTransitionRecognitionReader ?? null,
          ),
          headers: { 'Cache-Control': 'private, no-store' },
        }),
      },
      deps,
    ),
    investmentCashFlowPreview: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/investment-cash-flow-previews`,
        idempotencyExempt: true,
        schema: z.strictObject({
          ...common,
          baselineRevision: ref,
          cashBasis: z.enum(['nominal', 'real']),
          rateBasis: z.enum(['nominal', 'real']),
          operatingCostsIncluded: z.boolean(),
          policy,
          sources: z
            .array(
              z.strictObject({
                kind: z.enum(['contract', 'capital']),
                revision: ref,
                scenario: z.enum(['baseline', 'change']),
                periodIndices: z.record(z.string().max(200), z.number().int().min(0).max(1200)),
              }),
            )
            .max(1000),
        }),
        authorizeReplay: async () => {},
        handle: async (context) => ({
          status: 200,
          body: await commands.cashFlow(context, {
            ...context.body,
            scope: scope(context.params, context.body.dataMode),
          }),
        }),
      },
      deps,
    ),
  }
}
