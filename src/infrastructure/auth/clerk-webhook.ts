import 'server-only'
import { verifyWebhook } from '@clerk/nextjs/webhooks'
import type { NextRequest } from 'next/server'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  IdentityTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import { HandleClerkUserDeleted } from '@/application/platform/use-cases/identity/handle-clerk-user-deleted'
import { HandleClerkUserUpdated } from '@/application/platform/use-cases/identity/handle-clerk-user-updated'
import { defineRoute, type RouteDependencies, type RouteHandler } from '@/infrastructure/http/route'

export interface ClerkWebhookDependencies extends RouteDependencies {
  readonly unitOfWork: UnitOfWork<IdentityTransactionalPorts>
  readonly signingSecret: string | null
  readonly requestNow: () => Date
}

/** 서명 확인 뒤 처리하는 이벤트만 시스템 행위자로 저장한다. */
export function createClerkWebhookRoute(dependencies: ClerkWebhookDependencies): RouteHandler {
  const deleted = new HandleClerkUserDeleted(dependencies.unitOfWork)
  const updated = new HandleClerkUserUpdated(dependencies.unitOfWork)
  return defineRoute(
    {
      method: 'POST',
      route: '/api/webhooks/clerk',
      requires: ['database', 'auth'],
      handle: async (context) => {
        if (dependencies.signingSecret === null) throw new PlatformError('PLATFORM_NOT_CONFIGURED')
        let event: Awaited<ReturnType<typeof verifyWebhook>>
        try {
          // 공통 RouteContext는 표준 Request이고, 실제 Next.js 경로에서는 NextRequest가 전달된다.
          event = await verifyWebhook(context.request as NextRequest, {
            signingSecret: dependencies.signingSecret,
          })
        } catch {
          throw new PlatformError('WEBHOOK_SIGNATURE_INVALID')
        }
        const svixId = context.request.headers.get('svix-id')
        if (svixId === null || !/^[A-Za-z0-9_-]{1,200}$/.test(svixId)) {
          throw new PlatformError('WEBHOOK_SIGNATURE_INVALID')
        }
        dependencies.log(JSON.stringify({ event: 'clerk_webhook', eventType: event.type, svixId }))
        const data: unknown = event.data
        const now = dependencies.requestNow()
        if (event.type === 'user.deleted') {
          const clerkUserId = userId(data)
          await deleted.execute({ svixId, clerkUserId, requestId: context.requestId, now })
        } else if (event.type === 'user.updated') {
          const clerkUserId = userId(data)
          const profile = profileFromWebhook(data)
          await updated.execute({
            svixId,
            clerkUserId,
            ...profile,
            requestId: context.requestId,
            now,
          })
        }
        return { status: 200, body: { received: true } }
      },
    },
    dependencies,
  )
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function userId(data: unknown): string {
  const id = record(data)?.id
  if (typeof id !== 'string' || id.length === 0) throw new PlatformError('MALFORMED_REQUEST')
  return id
}

function profileFromWebhook(data: unknown): {
  readonly email: string | null
  readonly displayName: string | null
} {
  const user = record(data)
  if (user === null) throw new PlatformError('MALFORMED_REQUEST')
  const primaryId = user.primary_email_address_id
  const addresses = user.email_addresses
  const primary =
    typeof primaryId === 'string' && Array.isArray(addresses)
      ? addresses.map(record).find((address) => address?.id === primaryId)
      : null
  const verification = record(primary?.verification)
  const email =
    verification?.status === 'verified' && typeof primary?.email_address === 'string'
      ? primary.email_address
      : null
  const name = [user.first_name, user.last_name]
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .map((part) => part.trim())
    .join(' ')
  return { email, displayName: name || null }
}
