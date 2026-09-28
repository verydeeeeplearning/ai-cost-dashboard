import { describe, expect, it } from 'vitest'
import { projectUserRef } from '@/application/platform/use-cases/projects/project-mappers'
import {
  createProjectFakes,
  PROJECT_USER,
  PROJECT_NOW,
} from '../../../support/platform-project-fakes'
describe('저장 기록의 사용자 이름', () => {
  it('이름이 없는 활성 계정과 삭제한 계정을 구분한다', async () => {
    const f = createProjectFakes()
    f.identity.users[0] = { ...f.identity.users[0]!, displayName: null }
    expect(await f.unitOfWork.run((tx) => projectUserRef(tx, PROJECT_USER))).toMatchObject({
      displayName: null,
      isDeleted: false,
    })
    f.identity.users[0] = { ...f.identity.users[0]!, deletedAt: PROJECT_NOW }
    expect(await f.unitOfWork.run((tx) => projectUserRef(tx, PROJECT_USER))).toMatchObject({
      displayName: null,
      isDeleted: true,
    })
  })
})
