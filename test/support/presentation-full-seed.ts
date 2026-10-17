import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises'
import { resolve, relative } from 'node:path'
import type {
  PresentationCaseBinding,
  PresentationReadPlan,
} from '@/application/enterprise/dtos/presentation-cases'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { BusinessServices } from '@/application/enterprise/use-cases/services'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { EnterpriseInvestments } from '@/application/enterprise/use-cases/investments'
import { Observations } from '@/application/enterprise/use-cases/observations'
import { TcaLedgerCommands } from '@/application/tca/ledger-commands'
import { ExistingPresentationTargetReader } from '@/infrastructure/enterprise/presentation-case-target-reader'
import { FilePresentationCaseCatalog } from '@/infrastructure/enterprise/file-presentation-case-catalog'
import { preparePresentationSeed } from '@/infrastructure/enterprise/presentation-seed-coordinator'
import { assertPresentationReadPlan } from '@/infrastructure/enterprise/presentation-read-plan'
import { seedPresentationApiCases } from '@/infrastructure/enterprise/presentation-api-seed'
import { seedPresentationGpuCase } from '@/infrastructure/enterprise/presentation-gpu-seed'
import { seedPresentationOperatingCases } from '@/infrastructure/enterprise/presentation-operating-seed'
import { seedPresentationResourceCases } from '@/infrastructure/enterprise/presentation-resource-seed'
import { seedPresentationContractCases } from '@/infrastructure/enterprise/presentation-contract-seed'
import { seedPresentationContractAnalysisCases } from '@/infrastructure/enterprise/presentation-contract-analysis-seed'
import { seedPresentationContractFxCase } from '@/infrastructure/enterprise/presentation-contract-fx-seed'
import { seedPresentationRenewalCase } from '@/infrastructure/enterprise/presentation-renewal-seed'
import { seedPresentationTransitionCase } from '@/infrastructure/enterprise/presentation-transition-seed'
import { seedPresentationCostCases } from '@/infrastructure/enterprise/presentation-cost-seed'
import { createPresentationCostBindings } from '@/infrastructure/enterprise/presentation-cost-bindings'
import { seedPresentationPortfolioCases } from '@/infrastructure/enterprise/presentation-portfolio-seed'
import { seedPresentationMonthlyObservations } from '@/infrastructure/enterprise/presentation-monthly-seed'
import { seedPresentationMonthlyComparisons } from '@/infrastructure/enterprise/presentation-actuals-seed'
import { seedPresentationQualityCases } from '@/infrastructure/enterprise/presentation-quality-seed'
import { seedPresentationCommercialCases } from '@/infrastructure/enterprise/presentation-commercial-seed'
import { seedPresentationReviewCases } from '@/infrastructure/enterprise/presentation-review-seed'
import { seedPresentationBillingCase } from '@/infrastructure/enterprise/presentation-billing-seed'
import { createPresentationBillingInputs } from '@/infrastructure/enterprise/presentation-billing-inputs'
import { createPresentationCoverageFeed } from '@/infrastructure/enterprise/presentation-coverage-feed'
import { createPresentationBillingDependencies } from '@/infrastructure/db/presentation-billing-dependencies'
import { createPresentationFollowupDependencies } from '@/infrastructure/db/presentation-followup-dependencies'
import { createPublicFixedFxServices } from '@/infrastructure/db/public-fixed-fx-services'
import { DrizzleEnterpriseOperatingUnitOfWork } from '@/infrastructure/db/enterprise-operating-unit-of-work'
import { recordOperatingAudit } from '@/application/enterprise/use-cases/enterprise-operations'
import { createPublicEconomicBootstrapRoutes } from '@/infrastructure/http/routes/enterprise-public-economic-bootstrap-api'
import { PublishedPublicEconomicRegistry } from '@/infrastructure/enterprise/published-public-economic-registry'
import { DrizzlePublishedPublicEconomicBindingReader } from '@/infrastructure/db/repositories/published-public-economic-binding-reader'
import { ReadPublicEconomicAccess } from '@/application/enterprise/use-cases/read-public-economic-access'
import type { createPresentationFixture } from './enterprise-presentation'
import { callRoute } from './http'
import { USER_ID } from './platform-db'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import type {
  PresentationApiEdit,
  PresentationApiEditResult,
} from '@/application/enterprise/dtos/presentation-api-edit'

const digest = (s: string) => createHash('sha256').update(s).digest('hex')
function encode(value: unknown): unknown {
  if (value instanceof Money)
    return { $type: 'Money', amount: value.amount.toString(), currency: value.currency }
  if (value instanceof Decimal) return { $type: 'Decimal', value: value.toString() }
  if (Array.isArray(value)) return value.map(encode)
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, encode(v)]))
  return value
}
function decode(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(decode)
  if (value && typeof value === 'object') {
    const row = value as Record<string, unknown>
    if (row.$type === 'Money')
      return Money.of(Decimal.parse(String(row.amount)), String(row.currency))
    if (row.$type === 'Decimal') return Decimal.parse(String(row.value))
    return Object.fromEntries(Object.entries(row).map(([k, v]) => [k, decode(v)]))
  }
  return value
}
/** 계산에 영향을 주는 소스와 고정 자료를 묶고 UI 편집은 별도로 둡니다. */
async function sourceHash() {
  const files: string[] = []
  async function visit(dir: string) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const p = resolve(dir, entry.name)
      if (entry.isDirectory()) await visit(p)
      else files.push(p)
    }
  }
  for (const p of [
    'src/domain',
    'src/application',
    'src/infrastructure/enterprise',
    'src/infrastructure/persistence',
    'src/infrastructure/db',
    'src/infrastructure/reference-data',
    'drizzle',
  ]) {
    try {
      await visit(p)
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
    }
  }
  files.push(resolve('test/support/presentation-full-seed.ts'), resolve('pnpm-lock.yaml'))
  const hashes = []
  for (const p of files.sort())
    hashes.push([relative('.', p).replaceAll('\\', '/'), digest(await readFile(p, 'utf8'))])
  return digest(JSON.stringify(hashes))
}

export async function prepareFullPresentation(
  f: Awaited<ReturnType<typeof createPresentationFixture>>,
  root: string,
  progress: (phase: string) => void,
  options: { readonly readCompleted?: boolean } = {},
) {
  const input = f.input,
    dataset = f.dataset,
    base = `/api/organizations/${input.organizationId}/enterprise`
  const capabilities = enterpriseCapabilities({
    ...f.deps.capabilities,
    operations: true,
    billing_scope: true,
  })
  const deps = { ...f.deps, capabilities },
    obs = { ...f.observationDeps, capabilities },
    tca = { ...f.tcaDeps, capabilities },
    evidence = f.evidenceDeps
  const hash = await sourceHash(),
    journal = resolve(root, 'full-seed-journal')
  await mkdir(journal, { recursive: true })
  const namespace = {
    organizationId: input.organizationId,
    sessionId: input.sessionId,
    datasetVersion: input.datasetVersion,
    hash,
  }
  const memo = async <T>(key: string, execute: () => Promise<T>): Promise<T> => {
    const path = resolve(journal, key + '.json')
    try {
      const saved = JSON.parse(await readFile(path, 'utf8')) as {
        namespace: typeof namespace
        hash: string
        value: T
      }
      if (
        JSON.stringify(saved.namespace) !== JSON.stringify(namespace) ||
        digest(JSON.stringify(saved.value)) !== saved.hash
      )
        throw new Error('준비 기록의 소유·입력·내용이 다릅니다: ' + key)
      return decode(saved.value) as T
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
    }
    progress(key)
    const value = JSON.parse(JSON.stringify(encode(await execute()))) as T
    await writeFile(
      path,
      JSON.stringify({ namespace, hash: digest(JSON.stringify(value)), value }),
      { flag: 'wx' },
    )
    return decode(value) as T
  }
  const read = (
    key: string,
    title: string,
    path: string,
    view: PresentationReadPlan['view'] = 'records',
  ): PresentationReadPlan => ({
    key,
    title,
    path: base + path + (path.includes('?') ? '&' : '?') + 'dataMode=demo',
    method: 'GET',
    view,
  })
  const tcaRead = (
    key: string,
    run: { id: string; document: { fingerprint: string } },
  ): PresentationReadPlan => ({
    ...read(key, '비용 계산 · ' + key, `/tca-evaluations/${run.id}`, 'tca'),
    report: {
      path: `${base}/tca-evaluations/${run.id}/export`,
      body: { dataMode: 'demo', expectedFingerprint: run.document.fingerprint, projection: 'full' },
    },
  })
  const binding = (
    key: string,
    kind: PresentationCaseBinding['target']['kind'],
    entityId: string,
    revisionId: string,
    reads: PresentationReadPlan[],
    extra: Partial<PresentationCaseBinding> = {},
  ): PresentationCaseBinding => {
    const definition = dataset.cases.find((r) => r.key === key)!
    const serviceId = input.services.find((r) => r.key === definition.serviceKey)!.entityId
    return {
      catalogKey: key,
      serviceId,
      period: dataset.planningPeriod,
      target: { kind, entityId, revisionId },
      reads,
      ...extra,
    }
  }
  const decisionBinding = (r: {
    catalogKey: string
    caseId: string
    revisionId: string
    evaluationRunId: string | null
  }) =>
    binding(
      r.catalogKey,
      'decision',
      r.caseId,
      r.revisionId,
      [read('decision', '검토 안건', `/decision-cases/${r.caseId}?revisionId=${r.revisionId}`)],
      { workspace: { caseId: r.caseId, evaluationRunId: r.evaluationRunId } },
    )
  const resources = () =>
    memo('resources', () => seedPresentationResourceCases(deps, evidence, input))
  const contracts = () =>
    memo('contracts', () => seedPresentationContractCases(deps, evidence, input))
  const analysis = () =>
    memo('contract-analysis', async () =>
      seedPresentationContractAnalysisCases(tca, evidence, {
        ...input,
        contracts: await contracts(),
      }),
    )
  const monthly = () =>
    memo('monthly', () => seedPresentationMonthlyObservations(deps, obs, evidence, tca, input))
  const fixedFx = async () => ({
    ...obs,
    services: await createPublicFixedFxServices({
      database: f.database.db,
      observationUnitOfWork: obs.unitOfWork,
      evidence: {
        uow: evidence.evidenceUow,
        clock: evidence.clock,
        ids: deps.ids,
        hasher: deps.hasher,
      },
      hasher: deps.hasher,
      requestNow: deps.requestNow!,
    }),
  })
  const catalog = new FilePresentationCaseCatalog(resolve(root, 'presentation-receipts'))
  const targets = new ExistingPresentationTargetReader(
    {
      services: new BusinessServices(deps),
      decisions: new EnterpriseDecisions(deps),
      investments: new EnterpriseInvestments(deps),
      observations: new Observations(obs),
      tcaLedgers: new TcaLedgerCommands(tca),
    },
    {
      unitOfWork: deps.unitOfWork,
      create: (unitOfWork) =>
        new ExistingPresentationTargetReader({
          services: new BusinessServices({ ...deps, unitOfWork }),
          decisions: new EnterpriseDecisions({ ...deps, unitOfWork }),
          investments: new EnterpriseInvestments({ ...deps, unitOfWork }),
          observations: new Observations(obs),
          tcaLedgers: new TcaLedgerCommands({
            ...tca,
            unitOfWork,
            currentAccess: {
              requireReadAccess: (request) =>
                unitOfWork.readSnapshot((tx) => tx.currentAccess.requireReadAccess(request)),
            },
          }),
        }),
    },
  )
  if (!options.readCompleted)
    await f.database.client.query(
      "insert into platform_roles(user_id,role,source) values($1,'price_publisher','environment') on conflict do nothing",
      [USER_ID],
    )
  const createApiEdit = async (
    catalogKey: string,
    commandId: string,
    inputs: PresentationApiEdit,
  ): Promise<PresentationApiEditResult> => {
    const capture = {
      ...obs,
      evidence: {
        uow: { run: obs.unitOfWork.run.bind(obs.unitOfWork) },
        clock: evidence.clock,
        ids: deps.ids,
        hasher: deps.hasher,
      },
    }
    const publicDeps = {
      ...deps,
      clock: evidence.clock,
      reader: new PublishedPublicEconomicRegistry(
        new DrizzlePublishedPublicEconomicBindingReader(f.database.db),
      ),
      access: new ReadPublicEconomicAccess(deps.unitOfWork),
    }
    const rows = await seedPresentationApiCases(tca, publicDeps, evidence, capture, {
      ...input,
      commandNamespace: 'api-edit:' + commandId,
      edit: { catalogKey, inputs },
    })
    const row = rows[0]!
    return {
      caseId: row.draft.decisionCase.id,
      evaluationRunId: row.evaluation.id,
      fingerprint: row.evaluation.document.fingerprint,
      inputs,
    }
  }
  const families: { id: string; execute: () => Promise<readonly PresentationCaseBinding[]> }[] = [
    {
      id: 'a',
      execute: async () => {
        const capture = {
          ...obs,
          evidence: {
            uow: { run: obs.unitOfWork.run.bind(obs.unitOfWork) },
            clock: evidence.clock,
            ids: deps.ids,
            hasher: deps.hasher,
          },
        }
        const publicDeps = {
          ...deps,
          clock: evidence.clock,
          reader: new PublishedPublicEconomicRegistry(
            new DrizzlePublishedPublicEconomicBindingReader(f.database.db),
          ),
          access: new ReadPublicEconomicAccess(deps.unitOfWork),
        }
        const rows = await memo('api', async () => {
          const response = await callRoute(
            createPublicEconomicBootstrapRoutes(capture).prepare,
            f.request(`${base}/public-economic-references/prepare`, 'POST', { dataMode: 'demo' }),
            { organizationId: input.organizationId },
          )
          if (response.status !== 201) throw new Error('공개 자료 준비: ' + response.status)
          return [
            ...(await seedPresentationApiCases(tca, publicDeps, evidence, capture, input)),
            await seedPresentationGpuCase(tca, publicDeps, evidence, capture, input),
          ]
        })
        return rows.map((r) =>
          binding(
            r.catalogKey,
            'decision',
            r.draft.decisionCase.id,
            r.draft.revision.id,
            [
              read(
                'workflow',
                '대안 비교',
                `/views/decision-cases/${r.draft.decisionCase.id}?evaluationRunId=${r.evaluation.id}`,
              ),
              ...r.variants.map((v, i) => tcaRead('cost-' + i, v.tca.evaluation)),
            ],
            {
              period: r.draft.revision.period,
              workspace: {
                caseId: r.draft.decisionCase.id,
                evaluationRunId: r.evaluation.id,
                fingerprint: r.evaluation.document.fingerprint,
              },
            },
          ),
        )
      },
    },
    {
      id: 'b',
      execute: async () => {
        const uow = new DrizzleEnterpriseOperatingUnitOfWork(f.database.db)
        const rows = await memo('operations', () =>
          seedPresentationOperatingCases(
            {
              ...deps,
              unitOfWork: uow,
              idempotency: { ...deps.idempotency, unitOfWork: uow },
              audit: recordOperatingAudit,
            },
            input,
          ),
        )
        return rows.map((r) =>
          binding(
            r.catalogKey,
            'service',
            r.serviceId,
            input.services.find((s) => s.entityId === r.serviceId)!.revisionId,
            [
              read(
                'model',
                '운영 모델',
                `/operating-models/${r.model.identity.id}?revisionId=${r.model.revision.id}`,
              ),
              read(
                'demand',
                '수요 정책',
                `/demand-policies/${r.demand.identity.id}?revisionId=${r.demand.revision.id}`,
              ),
              ...(r.baseline
                ? [
                    read(
                      'baseline',
                      '기준 운영 모델',
                      `/operating-models/${r.baseline.model.identity.id}?revisionId=${r.baseline.model.revision.id}`,
                    ),
                  ]
                : []),
              ...(r.redeployment
                ? [
                    read(
                      'redeployment',
                      '인력 재배치',
                      `/redeployment-plans/${r.redeployment.identity.id}?revisionId=${r.redeployment.revision.id}`,
                    ),
                  ]
                : []),
            ],
            { period: r.period },
          ),
        )
      },
    },
    {
      id: 'c',
      execute: async () => {
        const rows = await memo('costs', async () =>
          seedPresentationCostCases(tca, evidence, await fixedFx(), {
            ...input,
            resources: await resources(),
            contracts: await contracts(),
          }),
        )
        return createPresentationCostBindings(input, rows).map((b) => ({
          ...b,
          reads: rows
            .find((r) => r.catalogKey === b.catalogKey)!
            .evaluations.map((r) => tcaRead(r.key, r.evaluation)),
        }))
      },
    },
    {
      id: 'd',
      execute: async () =>
        (await resources()).map((r) =>
          binding(r.catalogKey, 'resource', r.pool.identity.id, r.pool.revision.id, [
            read(
              'pool',
              '자원 풀',
              `/resource-pools/${r.pool.identity.id}?revisionId=${r.pool.revision.id}`,
            ),
            ...r.allocations.map((a, i) =>
              read(
                'allocation-' + i,
                '서비스 배분',
                `/resource-allocation-revisions/${a.revision.id}`,
              ),
            ),
            ...r.usages.map((u, i) =>
              read('usage-' + i, '관측 사용량', `/resource-usage-revisions/${u.id}`),
            ),
          ]),
        ),
    },
    {
      id: 'e',
      execute: async () => {
        const rows = await analysis()
        const fx = await memo('contract-fx', async () =>
          seedPresentationContractFxCase(tca, evidence, await fixedFx(), {
            ...input,
            contracts: await contracts(),
          }),
        )
        const renewal = await memo('renewal', () =>
          seedPresentationRenewalCase(deps, obs, evidence, { ...input, contracts: rows }),
        )
        const transition = await memo('transition', () =>
          seedPresentationTransitionCase(tca, evidence, { ...input, contracts: rows }),
        )
        return rows.map((r) =>
          binding(
            r.catalogKey,
            'contract',
            r.contracts[0]!.identity.id,
            r.contracts[0]!.revision.id,
            [
              ...r.contracts.map((c, i) =>
                read(
                  'contract-' + i,
                  '계약 조건',
                  `/commercial-contracts/${c.identity.id}?revisionId=${c.revision.id}`,
                ),
              ),
              ...r.previews.map((p, i): PresentationReadPlan => ({
                key: 'transition-' + i,
                title: '전환 의무 비교',
                path: `${base}/contract-transition-previews`,
                method: 'POST',
                body: p.request,
                view: 'records',
              })),
              ...(r.prepayments ?? []).map((p, i): PresentationReadPlan => ({
                key: 'prepayment-' + i,
                title: '선급금 인식',
                path: `${base}/contract-prepayment-previews`,
                method: 'POST',
                body: p.request,
                view: 'records',
              })),
              ...(r.catalogKey === 'CS-E05'
                ? fx.evaluations.map((v, i) => tcaRead('fx-' + i, v.evaluation))
                : []),
              ...(r.catalogKey === 'CS-E03'
                ? [
                    read(
                      'transition-result',
                      '전환 지급 계획',
                      `/decision-cases/${transition.draft.decisionCase.id}?revisionId=${transition.draft.revision.id}`,
                    ),
                    {
                      key: 'remaining-obligations',
                      title: '잔여 의무를 포함한 전환 검토',
                      path: `${base}/contract-transition-previews`,
                      method: 'POST' as const,
                      body: transition.obligations.request,
                      view: 'records' as const,
                    },
                  ]
                : []),
              ...(r.catalogKey === 'CS-E06'
                ? renewal.variants.map((v, i) =>
                    read(
                      'renewal-' + i,
                      '갱신 검토',
                      `/decision-cases/${v.caseId}?revisionId=${v.revisionId}`,
                    ),
                  )
                : []),
            ],
          ),
        )
      },
    },
    {
      id: 'f',
      execute: async () =>
        (
          await memo('portfolio', async () =>
            seedPresentationPortfolioCases(deps, evidence, {
              ...input,
              resources: await resources(),
            }),
          )
        ).map((r) =>
          binding(r.catalogKey, 'portfolio', r.portfolio.identity.id, r.portfolio.revision.id, [
            {
              ...read(
                'portfolio',
                '포트폴리오 제약 비교',
                `/portfolios/${r.portfolio.identity.id}/evaluations/${r.evaluation.id}?fingerprint=${r.evaluation.document.fingerprint}`,
                'portfolio',
              ),
              report: {
                path: `${base}/portfolios/${r.portfolio.identity.id}/evaluations/${r.evaluation.id}/export`,
                body: {
                  dataMode: 'demo',
                  fingerprint: r.evaluation.document.fingerprint,
                  format: 'csv',
                },
              },
            },
            ...(r.cashFlow?.requests ?? []).map((body, i): PresentationReadPlan => ({
              key: 'cash-flow-' + i,
              title: i ? '할인율을 적용한 현금 흐름' : '할인율 미확인 현금 흐름',
              path: `${base}/investment-cash-flow-previews`,
              method: 'POST',
              body,
              view: 'records',
            })),
          ]),
        ),
    },
    {
      id: 'g',
      execute: async () => {
        const feed = createPresentationCoverageFeed(input)
        const followup = createPresentationFollowupDependencies(f.database.db, deps, obs, feed)
        const rows = await memo('actuals', async () =>
          seedPresentationMonthlyComparisons(deps, followup, evidence, feed, {
            ...input,
            monthly: await monthly(),
          }),
        )
        const bundle = await createPresentationBillingInputs(deps.hasher, input)
        const bill = await memo('billing', () =>
          seedPresentationBillingCase(
            tca,
            createPresentationBillingDependencies(f.database.db, tca, bundle.fixtureReader),
            f.platformDeps,
            evidence,
            { ...input, bundle },
          ),
        )
        const months = await monthly()
        return [
          ...rows.map((r) => ({
            ...decisionBinding(r),
            period: months.find(
              (m) =>
                m.serviceKey === dataset.cases.find((c) => c.key === r.catalogKey)!.serviceKey &&
                m.month === (['CS-G04', 'CS-G05'].includes(r.catalogKey) ? '2026-08' : '2026-09'),
            )!.outcome.period,
            reads: r.comparisons.map((c, i) =>
              read(
                'comparison-' + i,
                '계획·관측 비교',
                `/decision-cases/${r.caseId}/followup-comparisons/${c.id}`,
              ),
            ),
          })),
          {
            ...decisionBinding(bill),
            period: bundle.period,
            reads: [
              read(
                'billing',
                '선택한 청구 표현',
                `/decision-cases/${bill.caseId}?revisionId=${bill.revisionId}`,
              ),
              read(
                'ledger',
                '청구 원장',
                `/tca-ledgers/${bill.actualLedger.ledgerId}?revisionId=${bill.actualLedger.revision.id}`,
              ),
              read(
                'comparison',
                '계획·청구 비교',
                `/billing-scope-comparisons?mappingRevisionId=${bill.mapping.revision.id}&join=cost_only`,
              ),
              read(
                'mapping',
                '원천 표현 선택',
                `/billing-scope-mappings/${bill.mapping.mappingId}?revisionId=${bill.mapping.revision.id}`,
              ),
            ],
          },
        ]
      },
    },
    {
      id: 'h',
      execute: async () =>
        (
          await memo('quality', async () =>
            seedPresentationQualityCases(deps, obs, evidence, {
              ...input,
              monthly: await monthly(),
            }),
          )
        ).map((r) =>
          binding(
            r.catalogKey,
            'measurement',
            r.datasets[0]!.revision.entityId,
            r.datasets[0]!.revision.id,
            [
              ...r.datasets.map((d, i) =>
                read('dataset-' + i, '품질·공수 측정', `/measurement-datasets/${d.revision.id}`),
              ),
              ...(r.economic
                ? [
                    read(
                      'economics',
                      '품질 반영 경제성',
                      `/observations/economic_evaluation/${r.economic.revision.entityId}?revisionId=${r.economic.revision.id}`,
                    ),
                  ]
                : []),
            ],
            { period: r.datasets[0]!.revision.period },
          ),
        ),
    },
    {
      id: 'i',
      execute: async () =>
        (
          await memo('commercial', () =>
            seedPresentationCommercialCases(deps, obs, evidence, input),
          )
        ).map((r) =>
          binding(r.catalogKey, 'commercial_plan', r.plan.revision.entityId, r.plan.revision.id, [
            read('plan', '상품 단위 경제성', `/commercial-plans/${r.plan.revision.id}/preview`),
            read(
              'inputs',
              '상품 입력 조건',
              `/observations/commercial_plan/${r.plan.revision.entityId}?revisionId=${r.plan.revision.id}`,
            ),
            ...(r.revenues ?? []).map((v, i) =>
              read(
                'observed-' + i,
                '계획·매출 비교',
                `/commercial-plans/${r.plan.revision.id}/preview?revenueRevisionId=${v.revision.id}&recognitionPolicy=service_period`,
              ),
            ),
            ...(r.revenues ?? []).map((v, i) =>
              read(
                'revenue-' + i,
                '매출 관측',
                `/observations/revenue_dataset/${v.revision.entityId}?revisionId=${v.revision.id}`,
              ),
            ),
          ]),
        ),
    },
    {
      id: 'j',
      execute: async () =>
        (
          await memo('reviews', async () =>
            seedPresentationReviewCases(deps, obs, evidence, tca, f.platformDeps, {
              ...input,
              monthly: await monthly(),
            }),
          )
        ).map((r) => ({
          ...decisionBinding(r),
          reads: [
            ...decisionBinding(r).reads!,
            read('reviews', '검토 요청', `/decision-cases/${r.caseId}/review-requests`),
            ...(r.selection
              ? [
                  read(
                    'selection',
                    '선택 기록',
                    `/decision-cases/${r.caseId}/decisions/${r.selection.id}`,
                  ),
                ]
              : []),
            ...(r.investment
              ? [
                  read(
                    'authorization',
                    '투자 한도',
                    `/portfolios/${r.investment.portfolio.identity.id}/authorizations`,
                  ),
                  read(
                    'budget',
                    '예산 연결',
                    `/portfolios/${r.investment.portfolio.identity.id}/budget-links`,
                  ),
                  read(
                    'portfolio',
                    '투자 판단',
                    `/portfolios/${r.investment.portfolio.identity.id}/evaluations/${r.investment.evaluation.id}?fingerprint=${r.investment.evaluation.document.fingerprint}`,
                    'portfolio',
                  ),
                ]
              : []),
            ...(r.execution
              ? [
                  read(
                    'execution',
                    '실행 계획',
                    `/decision-cases/${r.caseId}/execution-plans/${r.execution.planId}`,
                  ),
                ]
              : []),
            ...(r.restricted
              ? [
                  {
                    ...read(
                      'restricted',
                      '권한 철회 원문',
                      `/decision-cases/${r.restricted.caseId}`,
                    ),
                    expectedStatus: 403 as const,
                  },
                ]
              : []),
          ],
        })),
    },
  ]
  const verify = async (b: PresentationCaseBinding) => {
    if (!b.reads?.length) throw new Error('화면 조회 연결이 없습니다: ' + b.catalogKey)
    b.reads.forEach((r) => assertPresentationReadPlan(input.organizationId, r))
    await targets.read(
      {
        actor: await deps.currentActor.current(),
        requestId: deps.requestId(),
        now: deps.requestNow?.() ?? new Date(),
      },
      { organizationId: input.organizationId, dataMode: 'demo' },
      b.target,
    )
  }
  const saved = options.readCompleted ? await catalog.get(input) : null
  let result
  if (saved?.state === 'ready') {
    const sort = (pins: typeof input.services) =>
      [...pins].sort((a, b) => a.key.localeCompare(b.key))
    if (
      canonicalJson(sort(saved.services)) !== canonicalJson(sort(input.services)) ||
      saved.bindings.length !== dataset.cases.length ||
      new Set(saved.bindings.map((b) => b.catalogKey)).size !== dataset.cases.length ||
      dataset.cases.some((c) => !saved.bindings.some((b) => b.catalogKey === c.key))
    )
      throw new Error('저장한 완료 자료의 업무·사례 참조가 다릅니다.')
    // 완료 자료는 현재 권리로 다시 읽습니다. 코드 지문이 다른 seed를 재실행하지 않습니다.
    for (const binding of saved.bindings) await verify(binding)
    progress('read-completed-receipt-without-reseeding')
    result = { receipt: saved }
  } else
    result = await preparePresentationSeed(
      {
        catalog,
        now: () => evidence.clock.now(),
        verify,
      },
      input,
      families.map((family) => ({
        id: family.id,
        inputHash: hash,
        caseKeys: dataset.cases
          .filter((r) => r.family.toLowerCase() === family.id)
          .map((r) => r.key),
        execute: async () => {
          progress('family-' + family.id)
          return family.execute()
        },
      })),
    )
  return {
    ...f,
    deps,
    observationDeps: obs,
    tcaDeps: tca,
    catalog,
    targets,
    receipt: result.receipt,
    createApiEdit,
  }
}
