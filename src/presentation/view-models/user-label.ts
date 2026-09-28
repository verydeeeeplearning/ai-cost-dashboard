/** 계정 삭제는 삭제 표시로만 판단하며, 표시 이름이 비어 있는 활성 계정은 구분한다. */
export function userDisplayName(user: {
  readonly displayName: string | null
  readonly isDeleted?: boolean
}): string {
  return user.isDeleted === true ? '삭제된 사용자' : user.displayName?.trim() || '이름 없음'
}
