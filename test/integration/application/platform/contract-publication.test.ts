import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ChangeInput, ChangeSetDto } from '@/application/platform/dtos/change-sets'
import type { ReleaseCompiler } from '@/application/platform/ports/release-compiler'
import { ImportReferenceFile } from '@/application/platform/use-cases/catalog/import-reference-file'
import { ApproveChangeSet } from '@/application/platform/use-cases/publication/approve-change-set'
import { CreateChangeSet } from '@/application/platform/use-cases/publication/create-change-set'
import { PublishCatalogRelease } from '@/application/platform/use-cases/publication/publish-catalog-release'
import { RejectChangeSet } from '@/application/platform/use-cases/publication/reject-change-set'
import { SubmitChangeSet } from '@/application/platform/use-cases/publication/submit-change-set'
import { ValidateChangeSet } from '@/application/platform/use-cases/publication/validate-change-set'
import { WithdrawCatalogRelease } from '@/application/platform/use-cases/publication/withdraw-catalog-release'
import type { Actor } from '@/domain/platform/access/authorize'
import { warningKeyOf } from '@/domain/platform/publication/change-set'
import { DbReleaseDocumentSource } from '@/infrastructure/db/repositories/release-document-source'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { ReferencePriceFileParser } from '@/infrastructure/import/reference-price-file-parser'
import {
  DocumentReleaseCompiler,
  EngineImpactEstimator,
} from '@/infrastructure/publication/release-compiler'
import { CryptoIdGenerator } from '@/infrastructure/system/system-services'
import {
  CHANGE_SET_CSV,
  changeSetContext,
  createChangeSetFixture,
  EDITOR,
  PUBLISHER,
  type ChangeSetFixture,
} from '../../../support/change-set-fixture'
import { ORG_ID, SECOND_USER_ID, USER_ID } from '../../../support/platform-db'

const BASE = '2026-06-workbook'
const ORG = { kind: 'organization', organizationId: ORG_ID } as const
const OUTSIDER: Actor = {
  kind: 'user',
  userId: SECOND_USER_ID,
  verifiedEmail: 'member@example.com',
  memberships: [],
  platformRoles: [],
}
const NEXT_CSV = CHANGE_SET_CSV.replace('2.50', '2.40')
const OVERRIDE = {
  modelId: 'gpt-5-4',
  optionId: 'native-api-gpt-5-4',
  provider: 'OpenAI',
  channel: 'native_api',
  region: null,
  dimension: 'input_token',
  unitQuantity: '1000000',
  rate: '2.30',
  currency: 'USD',
  conditions: {},
  effectiveFrom: '2026-09-01',
  effectiveUntil: null,
  effectiveDateStatus: 'confirmed',
  conversionFxRevisionId: null,
} as const

/**
 * 번들 기준 버전(스키마 2)에는 가격 선택(priceSelection)이 없어, 실제 컴파일러는 조직 계약 문서를 만들 수 없다(2-4
 * 기록). 따라서 이 시험은 문서를 공개 형식으로 컴파일해 유스케이스의 권한·상태·포인터 처리만 검증한다.
 */
function publicShapeCompiler(inner: ReleaseCompiler): ReleaseCompiler {
  return {
    knownModelIds: (releaseId) => inner.knownModelIds(releaseId),
    compile: (request) =>
      inner.compile({
        ...request,
        scope: { kind: 'public' },
        basePublicReleaseId: null,
        contractPolicy: null,
      }),
  }
}

async function rejected(promise: Promise<unknown>) {
  try {
    await promise
  } catch (cause) {
    const error = cause as { code: string; fieldErrors?: readonly { code: string }[] }
    return error.fieldErrors?.[0]?.code ?? error.code
  }
  throw new Error('요청이 거부되지 않았다.')
}

describe('조직 계약 단가의 생성·승인·발행·철회', () => {
  let fixture: ChangeSetFixture
  let sourceId: string

  beforeEach(async () => {
    fixture = await createChangeSetFixture()
    sourceId = randomUUID()
    await fixture.database.client.query(
      `insert into catalog_sources (id,kind,scope_key,organization_id,connector_type,parser_version,enabled,freshness_hours)
       values ($1,'price',$2,$3,'manual_upload','price-file/1',true,24)`,
      [sourceId, 'org:' + ORG_ID.toLowerCase(), ORG_ID],
    )
  })
  afterEach(async () => fixture.database.close())

  /** 조직 출처에 가격 파일을 입력하고, 정상 후보 2개의 변경 입력을 반환한다. */
  async function importContract(csv = CHANGE_SET_CSV): Promise<readonly ChangeInput[]> {
    const importer = new ImportReferenceFile({
      ...fixture.deps(),
      parser: new ReferencePriceFileParser(),
    })
    const prepared = await importer.prepare({
      sourceId,
      format: 'csv',
      fileName: 'contract.csv',
      bytes: new TextEncoder().encode(csv),
    })
    const result = await importer.execute(changeSetContext(), prepared)
    const rows = await fixture.database.client.query<{ id: string }>(
      `select id from staged_records where run_id=$1 and logical_key not like 'invalid-row:%'
        and not (issues @> '[{"severity":"blocking"}]') order by row_location`,
      [result.runId],
    )
    return rows.rows.map((row) => ({ kind: 'candidate', candidateId: row.id }))
  }
  const compilerDeps = () => {
    const source = new DbReleaseDocumentSource(fixture.database.db)
    return {
      compiler: publicShapeCompiler(new DocumentReleaseCompiler(source)),
      estimator: new EngineImpactEstimator(source, new Sha256Hasher()),
    }
  }
  async function approved(
    changes: readonly ChangeInput[],
    baseReleaseId = BASE,
    inheritContractReleaseId?: string,
  ): Promise<ChangeSetDto> {
    const created = await new CreateChangeSet(fixture.deps()).execute(changeSetContext(), {
      scope: ORG,
      baseReleaseId,
      contractPolicy: 'contract_then_public',
      ...(inheritContractReleaseId === undefined ? {} : { inheritContractReleaseId }),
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
    expect(
      validated.revision.validation!.issues.filter((issue) => issue.severity === 'blocking'),
    ).toEqual([])
    const submitted = await new SubmitChangeSet(fixture.deps()).execute(changeSetContext(), {
      changeSetId: created.id,
      expectedRevisionId: validated.revision.id,
    })
    return new ApproveChangeSet({ ...fixture.deps(), requireSeparateApprover: false }).execute(
      changeSetContext(),
      {
        changeSetId: submitted.id,
        expectedRevisionId: submitted.revision.id,
        contentHash: submitted.revision.contentHash,
        validationHash: submitted.revision.validation!.validationHash,
        acknowledgedWarnings: submitted.revision.validation!.issues.map(warningKeyOf),
      },
    )
  }
  async function publish(changeSet: ChangeSetDto, expectedCurrentReleaseId: string | null) {
    const publisher = new PublishCatalogRelease({
      ...fixture.deps(),
      compiler: compilerDeps().compiler,
    })
    const request = {
      changeSetId: changeSet.id,
      expectedRevisionId: changeSet.revision.id,
      expectedCurrentReleaseId,
    }
    return publisher.execute(
      changeSetContext(),
      await publisher.prepare(changeSetContext(), request),
    )
  }
  const orgHead = async () =>
    (
      await fixture.database.client.query<{ current_release_id: string; generation: number }>(
        'select current_release_id, generation from catalog_release_heads where scope_key=$1',
        ['org:' + ORG_ID.toLowerCase()],
      )
    ).rows[0]

  it('조직 관리자는 공개 기반의 첫 계약을 발행하고, 계약 기반의 다음 계약과 철회를 수행한다', async () => {
    // Arrange
    const first = await approved(await importContract())

    // Act
    const firstRelease = await publish(first, null)
    const replay = await publish(first, null)
    const second = await approved(
      await importContract(NEXT_CSV),
      firstRelease.releaseId,
      firstRelease.releaseId,
    )
    const secondRelease = await publish(second, firstRelease.releaseId)
    const withdraw = (releaseId: string, replacementReleaseId: string) =>
      new WithdrawCatalogRelease(fixture.deps()).execute(changeSetContext(), {
        scope: ORG,
        releaseId,
        replacementReleaseId,
        reason: '계약 단가를 정정했다.',
      })
    const withdrawnOld = await withdraw(firstRelease.releaseId, secondRelease.releaseId)

    // Assert
    expect(firstRelease).toMatchObject({ scope: ORG, previousReleaseId: null, replayed: false })
    expect(replay).toMatchObject({ releaseId: firstRelease.releaseId, replayed: true })
    expect(secondRelease.previousReleaseId).toBe(firstRelease.releaseId)
    expect(withdrawnOld).toMatchObject({
      currentReleaseId: secondRelease.releaseId,
      alreadyWithdrawn: false,
    })
    expect(await orgHead()).toEqual({
      current_release_id: secondRelease.releaseId,
      generation: 2,
    })
    const audit = await fixture.database.client.query<{ organization_id: string; details: object }>(
      "select organization_id, details from audit_events where action='catalog.published' order by details->>'releaseId'",
    )
    expect(audit.rows.map((row) => row.organization_id)).toEqual([ORG_ID, ORG_ID])
    expect(audit.rows.map((row) => row.details)).toContainEqual({
      releaseId: firstRelease.releaseId,
      previousReleaseId: '',
      items: expect.any(Number),
    })
  })

  it('승인자가 조직 관리자 역할을 잃으면 계약 발행을 거부한다', async () => {
    // Arrange
    const changeSet = await approved(await importContract())
    await fixture.database.client.query(
      `update memberships set roles=array['editor'] where organization_id=$1 and user_id=$2`,
      [ORG_ID, USER_ID],
    )

    // Act
    const code = await rejected(publish(changeSet, null))

    // Assert
    expect(code).toBe('APPROVAL_REVOKED')
  })

  it('계약 변경 세트의 기반·정책·계약 상속 조건을 검사한다', async () => {
    // Arrange
    const changes = await importContract()
    const create = (request: Record<string, unknown>) =>
      new CreateChangeSet(fixture.deps()).execute(changeSetContext(), {
        scope: ORG,
        baseReleaseId: BASE,
        contractPolicy: 'contract_then_public',
        changes,
        ...request,
      } as never)

    // Act
    const codes = [
      await rejected(create({ contractPolicy: undefined })),
      await rejected(create({ baseReleaseId: 'missing-release' })),
      await rejected(create({ inheritContractReleaseId: 'missing-release' })),
      await rejected(create({ note: 'a'.repeat(501) })),
      await rejected(create({ changes: [] })),
      await rejected(
        new CreateChangeSet(fixture.deps()).execute(changeSetContext(), {
          scope: { kind: 'public' },
          baseReleaseId: BASE,
          contractPolicy: 'contract_then_public',
          changes: [fixture.candidateInput(0)],
        }),
      ),
      await rejected(create({ changes: [fixture.candidateInput(0)] })),
    ]

    // Assert
    expect(codes).toEqual([
      'CONTRACT_POLICY_REQUIRED',
      'BASE_RELEASE_UNAVAILABLE',
      'NOT_FOUND',
      'NOTE_TOO_LONG',
      'CHANGE_COUNT',
      'CONTRACT_NOT_ALLOWED',
      'NOT_FOUND',
    ])
  })

  it('계약 기반 버전은 같은 조직만 사용하고, 상속 계약은 기반 계약과 같아야 한다', async () => {
    // Arrange
    const release = await publish(await approved(await importContract()), null)
    const changes = await importContract(NEXT_CSV)

    // Act
    const mismatch = await rejected(
      new CreateChangeSet(fixture.deps()).execute(changeSetContext(), {
        scope: ORG,
        baseReleaseId: release.releaseId,
        contractPolicy: 'contract_then_public',
        inheritContractReleaseId: BASE,
        changes,
      }),
    )
    const publicOnContract = await rejected(
      new CreateChangeSet(fixture.deps()).execute(changeSetContext(), {
        scope: { kind: 'public' },
        baseReleaseId: release.releaseId,
        changes: [fixture.candidateInput(0)],
      }),
    )

    // Assert
    expect(mismatch).toBe('CONTRACT_BASE_MISMATCH')
    expect(publicOnContract).toBe('BASE_SCOPE_MISMATCH')
  })

  it('계약 승인과 철회는 조직 관리자만 수행하고, 구성원이 아니면 존재를 알리지 않는다', async () => {
    // Arrange
    const changeSet = await approved(await importContract())
    const release = await publish(changeSet, null)
    const approve = (actor: Actor, comment?: string) =>
      new ApproveChangeSet({ ...fixture.deps(), requireSeparateApprover: false }).execute(
        changeSetContext(actor),
        {
          changeSetId: changeSet.id,
          expectedRevisionId: changeSet.revision.id,
          contentHash: changeSet.revision.contentHash,
          validationHash: changeSet.revision.validation!.validationHash,
          acknowledgedWarnings: [],
          ...(comment === undefined ? {} : { comment }),
        },
      )
    const withdraw = (actor: Actor, reason = '정정') =>
      new WithdrawCatalogRelease({
        unitOfWork: fixture.deps().unitOfWork,
        ids: new CryptoIdGenerator(),
      }).execute(changeSetContext(actor), {
        scope: ORG,
        releaseId: release.releaseId,
        replacementReleaseId: BASE,
        reason,
      })

    // Act
    const codes = [
      await rejected(approve(EDITOR)),
      await rejected(approve(OUTSIDER)),
      await rejected(approve(PUBLISHER, 'a'.repeat(501))),
      await rejected(withdraw(EDITOR)),
      await rejected(withdraw(OUTSIDER)),
      await rejected(withdraw(PUBLISHER, ' ')),
      await rejected(withdraw({ kind: 'anonymous' } as unknown as Actor)),
    ]

    // Assert
    expect(codes).toEqual([
      'FORBIDDEN',
      'NOT_FOUND',
      'COMMENT_TOO_LONG',
      'FORBIDDEN',
      'NOT_FOUND',
      'REASON_REQUIRED',
      'UNAUTHENTICATED',
    ])
  })

  it('변경 입력의 중복 후보·빈 사유·발행에 포함된 후보·수동 보정과 조직 권한 부족을 구분한다', async () => {
    // Arrange
    const changes = await importContract()
    const first = changes[0] as Extract<ChangeInput, { kind: 'candidate' }>
    const release = await publish(await approved(changes), null)
    const next = (await importContract(NEXT_CSV))[0] as Extract<ChangeInput, { kind: 'candidate' }>
    const create = (inputs: readonly ChangeInput[], actor: Actor = PUBLISHER) =>
      new CreateChangeSet(fixture.deps()).execute(changeSetContext(actor), {
        scope: ORG,
        baseReleaseId: release.releaseId,
        contractPolicy: 'contract_then_public',
        changes: inputs,
      })

    // Act
    const codes = [
      await rejected(create([next, next])),
      await rejected(create([{ kind: 'remove', logicalKey: 'a:b:input_token', reason: ' ' }])),
      await rejected(create([first])),
      await rejected(create([{ ...next, override: { ...OVERRIDE } }])),
      await rejected(create([next], EDITOR)),
    ]
    const corrected = await create([{ ...next, override: { ...OVERRIDE }, reason: ' 계약 정정 ' }])
    const removed = await create([
      { kind: 'remove', logicalKey: 'native_api:gpt-5-4:output_token', reason: '계약 종료' },
    ])

    // Assert
    expect(codes).toEqual([
      'DUPLICATE_CANDIDATE',
      'REASON_REQUIRED',
      'CANDIDATE_NOT_PENDING',
      'REASON_REQUIRED',
      'FORBIDDEN',
    ])
    expect(corrected.revision.changeCount).toBe(1)
    expect(removed.revision.changeCount).toBe(1)
  })

  it('승인한 변경 세트의 재검증과 초안의 반려·발행, 없는 버전의 철회를 거부한다', async () => {
    // Arrange
    const changes = await importContract()
    const changeSet = await approved(changes)
    const draft = await new CreateChangeSet(fixture.deps()).execute(changeSetContext(), {
      scope: ORG,
      baseReleaseId: BASE,
      contractPolicy: 'contract_then_public',
      changes,
    })
    const command = { changeSetId: changeSet.id, expectedRevisionId: changeSet.revision.id }
    const validator = new ValidateChangeSet({ ...fixture.deps(), ...compilerDeps() })

    // Act
    const codes = [
      await rejected(validator.prepare(changeSetContext(), command)),
      await rejected(
        new RejectChangeSet(fixture.deps()).execute(changeSetContext(), {
          changeSetId: draft.id,
          expectedRevisionId: draft.revision.id,
          reason: '재검토',
        }),
      ),
      await rejected(publish(draft, null)),
      await rejected(
        new WithdrawCatalogRelease(fixture.deps()).execute(changeSetContext(), {
          scope: ORG,
          releaseId: 'pub-20260930-000000000000',
          replacementReleaseId: BASE,
          reason: '정정',
        }),
      ),
    ]

    // Assert
    expect(codes).toEqual([
      'INVALID_CHANGE_SET_TRANSITION',
      'INVALID_CHANGE_SET_TRANSITION',
      'INVALID_CHANGE_SET_TRANSITION',
      'NOT_FOUND',
    ])
  })
})
