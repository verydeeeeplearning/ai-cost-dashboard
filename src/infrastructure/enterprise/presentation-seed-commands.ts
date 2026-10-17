import 'server-only'
import { z } from 'zod'
import type { Hasher } from '@/application/ports/hasher'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError, type PlatformErrorCode } from '@/application/platform/platform-errors'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { assertEnterpriseScope, assertEnterpriseUuid } from '@/domain/enterprise/context'
import type { RouteHandler } from '@/infrastructure/http/route'
import { ERROR_RESPONSES } from '@/infrastructure/http/responses'

export function createPresentationSeedCommands(
  hasher: Hasher,
  input: EnterpriseScope & {
    readonly sessionId: string
    readonly datasetVersion: string
    readonly origin: string
    readonly commandNamespace?: string
  },
) {
  assertEnterpriseScope(input)
  assertEnterpriseUuid(input.sessionId, 'sessionId')
  if (
    input.commandNamespace !== undefined &&
    !/^[a-zA-Z0-9:_-]{1,100}$/.test(input.commandNamespace)
  )
    throw new PlatformError('MALFORMED_REQUEST')
  if (input.dataMode !== 'demo') throw new PlatformError('FORBIDDEN')
  let origin: URL
  try {
    origin = new URL(input.origin)
  } catch {
    throw new PlatformError('ORIGIN_MISMATCH')
  }
  if (
    origin.protocol !== 'http:' ||
    !['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname) ||
    origin.username ||
    origin.password ||
    origin.pathname !== '/' ||
    origin.search ||
    origin.hash
  )
    throw new PlatformError('ORIGIN_MISMATCH')
  const organizationId = input.organizationId.toLowerCase()
  const stable = async (kind: string, key: string) => {
    const hash = await hasher.sha256Hex(
      canonicalJson({
        purpose: 'enterprise-presentation-services/1',
        organizationId,
        dataMode: 'demo',
        sessionId: input.sessionId.toLowerCase(),
        version: input.datasetVersion,
        ...(input.commandNamespace === undefined
          ? {}
          : { commandNamespace: input.commandNamespace }),
        kind,
        key,
      }),
    )
    if (!/^[a-f0-9]{64}$/.test(hash)) throw new PlatformError('INTEGRITY_VIOLATION')
    return hash
  }
  const send = async (
    handler: RouteHandler,
    path: string,
    params: Record<string, string>,
    body: unknown,
    kind: string,
    key: string,
  ): Promise<unknown> => {
    const endpoint = new URL(path, origin)
    const evidenceContext = z
      .object({
        context: z.object({
          scope: z.literal('organization'),
          organizationId: z.uuid(),
          dataMode: z.literal('demo'),
        }),
      })
      .safeParse(body)
    const organizationPath =
      endpoint.pathname.startsWith(`/api/organizations/${organizationId}/enterprise/`) &&
      params.organizationId?.toLowerCase() === organizationId
    if (organizationPath) {
      const tcaPath = `/api/organizations/${organizationId}/enterprise/tca-evaluations`
      const tca = z
        .object({
          scenario: z.object({
            schemaVersion: z.literal(7),
            tca: z.object({ organizationId: z.uuid(), dataMode: z.literal('demo') }),
          }),
        })
        .safeParse(body)
      const validMode =
        endpoint.pathname === tcaPath || endpoint.pathname === `${tcaPath}/preview`
          ? tca.success && tca.data.scenario.tca.organizationId.toLowerCase() === organizationId
          : z.object({ dataMode: z.literal('demo') }).safeParse(body).success
      if (!validMode) throw new PlatformError('DATA_MODE_MISMATCH')
    }
    const evidencePath =
      endpoint.pathname.startsWith('/api/enterprise/evidence/') &&
      evidenceContext.success &&
      evidenceContext.data.context.organizationId.toLowerCase() === organizationId
    if (
      endpoint.origin !== origin.origin ||
      endpoint.search ||
      endpoint.hash ||
      (!organizationPath && !evidencePath)
    )
      throw new PlatformError('ORIGIN_MISMATCH')
    const response = await handler(
      new Request(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: endpoint.origin,
          Authorization: 'Bearer presentation-local-seed',
          'Idempotency-Key': await stable(kind, key),
        },
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve(params) },
    )
    const value: unknown = await response.json()
    if (!response.ok) {
      const error = z.object({ code: z.string() }).safeParse(value)
      const code =
        error.success && Object.hasOwn(ERROR_RESPONSES, error.data.code)
          ? (error.data.code as PlatformErrorCode)
          : 'INTERNAL_ERROR'
      throw new PlatformError(
        code,
        `자료 준비 명령 ${kind} (${key})을 완료하지 못했습니다: ${code}.`,
      )
    }
    return value
  }
  return { stable, send }
}
