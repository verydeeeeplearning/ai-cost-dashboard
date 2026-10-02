import { z } from 'zod'

const uuid = z.string().uuid()
const assumptions = z.strictObject({
  owner: z.string().optional(),
  memo: z.string().optional(),
  openItems: z.array(z.string()).optional(),
})
const client = z.strictObject({ engineVersion: z.string(), calculationKey: z.string() })
const revision = {
  input: z.unknown(),
  note: z.string().optional(),
  assumptions: assumptions.optional(),
  client: client.optional(),
}

/** 입력 본문의 시나리오 구조와 버전은 애플리케이션의 파서 포트에서 검증한다. */
export const projectSchemas = {
  createProject: z.strictObject({
    organizationId: uuid,
    name: z.string(),
    purpose: z.string().optional(),
    client: z.string().optional(),
    defaultCurrency: z.enum(['USD', 'KRW']),
  }),
  updateProject: z.strictObject({
    name: z.string().optional(),
    purpose: z.string().optional(),
    client: z.string().optional(),
    defaultCurrency: z.enum(['USD', 'KRW']).optional(),
  }),
  archive: z.strictObject({ reason: z.string().optional() }),
  empty: z.strictObject({}),
  createScenario: z.strictObject({
    name: z.string(),
    ...revision,
    source: z.enum(['editor', 'share_link', 'public_link_copy']).optional(),
  }),
  renameScenario: z.strictObject({ name: z.string() }),
  saveRevision: z.strictObject({ expectedRevisionId: uuid, ...revision }),
  fork: z.strictObject({
    sourceRevisionId: uuid,
    purpose: z.enum(['copy', 'experiment', 'price_refresh']),
    name: z.string(),
    targetProjectId: uuid.optional(),
    referenceReleaseId: z.string().optional(),
    contractReleaseId: z.string().nullable().optional(),
    comparisonInput: z.unknown().optional(),
  }),
  createComparison: z.strictObject({
    projectId: uuid,
    kind: z.enum([
      'deployment_options',
      'price_refresh',
      'assumption_change',
      'engine_change',
      'mixed_change',
    ]),
    baselineRunId: uuid,
    runIds: z.array(uuid).min(1).max(20),
    title: z.string().max(200).optional(),
  }),
  calculate: z.strictObject({
    scenarioRevisionId: uuid,
    releaseId: z.string().optional(),
    engineVersion: z.string().optional(),
  }),
}

const page = {
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().optional(),
}
export const projectQuerySchemas = {
  projects: z.object({
    ...page,
    organizationId: uuid.optional(),
    status: z.enum(['active', 'archived', 'all']).default('active'),
  }),
  scenarios: z.object({
    ...page,
    status: z.enum(['active', 'archived', 'all']).default('active'),
    purpose: z.enum(['copy', 'experiment', 'price_refresh']).optional(),
  }),
  page: z.object(page),
  comparisons: z.object({ ...page, kind: z.string().optional() }),
  export: z.object({ format: z.enum(['json', 'csv']) }),
}
