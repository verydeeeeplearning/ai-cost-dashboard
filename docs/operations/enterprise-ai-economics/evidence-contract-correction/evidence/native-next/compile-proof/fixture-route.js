export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
async function dispatch(request) {
  const bridge = globalThis[Symbol.for('enterprise.evidence.contract-correction.native.next.synthetic.route')]
  if (!bridge) return Response.json({code:'SYNTHETIC_BRIDGE_UNAVAILABLE'}, {status:503})
  return bridge(request)
}
export const GET = dispatch
export const POST = dispatch
