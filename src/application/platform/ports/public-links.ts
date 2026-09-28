import type { PublicLink } from '@/domain/platform/sharing/public-link'
import type { CursorPage } from './project-repositories'

export interface StoredPublicLink extends PublicLink {
  readonly organizationId: string
}
export interface PublicLinkRepository {
  insert(link: StoredPublicLink): Promise<void>
  revoke(link: StoredPublicLink): Promise<boolean>
  findInOrganizations(
    id: string,
    organizationIds: readonly string[],
    lock?: boolean,
  ): Promise<StoredPublicLink | null>
  findActiveByHash(hash: string): Promise<StoredPublicLink | null>
  countActive(organizationId: string, revisionId: string): Promise<number>
  listByRevision(organizationId: string, revisionId: string): Promise<readonly StoredPublicLink[]>
  listByOrganization(
    organizationId: string,
    status: 'active' | 'revoked' | 'all',
    limit: number,
    cursor?: string | null,
  ): Promise<CursorPage<StoredPublicLink>>
}
