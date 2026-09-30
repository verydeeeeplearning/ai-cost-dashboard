import { randomUUID } from 'node:crypto'
import type { ChangeInput } from '@/application/platform/dtos/change-sets'
import type { ReleaseCompiler } from '@/application/platform/ports/release-compiler'
import type { ReferenceScope } from '@/domain/platform/catalog/price-revision'
import { ImportReferenceFile } from '@/application/platform/use-cases/catalog/import-reference-file'
import { ApproveChangeSet } from '@/application/platform/use-cases/publication/approve-change-set'
import { CreateChangeSet } from '@/application/platform/use-cases/publication/create-change-set'
import { PublishCatalogRelease } from '@/application/platform/use-cases/publication/publish-catalog-release'
import { SubmitChangeSet } from '@/application/platform/use-cases/publication/submit-change-set'
import { ValidateChangeSet } from '@/application/platform/use-cases/publication/validate-change-set'
import { warningKeyOf } from '@/domain/platform/publication/change-set'
import { DbReleaseDocumentSource } from '@/infrastructure/db/repositories/release-document-source'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { ReferencePriceFileParser } from '@/infrastructure/import/reference-price-file-parser'
import {
  DocumentReleaseCompiler,
  EngineImpactEstimator,
} from '@/infrastructure/publication/release-compiler'
import {
  CHANGE_SET_CSV,
  changeSetContext,
  createChangeSetFixture,
  type ChangeSetFixture,
} from './change-set-fixture'
import { ORG_ID, USER_ID } from './platform-db'

export const WORKBOOK_RELEASE = '2026-06-workbook'
export const ORGANIZATION_SCOPE = { kind: 'organization', organizationId: ORG_ID } as const

/**
 * 번들 기준 버전(스키마 2)에는 가격 선택(priceSelection)이 없어, 실제 컴파일러는 조직 계약 문서를 만들 수 없다(2C 2-4
 * 기록). 따라서 조직 계약은 문서를 공개 형식으로 컴파일하고, 범위·기반 버전·정책은 발행 기록에 그대로 저장한다.
 */
export function publicShapeCompiler(inner: ReleaseCompiler): ReleaseCompiler {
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

export interface PublicationFixture {
  readonly fixture: ChangeSetFixture
  /** 가격 파일을 입력하고, 가격 게시자가 검증·승인·발행한 버전 ID를 반환한다. */
  publish(request: {
    readonly scope: ReferenceScope
    readonly csv?: string
    readonly baseReleaseId: string
    readonly expectedCurrentReleaseId: string | null
    readonly contractPolicy?: 'contract_required' | 'contract_then_public'
  }): Promise<string>
}

/**
 * 공개·조직 가격 출처를 등록하고, 가격 게시 역할을 부여한 시험 DB를 만든다. 공개 발행은 실제 컴파일러를, 조직 계약
 * 발행은 공개 형식 컴파일러를 사용한다.
 */
export async function createPublicationFixture(): Promise<PublicationFixture> {
  const fixture = await createChangeSetFixture()
  const publicSource = randomUUID()
  const organizationSource = randomUUID()
  await fixture.database.client.query(
    `insert into catalog_sources (id,kind,scope_key,organization_id,connector_type,parser_version,enabled,freshness_hours)
     values ($1,'price','public',null,'manual_upload','price-file/1',true,24),
            ($2,'price',$3,$4,'manual_upload','price-file/1',true,24)`,
    [publicSource, organizationSource, 'org:' + ORG_ID.toLowerCase(), ORG_ID],
  )
  await fixture.database.client.query(
    "insert into platform_roles (user_id,role,source) values ($1,'price_publisher','environment')",
    [USER_ID],
  )
  const compilerFor = (scope: ReferenceScope) => {
    const source = new DbReleaseDocumentSource(fixture.database.db)
    const real = new DocumentReleaseCompiler(source)
    return {
      compiler: scope.kind === 'public' ? real : publicShapeCompiler(real),
      estimator: new EngineImpactEstimator(source, new Sha256Hasher()),
    }
  }
  async function importCsv(scope: ReferenceScope, csv: string): Promise<readonly ChangeInput[]> {
    const importer = new ImportReferenceFile({
      ...fixture.deps(),
      parser: new ReferencePriceFileParser(),
    })
    const prepared = await importer.prepare({
      sourceId: scope.kind === 'public' ? publicSource : organizationSource,
      format: 'csv',
      fileName: 'prices.csv',
      bytes: new TextEncoder().encode(csv),
    })
    const result = await importer.execute(changeSetContext(), prepared)
    const rows = await fixture.database.client.query<{ id: string }>(
      `select id from staged_records where run_id=$1 and not (issues @> '[{"severity":"blocking"}]')
        order by nullif(regexp_replace(row_location,'[^0-9]','','g'),'')::bigint`,
      [result.runId],
    )
    return rows.rows.map((row) => ({ kind: 'candidate', candidateId: row.id }))
  }
  return {
    fixture,
    async publish({
      scope,
      csv = CHANGE_SET_CSV,
      baseReleaseId,
      expectedCurrentReleaseId,
      contractPolicy,
    }) {
      const created = await new CreateChangeSet(fixture.deps()).execute(changeSetContext(), {
        scope,
        baseReleaseId,
        ...(scope.kind === 'organization'
          ? { contractPolicy: contractPolicy ?? 'contract_then_public' }
          : {}),
        changes: await importCsv(scope, csv),
      })
      const validator = new ValidateChangeSet({ ...fixture.deps(), ...compilerFor(scope) })
      const validated = await validator.execute(
        changeSetContext(),
        await validator.prepare(changeSetContext(), {
          changeSetId: created.id,
          expectedRevisionId: created.revision.id,
        }),
      )
      const submitted = await new SubmitChangeSet(fixture.deps()).execute(changeSetContext(), {
        changeSetId: created.id,
        expectedRevisionId: validated.revision.id,
      })
      const approved = await new ApproveChangeSet({
        ...fixture.deps(),
        requireSeparateApprover: false,
      }).execute(changeSetContext(), {
        changeSetId: submitted.id,
        expectedRevisionId: submitted.revision.id,
        contentHash: submitted.revision.contentHash,
        validationHash: submitted.revision.validation!.validationHash,
        acknowledgedWarnings: submitted.revision.validation!.issues.map(warningKeyOf),
      })
      const publisher = new PublishCatalogRelease({
        ...fixture.deps(),
        compiler: compilerFor(scope).compiler,
      })
      const request = {
        changeSetId: approved.id,
        expectedRevisionId: approved.revision.id,
        expectedCurrentReleaseId,
      }
      const published = await publisher.execute(
        changeSetContext(),
        await publisher.prepare(changeSetContext(), request),
      )
      return published.releaseId
    },
  }
}
