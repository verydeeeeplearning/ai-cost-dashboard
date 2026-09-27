# 플랫폼 운영 문서

**상태**: 초안(2B 단계 1). 단계를 진행하면서, 절차를 추가하고, 단계 7에서 완성한다.
**관련 계획**: [2B 계획](../plans/PLAN_phase2b-platform.md)의 '환경과 설정, 운영' 절

## 마이그레이션 규칙

마이그레이션은 앞으로만 적용하고, 테이블, 열, 인덱스, 트리거를 추가하는 변경만 포함한다. 따라서 코드를 이전 배포로 되돌려도 추가한 테이블은 사용되지 않은 채 남고, 이전 코드는 계속 동작한다. 또한 이미 적용한 마이그레이션 파일은 수정하지 않는다. drizzle-orm의 적용 함수는 적용 기록(`drizzle.__drizzle_migrations`)의 시각만 비교하므로, 적용한 파일을 수정해도 운영 DB에는 다시 적용되지 않기 때문이다.

| 변경 | 작성 방법 |
|------|-----------|
| 테이블, 열, 일반 인덱스 | Drizzle 스키마(`src/infrastructure/db/schema/`)에 선언하고, `pnpm db:generate`로 SQL을 만든다 |
| 부분 인덱스, CHECK 제약 | Drizzle 스키마에 선언한다(`drizzle-kit generate`가 SQL을 만든다) |
| 트리거, 트리거 함수, 지연 확인 외래키(`DEFERRABLE INITIALLY DEFERRED`) | Drizzle 스키마가 표현하지 않으므로, 생성한 SQL 파일에 직접 작성한다. 스키마 변경 없이 직접 작성하는 SQL만 필요하면, `pnpm exec drizzle-kit generate --custom --name=<이름>`으로 빈 파일을 만든다 |

직접 작성한 부분은 파일마다 `-- [직접 작성]` 주석으로 시작하고, 생성한 부분과 구분한다. 또한 직접 작성한 문장 사이에는 `--> statement-breakpoint`를 추가한다. PGlite의 적용 함수는 구분한 문장을 1개씩 실행하므로, 구분하지 않은 여러 문장은 테스트 DB에서 실패한다. 예를 들어 `drizzle/0000_foundation.sql`은 트리거 함수 2개를 `--> statement-breakpoint`로 구분한다.

### 확인 명령

| 명령 | 확인 내용 |
|------|-----------|
| `pnpm db:check` | 먼저 `drizzle-kit check`가 마이그레이션 기록의 충돌을 확인한다. 다음으로 `scripts/db-drift-check.ts`가 마이그레이션 폴더를 복사한 작업 폴더에 `drizzle-kit generate`를 실행하고, 새 SQL 파일이 생기면, 실패한다(스키마 변경 누락) |
| `pnpm test` | 파일 이름 형식(`NNNN_snake_case.sql`), 번호, journal 시각의 순서를 확인하고(`migration-order.test.ts`), 모든 마이그레이션을 빈 PGlite DB에 적용한다(`migrations.test.ts`) |

### 적용 기록

운영과 미리보기 DB의 적용 기록은 `drizzle` 스키마의 `__drizzle_migrations` 테이블에 있다. 적용 함수는 기록의 마지막 시각보다 늦은 journal 항목만 적용하므로, journal 시각이 감소하는 파일은 오류 없이 적용되지 않는다. 따라서 여러 작업 브랜치에서 만든 마이그레이션을 병합한 뒤 번호나 시각의 순서가 맞지 않으면, 나중에 만든 마이그레이션을 삭제하고, `pnpm db:generate`로 다시 만든 뒤 순서 테스트를 실행한다.
