/** 대상 ID와 허용한 조직 ID로만 조회하는 저장소의 공통 계약이다. */
export interface OrganizationScopedRepository<T extends { readonly organizationId: string }> {
  findInOrganizations(id: string, organizationIds: readonly string[]): Promise<T | null>
}
