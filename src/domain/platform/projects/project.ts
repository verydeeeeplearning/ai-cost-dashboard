import { PlatformDomainError } from '@/domain/platform/platform-error'

export type ProjectStatus = 'active' | 'archived'
export type ProjectCurrency = 'USD' | 'KRW'

export interface Project {
  readonly id: string
  readonly organizationId: string
  readonly name: string
  readonly purpose: string
  readonly client: string
  readonly defaultCurrency: ProjectCurrency
  readonly status: ProjectStatus
}

/** 프로젝트의 사용자 입력 3개를 저장 전에 공백과 길이 기준으로 확인한다. */
export function normalizeProjectFields(name: string, purpose: string, client: string) {
  const result = { name: name.trim(), purpose: purpose.trim(), client: client.trim() }
  if (
    result.name.length < 1 ||
    result.name.length > 100 ||
    result.purpose.length > 500 ||
    result.client.length > 100
  ) {
    throw new PlatformDomainError('VALIDATION_FAILED', '프로젝트 입력의 길이를 확인한다.')
  }
  return result
}

/** 보관한 프로젝트에는 새 시나리오와 개정본을 저장할 수 없다. */
export function assertProjectWritable(project: { readonly status: ProjectStatus }): void {
  if (project.status === 'archived') {
    throw new PlatformDomainError('PROJECT_ARCHIVED', '보관한 프로젝트에는 저장할 수 없다.')
  }
}

export function archiveProject<T extends { readonly status: ProjectStatus }>(
  project: T,
): Omit<T, 'status'> & { readonly status: 'archived' } {
  return { ...project, status: 'archived' }
}

export function restoreProject<T extends { readonly status: ProjectStatus }>(
  project: T,
): Omit<T, 'status'> & { readonly status: 'active' } {
  return { ...project, status: 'active' }
}
