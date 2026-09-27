import { defineConfig } from 'drizzle-kit'

/**
 * drizzle-kit 설정이다. generate와 check는 DB에 연결하지 않으므로, 연결 주소가 없어도 실행할 수 있다. 앱은 마이그레이션을
 * drizzle-kit migrate가 아니라 scripts/db-deploy.ts(drizzle-orm의 적용 함수)로 적용한다.
 */
const directUrl = process.env.DATABASE_URL_UNPOOLED?.trim()

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/infrastructure/db/schema/index.ts',
  out: './drizzle',
  strict: true,
  verbose: true,
  ...(directUrl ? { dbCredentials: { url: directUrl } } : {}),
})
