/** Next.js 16 Route Handler의 형식이다. 경로 인자(params)는 Promise로 전달된다. */
export type RouteHandler = (
  request: Request,
  context: { readonly params: Promise<Readonly<Record<string, string | string[]>>> },
) => Promise<Response>

export interface RouteResponse {
  readonly status: number
  readonly headers: Headers
  readonly body: unknown
}

/** Route Handler에 요청과 경로 인자를 전달하고, 상태, 머리글, JSON 본문을 반환한다. */
export async function callRoute(
  handler: RouteHandler,
  request: Request,
  params: Readonly<Record<string, string | string[]>> = {},
): Promise<RouteResponse> {
  const response = await handler(request, { params: Promise.resolve(params) })
  const text = await response.text()
  return {
    status: response.status,
    headers: response.headers,
    body: text === '' ? null : (JSON.parse(text) as unknown),
  }
}
