/** 조회·추적 메타데이터와 자신의 ID/해시를 제외한 불변 성능 내용이다. */
export function modelPerformanceContentOf<
  T extends {
    readonly snapshotId: string
    readonly contentHash: string
    readonly source: { readonly retrievedAt: string; readonly request: unknown }
  },
>(snapshot: T) {
  const content = Object.fromEntries(
    Object.entries(snapshot).filter(
      ([key]) => !['snapshotId', 'contentHash', 'source'].includes(key),
    ),
  )
  const source = Object.fromEntries(
    Object.entries(snapshot.source).filter(([key]) => !['retrievedAt', 'request'].includes(key)),
  )
  return { ...content, source }
}
