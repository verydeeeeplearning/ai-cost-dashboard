import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createChangeSetFixture, PUBLISHER } from '../test/support/change-set-fixture'
import { USER_ID } from '../test/support/platform-db'
import { RegisteredSourceConnectors } from '../src/infrastructure/ingestion/registered-source-connectors'
import { ExecuteSourceRun } from '../src/application/platform/use-cases/ingestion/execute-source-run'
import { CreateIngestionRun } from '../src/application/platform/use-cases/ingestion/ingestion-runs'
import { RunReferenceDataPipeline } from '../src/application/reference-data/run-reference-data-pipeline'
import { ReviewInitialFxRun } from '../src/application/reference-data/review-initial-fx-run'
import { PublishDataManifest } from '../src/application/reference-data/publish-data-manifest'
import { ReadReferenceManifest } from '../src/application/reference-data/read-reference-manifest'
import { DbPipelineStateStore } from '../src/infrastructure/db/repositories/pipeline-state-store'
import { DbPublishedManifestStore } from '../src/infrastructure/db/repositories/published-manifest-store'
import { DbPublicManifestAssets } from '../src/infrastructure/db/repositories/public-manifest-assets'
import { DbEvidenceStore } from '../src/infrastructure/db/repositories/db-evidence-store'
import {
  DocumentReleaseCompiler,
  EngineImpactEstimator,
} from '../src/infrastructure/publication/release-compiler'
import { DbReleaseDocumentSource } from '../src/infrastructure/db/repositories/release-document-source'
import { NodeSha256Hasher } from '../src/infrastructure/hashing/node-sha256-hasher'
import { SystemClock } from '../src/infrastructure/system/system-services'
import { createContainer } from '../src/infrastructure/config/container'
import { valueOrThrow } from '../src/application/errors'
import { CreateChangeSet } from '../src/application/platform/use-cases/publication/create-change-set'
import { ValidateChangeSet } from '../src/application/platform/use-cases/publication/validate-change-set'
import { SubmitChangeSet } from '../src/application/platform/use-cases/publication/submit-change-set'
import { ApproveChangeSet } from '../src/application/platform/use-cases/publication/approve-change-set'
import { PublishCatalogRelease } from '../src/application/platform/use-cases/publication/publish-catalog-release'
import { warningKeyOf } from '../src/domain/platform/publication/change-set'
import { readFile } from 'node:fs/promises'

const verificationId = randomUUID()
const directory = join('output/reference-data-pipeline-20261015/live', verificationId)
await mkdir(directory, { recursive: true })
const fixture = await createChangeSetFixture()
const now = new Date()
const context = { actor: PUBLISHER, requestId: verificationId, now }
const clock = new SystemClock()
const deps = { ...fixture.deps(), hasher: new NodeSha256Hasher(), clock }
const store = new DbPipelineStateStore(fixture.database.db)
const manifests = new DbPublishedManifestStore(fixture.database.db)
let result: Record<string, unknown> = {
  verificationId,
  boundary:
    'real-public-ecb-fetch-local-memory-pglite-synthetic-catalog-and-identity-no-production-writes',
  startedAt: now.toISOString(),
}
const step = async (stage: string, data: Record<string, unknown> = {}) => {
  result = { ...result, ...data, stage }
  await writeFile(join(directory, 'progress.json'), JSON.stringify(result, null, 2))
}
try {
  await step('policy')
  await fixture.database.client.query(
    "insert into platform_roles(user_id,role,source) values($1,'price_publisher','environment') on conflict do nothing",
    [USER_ID],
  )
  const documentSource = new DbReleaseDocumentSource(fixture.database.db)
  const publishing = {
    ...deps,
    compiler: new DocumentReleaseCompiler(documentSource),
    estimator: new EngineImpactEstimator(documentSource, deps.hasher),
    requireSeparateApprover: false,
  }
  const draft = await new CreateChangeSet(deps).execute(context, {
    scope: { kind: 'public' },
    baseReleaseId: '2026-06-workbook',
    changes: [fixture.candidateInput(0)],
  })
  const validator = new ValidateChangeSet(publishing)
  const validated = await validator.execute(
    context,
    await validator.prepare(context, {
      changeSetId: draft.id,
      expectedRevisionId: draft.revision.id,
    }),
  )
  const command = { changeSetId: draft.id, expectedRevisionId: validated.revision.id }
  await new SubmitChangeSet(deps).execute(context, command)
  await new ApproveChangeSet(publishing).execute(context, {
    ...command,
    contentHash: validated.revision.contentHash,
    validationHash: validated.revision.validation!.validationHash,
    acknowledgedWarnings: validated.revision.validation!.issues.map(warningKeyOf),
  })
  const publisher = new PublishCatalogRelease(publishing)
  const baseline = await publisher.execute(
    context,
    await publisher.prepare(context, { ...command, expectedCurrentReleaseId: '2026-06-workbook' }),
  )
  await step('synthetic_catalog_published', { syntheticCatalogReleaseId: baseline.releaseId })
  const rights = {
    store: true,
    publish: true,
    redistribute: true,
    offline: true,
    requiresCurrentCheck: false,
    evidence: 'https://www.ecb.europa.eu/services/using-our-site/disclaimer/html/index.en.html',
    checkedAt: now.toISOString(),
    validUntil: null,
  }
  const policy = {
    sourceKey: 'frankfurter-ecb-rates',
    researchGroupId: 'F04',
    kind: 'fx' as const,
    intervalDays: 1,
    nextReleaseAt: null,
    extraction: 'connector' as const,
    autoPublish: true,
    rights,
    fields: ['base', 'quote', 'date', 'rate', 'providers=ECB'],
    consumers: ['calculator'],
    holdReason: null,
  }
  await store.savePolicy(policy, USER_ID, now)
  await store.savePolicy(
    {
      ...policy,
      sourceKey: 'catalog:seed',
      kind: 'catalog',
      rights: { ...rights, evidence: 'fixture:existing-bundled-catalog-for-local-verification' },
    },
    USER_ID,
    now,
  )
  await store.savePolicy(
    {
      ...policy,
      sourceKey: 'manual_upload',
      kind: 'catalog',
      rights: {
        ...rights,
        evidence: 'fixture:synthetic-catalog-publication-for-local-verification',
      },
    },
    USER_ID,
    now,
  )
  await step('source')
  const sourceId = randomUUID()
  await fixture.database.client.query(
    "insert into catalog_sources(id,kind,scope_key,connector_type,parser_version,enabled,auto_publish,freshness_hours) values($1,'fx','public','frankfurter-ecb-rates','frankfurter-ecb/1',true,true,24)",
    [sourceId],
  )
  const replayPath = process.argv[process.argv.indexOf('--replay') + 1]
  const replay = process.argv.includes('--replay') && replayPath ? await readFile(replayPath) : null
  if (replay)
    await step('replay_source_selected', {
      boundary:
        'replay-of-preserved-real-public-response-local-pglite-synthetic-catalog-and-identity',
      replayPath,
    })
  const connectors = new RegisteredSourceConnectors(
    replay
      ? {
          fetch: async () =>
            new Response(replay.toString('utf8'), {
              headers: { 'Content-Type': 'application/json' },
            }),
        }
      : {},
  )
  const executor = new ExecuteSourceRun({ ...deps, connectors })
  const created = await new CreateIngestionRun({ ...deps, connectors, executor }).execute(context, {
    sourceId,
    slot: verificationId,
    trigger: 'manual',
  })
  await step('collection', { runId: created.runId })
  const collected = await executor.execute(context, created.runId)
  const captured = await fixture
    .deps()
    .unitOfWork.run((tx) => tx.ingestion.listEvidence(created.runId))
  for (const row of captured) {
    const file = await new DbEvidenceStore(fixture.database.db).readFile(row.id, [
      { kind: 'public' },
    ])
    if (file) await writeFile(join(directory, `${row.id}.json`), file.bytes, { flag: 'wx' })
  }
  await step('validation', { collected, evidence: captured })
  const source = new DbReleaseDocumentSource(fixture.database.db)
  const publishManifest = () =>
    new PublishDataManifest({
      ...deps,
      store: manifests,
      reader: new DbPublicManifestAssets(fixture.database.db),
    }).execute()
  const pipeline = new RunReferenceDataPipeline({
    ...deps,
    compiler: new DocumentReleaseCompiler(source),
    estimator: new EngineImpactEstimator(source, deps.hasher),
    requireSeparateApprover: false,
    publishManifest,
  })
  await pipeline.advance(context, created.runId)
  const beforeReview = await store.find(created.runId)
  await step('initial_review', { beforeReview })
  if (collected.status !== 'completed' || beforeReview?.reason !== 'INITIAL_FX_REVIEW_REQUIRED')
    throw new Error('LIVE_COLLECTION_OR_HOLD_FAILED')
  const reviewer = new ReviewInitialFxRun(deps)
  const preview = await reviewer.preview(context, created.runId)
  if (
    preview.observations.length !== collected.recordCount ||
    preview.digest !== (await reviewer.digest(created.runId))
  )
    throw new Error('INITIAL_REVIEW_PREVIEW_MISMATCH')
  await reviewer.execute(
    { ...context, now: new Date(clock.now()) },
    {
      runId: created.runId,
      expectedDigest: preview.digest,
      reason:
        '격리 시험용 게시자가 ECB 방향·제공자·영업일·원문을 확인한 초기 표본입니다. 운영 승인이 아닙니다.',
    },
  )
  await step('publication')
  await pipeline.advance(context, created.runId)
  await step('read_and_calculate', { execution: await store.find(created.runId) })
  const read = await new ReadReferenceManifest(manifests, clock).execute()
  const services = createContainer({
    catalogMode: 'http',
    useReferencePipeline: true,
    fetchJson: async (path) => {
      if (path === '/api/reference-data/current') return { status: 200, body: read }
      if (path === `/api/reference-data/snapshots/${read.manifest?.snapshotId}`)
        return {
          status: 200,
          body: await new ReadReferenceManifest(manifests, clock).execute(
            read.manifest!.snapshotId,
          ),
        }
      return { status: 404, body: null }
    },
  })
  const draftInput = valueOrThrow(await services.createDefaultScenario.execute())
  const fixedRate = (await services.exchangeRates!.list())[0]!
  const input = {
    ...draftInput,
    displayCurrency: 'KRW',
    references: {
      ...draftInput.references!,
      exchangeRateRevisionId: fixedRate.revisionId,
      exchangeRate: { rate: fixedRate.rate, asOf: fixedRate.asOf, provider: 'ECB' as const },
    },
  }
  await step('calculation', { input })
  const calculation = valueOrThrow(await services.calculateScenario.execute(input))
  const execution = await store.find(created.runId)
  const fx = read.manifest?.assets.find((asset) => asset.kind === 'fx')
  if (
    execution?.status !== 'completed' ||
    input.references?.exchangeRateRevisionId !== fx?.revisionId
  )
    throw new Error('LIVE_PIN_MISMATCH')
  const evidence = await fixture
    .deps()
    .unitOfWork.run((tx) => tx.ingestion.listEvidence(created.runId))
  for (const row of evidence) {
    const file = await new DbEvidenceStore(fixture.database.db).readFile(row.id, [
      { kind: 'public' },
    ])
    if (!file) throw new Error('LIVE_EVIDENCE_MISSING')
    if (!captured.some((capturedRow) => capturedRow.id === row.id))
      await writeFile(join(directory, `${row.id}.json`), file.bytes, { flag: 'wx' })
  }
  const preserved = await new DbEvidenceStore(fixture.database.db).readFile(evidence[0]!.id, [
    { kind: 'public' },
  ])
  if (!preserved) throw new Error('REPLAY_EVIDENCE_MISSING')
  const variants: unknown[] = []
  for (const kind of ['unchanged', 'historical_correction'] as const) {
    const value = JSON.parse(new TextDecoder().decode(preserved.bytes)) as { rate: number }[]
    if (kind === 'historical_correction') value[0]!.rate += 1
    const bytes =
      kind === 'unchanged' ? preserved.bytes : new TextEncoder().encode(JSON.stringify(value))
    const replayConnectors = new RegisteredSourceConnectors({
      fetch: async () =>
        new Response(new TextDecoder().decode(bytes), {
          headers: { 'Content-Type': 'application/json' },
        }),
    })
    const replayExecutor = new ExecuteSourceRun({ ...deps, connectors: replayConnectors })
    const replayContext = { ...context, now: new Date(clock.now()) }
    const repeat = await new CreateIngestionRun({
      ...deps,
      connectors: replayConnectors,
      executor: replayExecutor,
    }).execute(replayContext, { sourceId, slot: `${verificationId}-${kind}`, trigger: 'manual' })
    await replayExecutor.execute(replayContext, repeat.runId)
    await pipeline.advance(replayContext, repeat.runId)
    const state = await store.find(repeat.runId)
    if (
      kind === 'unchanged' &&
      (state?.status !== 'completed' ||
        (await manifests.current())?.snapshotId !== read.manifest?.snapshotId)
    )
      throw new Error('UNCHANGED_REPLAY_FAILED')
    if (
      kind === 'historical_correction' &&
      state?.reason !== 'HISTORICAL_CORRECTION_REVIEW_REQUIRED'
    )
      throw new Error('CORRECTION_REPLAY_FAILED')
    variants.push({
      kind,
      runId: repeat.runId,
      state,
      boundary: 'replayed-bytes-no-provider-fetch',
    })
  }
  result = {
    ...result,
    status: 'passed',
    runId: created.runId,
    collected,
    beforeReview,
    execution,
    fx,
    input,
    calculation,
    evidence,
    replayVariants: variants,
    events: (
      await fixture.database.client.query(
        'select code,details,created_at from reference_pipeline_events where run_id=$1 order by created_at,id',
        [created.runId],
      )
    ).rows,
    attribution:
      'ECB reference data via Frankfurter; USD/KRW cross rates; ECB is the source. ECB data are freely available from its website. This is a local pipeline verification, not a payment or customer rate.',
  }
} catch (error) {
  const failure = error as {
    name?: string
    code?: string
    cause?: { name?: string; code?: string }
  }
  result = {
    ...result,
    status: 'failed',
    errorName: failure.name,
    errorCode:
      failure.code ??
      (error instanceof Error && /^[A-Z_]+$/.test(error.message)
        ? error.message
        : 'LIVE_VERIFICATION_FAILED'),
    causeCode: failure.cause?.code,
    causeName: failure.cause?.name,
    issues: (error as { issues?: unknown }).issues,
  }
  process.exitCode = 1
} finally {
  await fixture.database.close()
  await writeFile(
    join(directory, 'result.json'),
    JSON.stringify(
      { ...result, finishedAt: new Date().toISOString(), databaseClosed: true },
      null,
      2,
    ),
    { flag: 'wx' },
  )
  console.log(
    JSON.stringify({
      event: 'reference_pipeline_live_verification',
      verificationId,
      status: result.status,
      evidence: join(directory, 'result.json'),
    }),
  )
}
