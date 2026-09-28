export interface PublicLink {
  readonly id: string
  readonly revisionId: string
  readonly tokenHash: string
  readonly createdBy: string
  readonly createdAt: Date
  readonly revokedBy: string | null
  readonly revokedAt: Date | null
}
export function revokePublicLink<T extends PublicLink>(link: T, userId: string, now: Date): T {
  return link.revokedAt ? link : Object.freeze({ ...link, revokedBy: userId, revokedAt: now })
}
