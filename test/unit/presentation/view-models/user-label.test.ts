import { describe, expect, it } from 'vitest'
import { userDisplayName } from '@/presentation/view-models/user-label'
describe('사용자 이름 표시', () => {
  it('이름이 비어 있어도 활성 계정을 삭제한 계정으로 표시하지 않는다', () => {
    expect(userDisplayName({ displayName: null, isDeleted: false })).toBe('이름 없음')
    expect(userDisplayName({ displayName: null, isDeleted: true })).toBe('삭제된 사용자')
    expect(userDisplayName({ displayName: '작성자', isDeleted: false })).toBe('작성자')
  })
})
