import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { priceChangeValueOf } from '@/domain/platform/publication/price-changes'
import { priceRevisionInput } from '../../support/price-revision'
import type { ChangeInput, ChangeSetDto } from '@/application/platform/dtos/change-sets'
import type {
  CatalogTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import { ApproveChangeSet } from '@/application/platform/use-cases/publication/approve-change-set'
import { CreateChangeSet } from '@/application/platform/use-cases/publication/create-change-set'
import { PublishCatalogRelease } from '@/application/platform/use-cases/publication/publish-catalog-release'
import { SubmitChangeSet } from '@/application/platform/use-cases/publication/submit-change-set'
import { ValidateChangeSet } from '@/application/platform/use-cases/publication/validate-change-set'
import { WithdrawCatalogRelease } from '@/application/platform/use-cases/publication/withdraw-catalog-release'
import type { Actor } from '@/domain/platform/access/authorize'
import { warningKeyOf } from '@/domain/platform/publication/change-set'
import { DbCatalogPublicationRepository } from '@/infrastructure/db/repositories/db-catalog-publication-repository'
import { DbReferenceDataRepository } from '@/infrastructure/db/repositories/db-reference-data-repository'
import { HttpReferenceData } from '@/infrastructure/reference-data/http-reference-data'
import { CreateProject } from '@/application/platform/use-cases/projects/create-project'
import { CreateScenario } from '@/application/platform/use-cases/scenarios/create-scenario'
import { RunCalculation } from '@/application/platform/use-cases/calculations/run-calculation'
import { GetStoredReport } from '@/application/platform/use-cases/calculations/get-stored-report'
import { ExportStoredRun } from '@/application/platform/use-cases/calculations/export-stored-run'
import { ApproveBudgetBaseline } from '@/application/platform/use-cases/budgets/approve-budget-baseline'
import { CsvResultExporter } from '@/infrastructure/export/csv-result-exporter'
import { JsonResultExporter } from '@/infrastructure/export/json-result-exporter'
import { RevisionWriter } from '@/application/platform/revision-writer'
import { ScenarioInputParserAdapter } from '@/infrastructure/parsers/scenario-input-parser'
import { DrizzleRunRepository } from '@/infrastructure/db/repositories/run-repository'
import { BuildReport } from '@/application/use-cases/build-report'
import { toResultDocument } from '@/application/mappers/result-document'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { valueOrThrow } from '@/application/errors'
import { PARITY_SCENARIOS } from '../../support/scenarios'
import { DbReleaseDocumentSource } from '@/infrastructure/db/repositories/release-document-source'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import {
  DocumentReleaseCompiler,
  EngineImpactEstimator,
} from '@/infrastructure/publication/release-compiler'
import {
  changeSetContext,
  createChangeSetFixture,
  EDITOR,
  PUBLISHER,
  type ChangeSetFixture,
} from '../../support/change-set-fixture'
import { SECOND_USER_ID, USER_ID } from '../../support/platform-db'

const BASE = '2026-06-workbook'
const SECOND_PUBLISHER: Actor = { ...EDITOR, platformRoles: ['price_publisher'] }

describe('가격 발행과 철회(UC11~UC12)', () => {
  let fixture: ChangeSetFixture

  beforeEach(async () => {
    fixture = await createChangeSetFixture()
    await fixture.database.client.query(
      `insert into platform_roles (user_id,role,source) values ($1,'price_publisher','environment'),($2,'price_publisher','environment')`,
      [USER_ID, SECOND_USER_ID],
    )
  })
  afterEach(async () => fixture.database.close())

  const compilerDeps = () => {
    const source = new DbReleaseDocumentSource(fixture.database.db)
    return {
      compiler: new DocumentReleaseCompiler(source),
      estimator: new EngineImpactEstimator(source, new Sha256Hasher()),
    }
  }
  /** 후보로 변경 세트를 만들고, 검증·검토 요청·승인까지 마친다. */
  async function approvedChangeSet(
    changes: readonly ChangeInput[] = [fixture.candidateInput(0), fixture.candidateInput(1)],
    approver: Actor = PUBLISHER,
    baseReleaseId = BASE,
  ): Promise<ChangeSetDto> {
    const created = await new CreateChangeSet(fixture.deps()).execute(changeSetContext(), {
      scope: { kind: 'public' },
      baseReleaseId,
      note: '9월 공식 가격',
      changes,
    })
    const validator = new ValidateChangeSet({ ...fixture.deps(), ...compilerDeps() })
    const validated = await validator.execute(
      changeSetContext(),
      await validator.prepare(changeSetContext(), {
        changeSetId: created.id,
        expectedRevisionId: created.revision.id,
      }),
    )
    expect(validated.revision.validation!.blockingCount).toBe(0)
    const submitted = await new SubmitChangeSet(fixture.deps()).execute(changeSetContext(), {
      changeSetId: created.id,
      expectedRevisionId: validated.revision.id,
    })
    return new ApproveChangeSet({ ...fixture.deps(), requireSeparateApprover: false }).execute(
      changeSetContext(approver),
      {
        changeSetId: submitted.id,
        expectedRevisionId: submitted.revision.id,
        contentHash: submitted.revision.contentHash,
        validationHash: submitted.revision.validation!.validationHash,
        acknowledgedWarnings: submitted.revision.validation!.issues.map(warningKeyOf),
      },
    )
  }
  const publisher = (unitOfWork?: UnitOfWork<CatalogTransactionalPorts>) =>
    new PublishCatalogRelease({
      ...fixture.deps(),
      ...(unitOfWork ? { unitOfWork } : {}),
      compiler: compilerDeps().compiler,
    })
  async function publish(
    approved: ChangeSetDto,
    expectedCurrentReleaseId: string | null = BASE,
    actor: Actor = PUBLISHER,
    unitOfWork?: UnitOfWork<CatalogTransactionalPorts>,
  ) {
    const request = {
      changeSetId: approved.id,
      expectedRevisionId: approved.revision.id,
      expectedCurrentReleaseId,
    }
    const prepared = await publisher(unitOfWork).prepare(changeSetContext(actor), request)
    return publisher(unitOfWork).execute(changeSetContext(actor), prepared)
  }
  const head = async () =>
    (
      await fixture.database.client.query<{ current_release_id: string; generation: number }>(
        "select current_release_id, generation from catalog_release_heads where scope_key='public'",
      )
    ).rows[0]!
  const count = async (table: string) =>
    (
      await fixture.database.client.query<{ count: number }>(
        `select count(*)::int as count from ${table}`,
      )
    ).rows[0]!.count

  async function modelChanges(): Promise<readonly ChangeInput[]> {
    const candidateId = randomUUID()
    const model = {
      id: 'new-model',
      name: 'New Model',
      company: 'Lab',
      qualityTier: 'balanced' as const,
      weights: 'closed' as const,
      sourceRef: 'upload:prices.csv',
    }
    await fixture.database.client.query(
      `insert into staged_records (id,source_id,run_id,evidence_id,scope_key,kind,logical_key,content_hash,payload,issues,row_location)
      select $1,source_id,run_id,evidence_id,scope_key,'model','model:new-model',$2,$3::jsonb,'[]'::jsonb,'model:new-model' from staged_records where id=$4`,
      [candidateId, 'e'.repeat(64), JSON.stringify(model), fixture.candidates[0]!.id],
    )
    const override = (dimension: 'input_token' | 'output_token') => {
      const { evidenceIds, ...value } = priceChangeValueOf(
        priceRevisionInput({
          modelId: 'new-model',
          optionId: 'new-api',
          provider: 'Lab',
          dimension,
          rate: dimension === 'input_token' ? '1' : '4',
        }),
      )
      expect(evidenceIds.length).toBeGreaterThan(0)
      return value
    }
    return [
      {
        kind: 'upsert_model',
        candidateId,
        model,
        providerMappings: [
          {
            candidateId: fixture.candidates[0]!.id,
            providerModelId: 'gpt-5-4',
            channel: 'native_api',
            region: null,
          },
        ],
      },
      {
        kind: 'upsert_api_option',
        candidateId: fixture.candidates[0]!.id,
        option: {
          id: 'new-api',
          name: 'New Model API',
          modelId: 'new-model',
          provider: 'Lab',
          channel: 'native_api',
          region: null,
        },
      },
      {
        kind: 'candidate',
        candidateId: fixture.candidates[0]!.id,
        override: override('input_token'),
        reason: '모델 입력 가격을 검토했다',
      },
      {
        kind: 'candidate',
        candidateId: fixture.candidates[1]!.id,
        override: override('output_token'),
        reason: '모델 출력 가격을 검토했다',
      },
    ]
  }

  it('모델·대응·공급 대안·가격을 하나의 형식 2 manifest로 발행하고 정확한 개정으로 재조회한다', async () => {
    const approved = await approvedChangeSet(await modelChanges())
    const result = await publish(approved)
    const data = await new DbCatalogPublicationRepository(fixture.database.db).readData(
      result.releaseId,
    )
    expect(data.modelCatalogDocument).toMatchObject({
      schemaVersion: 3,
      models: expect.arrayContaining([expect.objectContaining({ id: 'new-model' })]),
    })
    expect(data.releaseDocument).toMatchObject({
      deploymentOptions: expect.arrayContaining([
        expect.objectContaining({ id: 'new-api', model: 'New Model' }),
      ]),
    })
    expect(data.manifest).toMatchObject({
      schemaVersion: 2,
      modelRevisionIds: [expect.any(String)],
      modelAliasIds: [expect.any(String)],
    })
    expect(await count('model_aliases')).toBe(1)
    expect((await head()).current_release_id).toBe(result.releaseId)
    expect(
      (await new DbCatalogPublicationRepository(fixture.database.db).readData(BASE)).manifest
        .schemaVersion,
    ).toBe(1)
  })

  it('새 모델의 구체 가격은 HTTP·DB·저장·고정 보고·파일·승인에서 모델 개정·엔진 2·결과 2를 보존한다', async () => {
    const result = await publish(await approvedChangeSet(await modelChanges()))
    const referenceData = new DbReferenceDataRepository(fixture.database.db)
    const data = await new DbCatalogPublicationRepository(fixture.database.db).readData(
      result.releaseId,
    )
    const modelRevisionId = (data.manifest.modelRevisionIds as string[])[0]!
    expect(data.modelRevisions).toEqual([{ modelId: 'new-model', modelRevisionId }])
    const http = new HttpReferenceData({
      hasher: new Sha256Hasher(),
      fetchJson: async (path) => ({
        status: 200,
        body: path.endsWith('/prices')
          ? await new DbCatalogPublicationRepository(fixture.database.db).readPriceObservations(
              result.releaseId,
            )
          : { releaseId: result.releaseId, ...data },
      }),
    })
    const base = { ...PARITY_SCENARIOS[0]![1], releaseId: result.releaseId }
    const workloadId = base.workloads.find((row) => row.requiredTier !== 'flagship')!.workloadId
    const scenario = {
      ...base,
      schemaVersion: 6 as const,
      apiOptions: [
        { id: 'calculation-new-model', modelId: 'new-model', sourceOptionId: 'new-api' },
      ],
      selection: { ...base.selection, [workloadId]: 'calculation-new-model' },
    }
    const document = async (repository: typeof referenceData | typeof http) =>
      toResultDocument(
        valueOrThrow(
          await new BuildReport({ referenceData: repository, hasher: new Sha256Hasher() }).execute(
            scenario,
          ),
        ),
        scenario,
      )
    const browserDocument = await document(http)
    expect(canonicalJson(await document(referenceData))).toBe(canonicalJson(browserDocument))
    expect(browserDocument).toMatchObject({
      version: 2,
      record: { engineVersion: '2.0.0' },
      decisionEvidence: { apiOptions: [{ modelRevisionId }] },
    })
    const dependencies = fixture.deps()
    const project = await new CreateProject(dependencies).execute(changeSetContext(), {
      organizationId: PUBLISHER.memberships[0]!.organizationId,
      name: '새 모델 검토',
      defaultCurrency: 'USD',
    })
    const saved = await new CreateScenario({
      ...dependencies,
      writer: new RevisionWriter({
        ...dependencies,
        parser: new ScenarioInputParserAdapter(),
        timer: { nowMs: () => 0 },
      }),
    }).execute(changeSetContext(), project.id, { name: '구체 모델 적용', input: scenario })
    const run = await new DrizzleRunRepository(fixture.database.db).findInOrganizations(
      saved.run.id,
      [project.organizationId],
    )
    expect(run).toMatchObject({
      engineVersion: '2.0.0',
      resultSchemaVersion: 2,
      status: 'completed',
    })
    expect(run!.resultDocument).toEqual(browserDocument)
    const stored = await new GetStoredReport(dependencies.unitOfWork).execute(
      changeSetContext(),
      saved.run.id,
    )
    expect(stored.resultDocument).toEqual(browserDocument)
    const exporter = new ExportStoredRun({
      ...dependencies,
      csv: new CsvResultExporter(),
      json: new JsonResultExporter(),
    })
    expect(
      JSON.parse((await exporter.execute(changeSetContext(), saved.run.id, 'json')).content),
    ).toEqual(browserDocument)
    expect((await exporter.execute(changeSetContext(), saved.run.id, 'csv')).content).toContain(
      `,${browserDocument.selected.cumulative.amount},${browserDocument.selected.cumulative.currency},`,
    )
    const approved = await new ApproveBudgetBaseline(dependencies).execute(
      changeSetContext(),
      project.id,
      {
        runId: saved.run.id,
        reason: '신규 모델의 같은 고정 결과를 검토했다',
        expectedCurrentBaselineId: null,
      },
    )
    expect(approved.baseline.run.id).toBe(saved.run.id)
    expect(approved.baseline.snapshot.cumulative).toBe(browserDocument.selected.cumulative.amount)
    expect(approved.baseline.snapshot.calculationCurrency).toBe(
      browserDocument.currency.calculation,
    )
    expect(approved.baseline.snapshot.display.currency).toBe(
      browserDocument.selected.cumulative.currency,
    )
    const runner = new RunCalculation({ ...dependencies, timer: { nowMs: () => 0 } })
    expect(
      await runner.execute(changeSetContext(), {
        scenarioRevisionId: saved.revision.id,
        engineVersion: '2.0.0',
      }),
    ).toMatchObject({ reused: true, run: { id: saved.run.id } })
    await expect(
      runner.execute(changeSetContext(), {
        scenarioRevisionId: saved.revision.id,
        engineVersion: '1.3.0',
      }),
    ).rejects.toMatchObject({ code: 'ENGINE_VERSION_UNAVAILABLE' })
  })

  it('모델 목록 저장이 실패하면 새 모델·대응·가격·포인터·감사가 모두 롤백된다', async () => {
    const approved = await approvedChangeSet(await modelChanges())
    const before = {
      head: await head(),
      revisions: await count('reference_revisions'),
      aliases: await count('model_aliases'),
      audit: await count('audit_events'),
    }
    const failing: UnitOfWork<CatalogTransactionalPorts> = {
      run: (work) =>
        fixture.deps().unitOfWork.run((tx) =>
          work({
            ...tx,
            publications: new Proxy(tx.publications, {
              get(target, key) {
                if (key === 'insertRelease')
                  return async () => {
                    throw new Error('모델 목록 저장 실패')
                  }
                const value = Reflect.get(target, key)
                return typeof value === 'function' ? value.bind(target) : value
              },
            }),
          }),
        ),
    }
    await expect(publish(approved, BASE, PUBLISHER, failing)).rejects.toThrow('모델 목록 저장 실패')
    expect(await head()).toEqual(before.head)
    expect(await count('reference_revisions')).toBe(before.revisions)
    expect(await count('model_aliases')).toBe(before.aliases)
    expect(await count('audit_events')).toBe(before.audit)
  })

  it('다음 가격만의 발행도 고정 모델·대응을 유지하고 과거 릴리스를 바꾸지 않는다', async () => {
    const first = await publish(await approvedChangeSet(await modelChanges()))
    const reader = new DbCatalogPublicationRepository(fixture.database.db)
    const before = await reader.readData(first.releaseId)
    const candidateId = randomUUID()
    await fixture.database.client.query(
      `insert into staged_records (id,source_id,run_id,evidence_id,scope_key,kind,logical_key,content_hash,payload,issues,row_location)
      select $1,source_id,run_id,evidence_id,scope_key,kind,logical_key,$2,payload,issues,'next-input' from staged_records where id=$3`,
      [candidateId, '1'.repeat(64), fixture.candidates[0]!.id],
    )
    const { evidenceIds, ...override } = priceChangeValueOf(
      priceRevisionInput({
        modelId: 'new-model',
        optionId: 'new-api',
        provider: 'Lab',
        dimension: 'input_token',
        rate: '1.1',
      }),
    )
    expect(evidenceIds.length).toBeGreaterThan(0)
    const second = await publish(
      await approvedChangeSet(
        [{ kind: 'candidate', candidateId, override, reason: '입력 가격 변경 검토' }],
        PUBLISHER,
        first.releaseId,
      ),
      first.releaseId,
    )
    const after = await reader.readData(second.releaseId)
    expect(after.manifest.modelRevisionIds).toEqual(before.manifest.modelRevisionIds)
    expect(after.manifest.modelAliasIds).toEqual(before.manifest.modelAliasIds)
    expect((await reader.readData(first.releaseId)).contentHashes).toEqual(before.contentHashes)
  })

  it('모델 발행 준비 뒤 다른 발행이 포인터를 변경하면 새 모델·대응을 부분 저장하지 않는다', async () => {
    const definitions = await approvedChangeSet(await modelChanges())
    const prepared = await publisher().prepare(changeSetContext(), {
      changeSetId: definitions.id,
      expectedRevisionId: definitions.revision.id,
      expectedCurrentReleaseId: BASE,
    })
    const other = await approvedChangeSet([fixture.candidateInput(0), fixture.candidateInput(1)])
    await publish(other)
    const before = {
      revisions: await count('reference_revisions'),
      aliases: await count('model_aliases'),
    }
    await expect(publisher().execute(changeSetContext(), prepared)).rejects.toMatchObject({
      code: 'BASE_RELEASE_CHANGED',
    })
    expect(await count('reference_revisions')).toBe(before.revisions)
    expect(await count('model_aliases')).toBe(before.aliases)
  })

  it.each(['price', 'model', 'alias'] as const)(
    '준비 뒤 같은 내용의 %s 개정이 다른 ID로 저장되면 충돌하고 현재 발행을 보존한다',
    async (kind) => {
      const approved = await approvedChangeSet(await modelChanges())
      const prepared = await publisher().prepare(changeSetContext(), {
        changeSetId: approved.id,
        expectedRevisionId: approved.revision.id,
        expectedCurrentReleaseId: BASE,
      })
      await fixture.deps().unitOfWork.run(async (tx) => {
        if (kind === 'price') {
          await tx.publications.insertPriceRevision(
            { ...prepared.newRevisions[0]!, id: randomUUID() },
            { kind: 'user', userId: USER_ID },
            changeSetContext().now,
          )
          return
        }
        const model = prepared.modelIdentity.newModels[0]!
        await tx.publications.insertModelRevision(
          kind === 'model' ? { ...model, id: randomUUID() } : model,
          USER_ID,
          changeSetContext().now,
        )
        if (kind === 'alias')
          await tx.publications.insertModelAlias(
            { ...prepared.modelIdentity.newAliases[0]!, id: randomUUID() },
            USER_ID,
            changeSetContext().now,
          )
      })
      const before = {
        head: await head(),
        audit: await count('audit_events'),
        revisions: await count('reference_revisions'),
      }
      await expect(publisher().execute(changeSetContext(), prepared)).rejects.toMatchObject({
        code: 'REVISION_CONFLICT',
      })
      expect(await head()).toEqual(before.head)
      expect(await count('audit_events')).toBe(before.audit)
      expect(await count('reference_revisions')).toBe(before.revisions)
      expect(await count('reference_releases')).toBe(1)
    },
  )

  it('등급·가격이 미확인인 모델만 발행할 수 있고 시스템 가격 정책에는 모델 발행을 허용하지 않는다', async () => {
    const changes = await modelChanges()
    const model = changes[0]!
    if (model.kind !== 'upsert_model') throw new Error('모델 변경이 필요하다')
    const approved = await approvedChangeSet([
      {
        ...model,
        providerMappings: [],
        model: { ...model.model, qualityTier: null, weights: null },
      },
    ])
    const request = {
      changeSetId: approved.id,
      expectedRevisionId: approved.revision.id,
      expectedCurrentReleaseId: BASE,
    }
    await expect(
      publisher().prepare(
        changeSetContext({ kind: 'system', source: 'auto_publish_policy' }),
        request,
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    const result = await publish(approved)
    const data = await new DbCatalogPublicationRepository(fixture.database.db).readData(
      result.releaseId,
    )
    expect(data.modelCatalogDocument).toMatchObject({
      models: expect.arrayContaining([
        expect.objectContaining({ id: 'new-model', qualityTier: null, weights: null }),
      ]),
    })
    expect(
      (data.releaseDocument as { deploymentOptions: { id: string }[] }).deploymentOptions.some(
        ({ id }) => id === 'new-api',
      ),
    ).toBe(false)
    expect(data.manifest.modelAliasIds).toEqual([])
  })

  it('발행 준비 전에 같은 내용의 모델 개정이 있으면 그 ID를 재사용해 대응을 연결한다', async () => {
    const approved = await approvedChangeSet(await modelChanges())
    const request = {
      changeSetId: approved.id,
      expectedRevisionId: approved.revision.id,
      expectedCurrentReleaseId: BASE,
    }
    const draft = await publisher().prepare(changeSetContext(), request)
    const model = { ...draft.modelIdentity.newModels[0]!, id: randomUUID() }
    await fixture
      .deps()
      .unitOfWork.run((tx) =>
        tx.publications.insertModelRevision(model, USER_ID, changeSetContext().now),
      )
    const prepared = await publisher().prepare(changeSetContext(), request)
    const result = await publisher().execute(changeSetContext(), prepared)
    const data = await new DbCatalogPublicationRepository(fixture.database.db).readData(
      result.releaseId,
    )
    expect(data.manifest.modelRevisionIds).toEqual([model.id])
    expect(
      (await fixture.database.client.query('select model_revision_id from model_aliases')).rows,
    ).toEqual([{ model_revision_id: model.id }])
    expect(
      (await fixture.database.client.query("select id from reference_revisions where kind='model'"))
        .rows,
    ).toEqual([{ id: model.id }])
  })

  it('검토한 신규 대안의 가격 유효기간이 발행 전에 끝나면 다시 검토하도록 거부한다', async () => {
    const changes = (await modelChanges()).map((change) =>
      change.kind === 'candidate'
        ? { ...change, override: { ...change.override!, effectiveUntil: '2026-10-01' } }
        : change,
    )
    const approved = await approvedChangeSet(changes)
    const before = {
      head: await head(),
      revisions: await count('reference_revisions'),
      audit: await count('audit_events'),
    }
    await expect(
      publisher().prepare(
        { ...changeSetContext(), now: new Date('2026-10-02T03:00:00Z') },
        {
          changeSetId: approved.id,
          expectedRevisionId: approved.revision.id,
          expectedCurrentReleaseId: BASE,
        },
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_STALE' })
    expect(await head()).toEqual(before.head)
    expect(await count('reference_revisions')).toBe(before.revisions)
    expect(await count('model_aliases')).toBe(0)
    expect(await count('audit_events')).toBe(before.audit)
  })

  it.each([
    ['변경한', true],
    ['같은', false],
  ] as const)('%s 모델 내용을 다시 검토해도 대응은 중복 저장하지 않는다', async (_, changed) => {
    const changes = await modelChanges()
    const first = await publish(await approvedChangeSet(changes))
    const model = changes[0]!
    if (model.kind !== 'upsert_model') throw new Error('모델 변경이 필요하다')
    const candidateId = randomUUID()
    const mappingCandidateId = randomUUID()
    for (const [id, original] of [
      [candidateId, model.candidateId],
      [mappingCandidateId, model.providerMappings![0]!.candidateId],
    ])
      await fixture.database.client.query(
        `insert into staged_records (id,source_id,run_id,evidence_id,scope_key,kind,logical_key,content_hash,payload,issues,row_location)
        select $1::uuid,source_id,run_id,evidence_id,scope_key,kind,logical_key,encode(sha256(convert_to($1::text,'UTF8')),'hex'),payload,issues,$1::text from staged_records where id=$2`,
        [id, original],
      )
    const second = await publish(
      await approvedChangeSet(
        [
          {
            ...model,
            candidateId,
            model: changed ? { ...model.model, lastVerifiedAt: '2026-10-01' } : model.model,
            providerMappings: [{ ...model.providerMappings![0]!, candidateId: mappingCandidateId }],
          },
        ],
        PUBLISHER,
        first.releaseId,
      ),
      first.releaseId,
    )
    const reader = new DbCatalogPublicationRepository(fixture.database.db)
    const before = await reader.readData(first.releaseId)
    const after = await reader.readData(second.releaseId)
    if (changed)
      expect(after.manifest.modelRevisionIds).not.toEqual(before.manifest.modelRevisionIds)
    else expect(after.manifest.modelRevisionIds).toEqual(before.manifest.modelRevisionIds)
    expect(after.manifest.modelAliasIds).toHaveLength(1)
    expect(await count('model_aliases')).toBe(changed ? 2 : 1)
    expect((await reader.readData(first.releaseId)).contentHashes).toEqual(before.contentHashes)
  })

  it('승인한 변경 세트를 발행하면 항목 개정·릴리스·모델 목록·manifest·포인터를 함께 저장하고, 기존 읽기 검사를 통과한다', async () => {
    // Arrange
    const approved = await approvedChangeSet()

    // Act
    const result = await publish(approved)

    // Assert
    expect(result).toMatchObject({
      previousReleaseId: BASE,
      changeSetId: approved.id,
      itemCount: 3,
      replayed: false,
    })
    expect(await head()).toEqual({ current_release_id: result.releaseId, generation: 2 })
    const defaults = await fixture.database.client.query<{ id: string }>(
      'select id from reference_releases where is_default',
    )
    expect(defaults.rows).toEqual([{ id: result.releaseId }])
    const status = await fixture.database.client.query<{ status: string }>(
      'select status from catalog_change_sets where id=$1',
      [approved.id],
    )
    expect(status.rows[0]!.status).toBe('published')
    const states = await fixture.database.client.query<{ state: string }>(
      'select state from staged_records where id = any($1::uuid[]) order by state',
      [[fixture.candidates[0]!.id, fixture.candidates[1]!.id]],
    )
    expect(states.rows.map((row) => row.state)).toEqual(['included', 'included'])
    const data = await new DbCatalogPublicationRepository(fixture.database.db).readData(
      result.releaseId,
    )
    expect(data.releaseDocument).toMatchObject({
      schemaVersion: 3,
      releaseId: result.releaseId,
      publication: { scope: { kind: 'public' } },
    })
    const audit = await fixture.database.client.query<{ details: object }>(
      "select details from audit_events where action='catalog.published'",
    )
    expect(audit.rows).toEqual([
      { details: { releaseId: result.releaseId, previousReleaseId: BASE, items: 3 } },
    ])
  })

  it('같은 발행 요청을 다시 보내면 새 릴리스를 만들지 않고 같은 결과를 반환한다', async () => {
    // Arrange
    const approved = await approvedChangeSet()
    const first = await publish(approved)

    // Act
    const again = await publish(approved)

    // Assert
    expect(again).toMatchObject({ releaseId: first.releaseId, replayed: true })
    expect(await count('reference_releases')).toBe(2)
  })

  it('두 발행이 같은 기반에서 동시에 요청되면 하나만 성공하고, 다른 하나는 새 기반으로 다시 검토하도록 거부한다', async () => {
    // Arrange
    const first = await approvedChangeSet([fixture.candidateInput(0)])
    const second = await approvedChangeSet([fixture.candidateInput(1)])

    // Act
    const results = await Promise.allSettled([publish(first), publish(second)])

    // Assert
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    expect(results.find((result) => result.status === 'rejected')).toMatchObject({
      reason: { code: 'BASE_RELEASE_CHANGED' },
    })
    expect(await count('reference_releases')).toBe(2)
    expect((await head()).generation).toBe(2)
  })

  it('요청이 기대한 현재 버전이 다르면 아무것도 저장하지 않는다', async () => {
    // Arrange
    const approved = await approvedChangeSet()

    // Act and Assert
    await expect(publish(approved, 'other-release')).rejects.toMatchObject({
      code: 'BASE_RELEASE_CHANGED',
    })
    expect(await count('reference_releases')).toBe(1)
  })

  it('승인자의 가격 게시 역할이 회수되면, 오래된 승인으로 발행할 수 없다', async () => {
    // Arrange
    const approved = await approvedChangeSet(undefined, SECOND_PUBLISHER)
    await fixture.database.client.query('delete from platform_roles where user_id=$1', [
      SECOND_USER_ID,
    ])

    // Act and Assert
    await expect(publish(approved)).rejects.toMatchObject({ code: 'APPROVAL_REVOKED' })
  })

  it('저장 중간에 감사 기록이 실패하면 릴리스·포인터·항목을 모두 저장하지 않는다', async () => {
    // Arrange
    const approved = await approvedChangeSet()
    const inner = fixture.deps().unitOfWork
    const failing: UnitOfWork<CatalogTransactionalPorts> = {
      run: (work) =>
        inner.run((tx) => {
          const audit = Object.create(tx.audit) as typeof tx.audit
          audit.append = async () => {
            throw new Error('감사 저장 실패')
          }
          return work({ ...tx, audit })
        }),
    }

    // Act and Assert
    await expect(publish(approved, BASE, PUBLISHER, failing)).rejects.toThrow('감사 저장 실패')
    expect(await count('reference_releases')).toBe(1)
    expect(await head()).toEqual({ current_release_id: BASE, generation: 1 })
    expect(await count("reference_revisions where kind='price'")).toBe(0)
  })

  it('현재 버전을 철회하면 포인터를 대체 버전으로 옮기고, 철회한 버전은 과거 조회에 남긴다', async () => {
    // Arrange
    const published = await publish(await approvedChangeSet())
    const withdraw = (actor: Actor = PUBLISHER, replacementReleaseId = BASE) =>
      new WithdrawCatalogRelease(fixture.deps()).execute(changeSetContext(actor), {
        scope: { kind: 'public' },
        releaseId: published.releaseId,
        replacementReleaseId,
        reason: '공급업체가 가격표를 정정했다.',
      })

    // Act
    const first = await withdraw()
    const again = await withdraw()

    // Assert
    expect(first).toMatchObject({ currentReleaseId: BASE, alreadyWithdrawn: false })
    expect(again).toMatchObject({ currentReleaseId: BASE, alreadyWithdrawn: true })
    expect(await head()).toEqual({ current_release_id: BASE, generation: 3 })
    const defaults = await fixture.database.client.query<{ id: string }>(
      'select id from reference_releases where is_default',
    )
    expect(defaults.rows).toEqual([{ id: BASE }])
    expect(await count('reference_releases')).toBe(2)
    const audit = await fixture.database.client.query<{ details: object }>(
      "select details from audit_events where action='catalog.withdrawn'",
    )
    expect(audit.rows).toEqual([
      {
        details: {
          releaseId: published.releaseId,
          replacementReleaseId: BASE,
          reason: '공급업체가 가격표를 정정했다.',
          movedHead: true,
        },
      },
    ])
  })

  it('철회는 가격 게시 역할과 같은 범위의 다른 대체 버전이 필요하다', async () => {
    // Arrange
    const published = await publish(await approvedChangeSet())
    const withdraw = (actor: Actor, replacementReleaseId: string) =>
      new WithdrawCatalogRelease(fixture.deps()).execute(changeSetContext(actor), {
        scope: { kind: 'public' },
        releaseId: published.releaseId,
        replacementReleaseId,
        reason: '정정',
      })

    // Act and Assert
    await expect(withdraw(EDITOR, BASE)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(withdraw(PUBLISHER, published.releaseId)).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    })
    await expect(withdraw(PUBLISHER, 'missing-release')).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    })
  })
})
