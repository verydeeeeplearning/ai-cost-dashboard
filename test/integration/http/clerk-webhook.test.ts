import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Webhook } from 'standardwebhooks'
import type { PlatformConfig } from '@/infrastructure/config/platform-config'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import { createClerkWebhookRoute } from '@/infrastructure/auth/clerk-webhook'
import { createTestDatabase, type TestDatabase } from '../../support/db'
import { callRoute } from '../../support/http'
import { ORG_ID, SECOND_USER_ID, USER_ID, seedPlatformIdentity } from '../../support/platform-db'

const signingSecret = `whsec_${Buffer.from('local-webhook-test-secret-32-bytes').toString('base64')}`
const signer = new Webhook(signingSecret)
const config: PlatformConfig = {
  database: { url: 'local-test', unpooledUrl: null, host: 'localhost', poolMax: 1 },
  auth: {
    publishableKey: 'pk_test_local',
    secretKey: 'sk_test_local',
    webhookSigningSecret: signingSecret,
  },
  required: [],
  platformAdminEmails: [],
}

function signedRequest(
  type: string,
  data: Record<string, unknown>,
  svixId: string,
  timestamp = new Date(),
): Request {
  const body = JSON.stringify({ object: 'event', type, data, timestamp: timestamp.getTime() })
  return new Request('https://example.test/api/webhooks/clerk', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'svix-id': svixId,
      'svix-timestamp': String(Math.floor(timestamp.getTime() / 1000)),
      'svix-signature': signer.sign(svixId, timestamp, body),
    },
    body,
  })
}

const updatedUser = (displayName: string) => ({
  id: 'clerk-user-2',
  primary_email_address_id: 'idn_primary',
  email_addresses: [
    {
      id: 'idn_primary',
      email_address: 'NEW@EXAMPLE.COM',
      verification: { status: 'verified' },
    },
  ],
  first_name: displayName,
  last_name: null,
})

describe('Clerk 웹훅 C3', () => {
  let database: TestDatabase
  let logs: string[]

  beforeEach(async () => {
    database = await createTestDatabase()
    await seedPlatformIdentity(database)
    logs = []
  })

  afterEach(async () => {
    await database.close()
  })

  function route() {
    return createClerkWebhookRoute({
      config,
      unitOfWork: new DrizzleUnitOfWork(database.db),
      signingSecret,
      requestId: () => 'request-webhook',
      now: () => performance.now(),
      requestNow: () => new Date(),
      log: (line) => logs.push(line),
    })
  }

  it('user.deleted는 이름과 이메일, 구성원 자격을 제거하고 감사 기록을 남긴다', async () => {
    const response = await callRoute(
      route(),
      signedRequest('user.deleted', { id: 'clerk-user-1' }, 'msg_deleted_1'),
    )
    expect(response).toMatchObject({ status: 200, body: { received: true } })
    const user = await database.client.query<{ email: string | null; display_name: string | null }>(
      'select email, display_name from users where id = $1',
      [USER_ID],
    )
    expect(user.rows[0]).toEqual({ email: null, display_name: null })
    expect(
      (await database.client.query<{ action: string }>('select action from audit_events')).rows.map(
        (row) => row.action,
      ),
    ).toContain('user.deleted')
  })

  it('마지막 관리자가 삭제되면, 가입 시각이 가장 이른 활성 구성원을 승격한다', async () => {
    await callRoute(route(), signedRequest('user.deleted', { id: 'clerk-user-1' }, 'msg_deleted_2'))
    const member = await database.client.query<{ roles: string[] }>(
      'select roles from memberships where organization_id = $1 and user_id = $2',
      [ORG_ID, SECOND_USER_ID],
    )
    expect(member.rows[0]?.roles).toEqual(['admin'])
  })

  it('계정 삭제는 멱등 응답의 프로필과 초대 이메일을 제거하고, 명령 기록은 유지한다', async () => {
    const body = {
      createdBy: { id: USER_ID, displayName: '관리자', isDeleted: false },
      user: { id: USER_ID, email: 'owner@example.com', displayName: '관리자' },
      invitation: {
        id: 'invitation-id',
        email: 'owner@example.com',
        roles: ['viewer'],
        invitedBy: { id: SECOND_USER_ID, displayName: '구성원', isDeleted: false },
      },
      memo: 'owner@example.com',
    }
    await database.client.query(
      "insert into idempotency_keys (actor_user_id,key,route,request_hash,status,response_status,response_body,expires_at) values ($1,'privacy-test-key','PATCH /api/organizations/:id/members/:userId',$2,'completed',200,$3,now()+interval '24 hours')",
      [SECOND_USER_ID, 'a'.repeat(64), JSON.stringify(body)],
    )
    await callRoute(
      route(),
      signedRequest('user.deleted', { id: 'clerk-user-1' }, 'msg_deleted_cache'),
    )
    const row = (
      await database.client.query<{
        response_body: typeof body
        status: string
        request_hash: string
      }>(
        "select response_body,status,request_hash from idempotency_keys where key='privacy-test-key'",
      )
    ).rows[0]!
    expect(row).toMatchObject({
      status: 'completed',
      request_hash: 'a'.repeat(64),
      response_body: {
        createdBy: { id: USER_ID, displayName: null, isDeleted: true },
        user: { id: USER_ID, email: null, displayName: null },
        invitation: { email: null, invitedBy: body.invitation.invitedBy },
        memo: body.memo,
      },
    })
  })

  it('삭제한 사용자의 이메일로 보낸 대기 초대는 이메일을 삭제하고 취소한다', async () => {
    const invitationId = '00000000-0000-4000-8000-000000000311'
    await database.client.query(
      `insert into invitations (id, organization_id, email, roles, status, invited_by, expires_at)
       values ($1, $2, 'owner@example.com', array['viewer']::text[], 'pending', $3,
               now() + interval '7 days')`,
      [invitationId, ORG_ID, SECOND_USER_ID],
    )
    await callRoute(route(), signedRequest('user.deleted', { id: 'clerk-user-1' }, 'msg_deleted_3'))
    const invitation = await database.client.query<{ email: string | null; status: string }>(
      'select email, status from invitations where id = $1',
      [invitationId],
    )
    expect(invitation.rows[0]).toEqual({ email: null, status: 'revoked' })
  })

  it('같은 svix-id의 두 번째 요청은 처리하지 않고 200을 반환한다', async () => {
    const handler = route()
    expect(
      await callRoute(handler, signedRequest('user.updated', updatedUser('첫 이름'), 'msg_same')),
    ).toMatchObject({ status: 200 })
    expect(
      await callRoute(handler, signedRequest('user.updated', updatedUser('두 번째'), 'msg_same')),
    ).toMatchObject({ status: 200 })
    const user = await database.client.query<{ display_name: string | null }>(
      'select display_name from users where id = $1',
      [SECOND_USER_ID],
    )
    expect(user.rows[0]?.display_name).toBe('첫 이름')
  })

  it('서명이 틀리거나 시각이 5분을 넘으면, 400 WEBHOOK_SIGNATURE_INVALID다', async () => {
    const invalid = signedRequest('user.updated', updatedUser('이름'), 'msg_invalid')
    invalid.headers.set('svix-signature', 'v1,invalid')
    const expired = signedRequest(
      'user.updated',
      updatedUser('이름'),
      'msg_expired',
      new Date(Date.now() - 6 * 60 * 1000),
    )
    for (const request of [invalid, expired]) {
      expect(await callRoute(route(), request)).toMatchObject({
        status: 400,
        body: { code: 'WEBHOOK_SIGNATURE_INVALID' },
      })
    }
  })

  it('user.updated는 확인된 이메일과 이름을 갱신한다', async () => {
    expect(
      await callRoute(
        route(),
        signedRequest('user.updated', updatedUser('새 이름'), 'msg_updated'),
      ),
    ).toMatchObject({ status: 200 })
    const user = await database.client.query<{ email: string | null; display_name: string | null }>(
      'select email, display_name from users where id = $1',
      [SECOND_USER_ID],
    )
    expect(user.rows[0]).toEqual({ email: 'new@example.com', display_name: '새 이름' })
  })

  it('user.updated의 기본 이메일이 확인되지 않았으면, 저장된 이메일을 비운다', async () => {
    const data = updatedUser('새 이름')
    data.email_addresses[0]!.verification.status = 'unverified'
    expect(
      await callRoute(route(), signedRequest('user.updated', data, 'msg_unverified')),
    ).toMatchObject({ status: 200 })
    expect(
      (
        await database.client.query<{ email: string | null }>(
          'select email from users where id = $1',
          [SECOND_USER_ID],
        )
      ).rows[0]?.email,
    ).toBeNull()
  })

  it('처리하지 않는 이벤트는 200을 반환하고 수신 ID를 기록하지 않는다', async () => {
    expect(
      await callRoute(route(), signedRequest('user.created', { id: 'clerk-new' }, 'msg_ignored')),
    ).toMatchObject({ status: 200, body: { received: true } })
    expect((await database.client.query('select svix_id from webhook_events')).rows).toEqual([])
  })

  it('로그에는 이벤트 종류와 svix-id만 넣고, 본문과 서명은 기록하지 않는다', async () => {
    await callRoute(route(), signedRequest('user.updated', updatedUser('비공개 이름'), 'msg_log'))
    const text = logs.join('\n')
    expect(text).toContain('user.updated')
    expect(text).toContain('msg_log')
    expect(text).not.toContain('NEW@EXAMPLE.COM')
    expect(text).not.toContain('비공개 이름')
    expect(text).not.toContain('svix-signature')
  })
})
