import { ApplicationError } from '@/application/errors'
import type {
  ReferenceRelease,
  ScopedRelease,
} from '@/application/reference-data/reference-release'
import { defaultWorkloadSetId, scopeRelease } from '@/application/reference-data/scope-release'

/**
 * 릴리스에 업무 묶음을 적용한다. 업무 묶음을 지정하지 않으면 릴리스의 첫 번째 묶음을 사용한다.
 * 릴리스에 없는 업무 묶음이면 WORKLOAD_SET_NOT_FOUND 오류로 거부한다.
 */
export function scopedReleaseOf(release: ReferenceRelease, workloadSetId?: string): ScopedRelease {
  const id = workloadSetId ?? defaultWorkloadSetId(release)
  const scoped = id === undefined ? undefined : scopeRelease(release, id)
  if (scoped === undefined) {
    throw new ApplicationError(
      'WORKLOAD_SET_NOT_FOUND',
      `기준정보 릴리스에 업무 묶음이 없다: ${id ?? '(기본 묶음 없음)'}`,
    )
  }
  return scoped
}
