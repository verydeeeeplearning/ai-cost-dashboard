import { describe, expect, it } from 'vitest'
import { authorizedParties } from '@/infrastructure/auth/authorized-parties'

describe('Clerk 세션의 허용 출처', () => {
  it('Vercel 주소에 https를 붙이고, 중복을 제거한다', () => {
    expect(
      authorizedParties({
        VERCEL_ENV: 'preview',
        VERCEL_PROJECT_PRODUCTION_URL: 'dashboard.vercel.app',
        VERCEL_URL: 'preview.vercel.app',
        VERCEL_BRANCH_URL: 'preview.vercel.app',
      }),
    ).toEqual(['https://dashboard.vercel.app', 'https://preview.vercel.app'])
  })

  it('Vercel 환경이 없을 때만 개발 포트의 localhost와 127.0.0.1을 허용한다', () => {
    const local = authorizedParties({})
    expect(local).toEqual([
      'http://localhost:3000',
      'http://127.0.0.1:3000',
      'http://localhost:3100',
      'http://127.0.0.1:3100',
      'http://localhost:3200',
      'http://127.0.0.1:3200',
    ])
    expect(authorizedParties({ VERCEL_ENV: 'production' })).toEqual([])
  })

  it('주소에 경로나 계정 정보가 있으면, 허용 목록에 추가하지 않는다', () => {
    expect(
      authorizedParties({
        VERCEL_ENV: 'preview',
        VERCEL_URL: 'preview.vercel.app/path',
        VERCEL_BRANCH_URL: 'user@preview.vercel.app',
      }),
    ).toEqual([])
  })
})
