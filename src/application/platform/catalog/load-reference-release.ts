import { ApplicationError, failure, success, type Result } from '@/application/errors'
import type { Hasher } from '@/application/ports/hasher'
import { contentHash } from '@/application/platform/catalog/content-hash'
import type { ReferenceReleaseParser } from '@/application/platform/ports/reference-release-parser'
import type {
  ReferenceReleaseStore,
  StoredReferenceRelease,
} from '@/application/platform/ports/reference-release-store'

export interface LoadReferenceReleaseInput {
  readonly releaseDocument: unknown
  readonly catalogDocument: unknown
  /** true이면 누락한 초기 포인터를 추가하며, 기존 포인터는 옮기지 않는다. */
  readonly isDefault: boolean
}

export interface LoadReferenceReleaseResult {
  readonly status: 'added' | 'unchanged'
  /** 추가한 경우에만 배포 절차가 기록하는 감사 동작이다. */
  readonly auditAction: 'reference_release.loaded' | null
  readonly initialPointerCreated: boolean
}

export interface LoadReferenceReleaseDependencies {
  readonly store: ReferenceReleaseStore
  readonly parser: ReferenceReleaseParser
  readonly hasher: Hasher
}

/** U6: 기준정보 원문을 검증한 뒤 내용 변경을 거부하며, 릴리스와 모델 목록을 함께 적재한다. */
export class LoadReferenceRelease {
  constructor(private readonly dependencies: LoadReferenceReleaseDependencies) {}

  async execute(input: LoadReferenceReleaseInput): Promise<Result<LoadReferenceReleaseResult>> {
    try {
      const release = this.dependencies.parser.parseRelease(input.releaseDocument)
      await this.dependencies.parser.parseCatalog(
        release.releaseId,
        input.catalogDocument,
        input.releaseDocument,
      )
      const [releaseHash, catalogHash] = await Promise.all([
        contentHash(input.releaseDocument, this.dependencies.hasher),
        contentHash(input.catalogDocument, this.dependencies.hasher),
      ])
      const value = await this.dependencies.store.transaction(async (store) => {
        const current = await store.find(release.releaseId)
        const inserted =
          current === null
            ? await store.insert(
                {
                  ...release,
                  content: input.releaseDocument,
                  contentHash: releaseHash,
                  loadedBySource: 'bundle',
                },
                {
                  releaseId: release.releaseId,
                  content: input.catalogDocument,
                  contentHash: catalogHash,
                },
              )
            : false
        const stored = inserted ? null : (current ?? (await store.find(release.releaseId)))
        if (!inserted && !sameContent(stored, releaseHash, catalogHash)) {
          throw new ApplicationError(
            'REFERENCE_DATA_CONFLICT',
            `같은 릴리스 ID에 다른 내용이 이미 있다: ${release.releaseId}`,
          )
        }
        const initialPointerCreated = input.isDefault
          ? await store.ensureInitialDefault(release.releaseId)
          : false
        return {
          status: inserted ? 'added' : 'unchanged',
          auditAction: inserted ? 'reference_release.loaded' : null,
          initialPointerCreated,
        } as const
      })
      return success(value)
    } catch (error) {
      if (error instanceof ApplicationError) {
        return failure(error)
      }
      throw error
    }
  }
}

function sameContent(
  stored: StoredReferenceRelease | null,
  releaseHash: string,
  catalogHash: string,
): boolean {
  return (
    stored?.scope === 'public' &&
    stored.releaseHash === releaseHash &&
    stored.catalogHash === catalogHash
  )
}
