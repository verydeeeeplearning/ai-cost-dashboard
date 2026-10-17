import { createRequire, Module } from 'node:module'
import { resolve } from 'node:path'
import { installUiNextHttpConfig } from '../../test/support/enterprise-ui-next-http-next-config'
import nextConfig from '../../next.config'
if (!process.env.REFERENCE_PIPELINE_QA_ID) throw new Error('격리 실행 ID가 필요합니다.')
process.env.DATABASE_URL = ''
process.env.DATABASE_URL_UNPOOLED = ''
process.env.CLERK_SECRET_KEY = 'sk_test_fixture'
process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY = 'pk_test_fixture'
process.env.VERCEL_OIDC_TOKEN = ''
process.env.NEXT_PUBLIC_CATALOG_MODE = 'http'
const root = process.cwd()
installUiNextHttpConfig(root, {
  ...nextConfig,
  distDir: `.data/enterprise-test-runs/${process.env.REFERENCE_PIPELINE_QA_ID}/reference-next`,
  webpack(config, options) {
    config.cache = false
    config.resolve.alias = { ...config.resolve.alias, '@clerk/nextjs$':resolve(root,'output/decision-next-20261012/clerk.tsx'), '@clerk/nextjs/server$':resolve(root,'output/reference-data-pipeline-20261015/qa-clerk-server.ts') }
    if (options.isServer && options.nextRuntime !== 'edge') {
      for (const [stem,source,target] of [
        ['server-container','src/infrastructure/config/server-container','test/support/enterprise-ui-next-http-container.ts'],
        ['client','src/infrastructure/db/client','test/support/enterprise-ui-next-http-database.ts'],
      ]) {
        const owning=resolve(root,source)
        config.plugins.push(new options.webpack.NormalModuleReplacementPlugin(new RegExp(`(?:^|[/\\\\])${stem}(?:\\.ts)?$`), (resource: {context:string;request:string}) => {
          const resolved=resolve(resource.context,resource.request)
          if (resource.request===`@/${source.slice(4)}` || resolved===owning || resolved===`${owning}.ts`) resource.request=resolve(root,target)
        }))
      }
    }
    return config
  },
})
const require=createRequire(import.meta.url),key=require.resolve('server-only'),stub=new Module(key)
stub.exports={};stub.loaded=true;require.cache[key]=stub
require('next/dist/server/node-environment')
void import('./qa-server')
