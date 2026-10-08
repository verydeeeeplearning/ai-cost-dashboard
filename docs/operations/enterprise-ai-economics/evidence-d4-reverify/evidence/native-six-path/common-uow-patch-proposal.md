# 공통 UoW 직렬화 경합 후 권리 거부 응답 보완 제안

제품 파일은 독립 검증 담당이 수정하지 않았습니다. 다음은 통합 담당 소유의 구체적 제안입니다.

현상: d4b44b63c33f37fb3ab61cac283b50d81ad7423a에서 actual PostgreSQL16.14의 A/B 연결(PID57/58)을 사용했습니다. A repeatable-read snapshot을 연 직후 B가 current read/process/internal_report 권리 head의 denied 개정을 CAS로 commit했습니다. decision.create/revise/preview/freeze/record, portfolio.decision 여섯 경로 모두 첫 A callback의 source control FOR UPDATE에서 SQLSTATE40001을 냈고 HTTP503 STORAGE_UNAVAILABLE을 반환했습니다. 업무·감사·성공 멱등 key·과거 고정 binding은 불변, 913725 canary는 부재입니다. 따라서 confidentiality/atomic rollback 위반으로 보고하지 않습니다. 기존 엄격403/404 거부 응답 oracle의 여섯 FAIL입니다.

제안 대상: src/infrastructure/db/enterprise-unit-of-work.ts
기존 Export UoW의 8b 수리와 동일하게 40001에만 최대2회 재시도(총3 attempts)하고 매번 전체 DB transaction을 새로 엽니다. readSnapshot과 source rights guard의 의미는 그대로 둡니다. transaction callback 안의 current-access/rights 검사, 업무 저장, 감사, idempotency.complete를 함께 rollback하고 다시 실행합니다. 다른 오류·403 권리 거부·CAS stale 오류는 재시도하지 않습니다.

```diff
+import { classifyDatabaseError } from './errors'

-  writeSnapshot<T>(work: (tx: EnterpriseTransactionalPorts) => Promise<T>): Promise<T> {
-    return this.database.transaction(async (transaction) => {
-      const db = transaction as unknown as PlatformDatabase
-      await db.execute(sql`set transaction isolation level repeatable read read write`)
-      return work(createEnterpriseTransactionalPorts(db))
-    })
+  async writeSnapshot<T>(work: (tx: EnterpriseTransactionalPorts) => Promise<T>): Promise<T> {
+    for (let attempt = 0; ; attempt++) {
+      try {
+        return await this.database.transaction(async (transaction) => {
+          const db = transaction as unknown as PlatformDatabase
+          await db.execute(sql`set transaction isolation level repeatable read read write`)
+          return work(createEnterpriseTransactionalPorts(db))
+        })
+      } catch (error) {
+        const conflict = classifyDatabaseError(error)
+        if (attempt >= 2 || conflict.kind !== 'retryable_conflict' || conflict.code !== '40001')
+          throw error
+      }
+    }
   }
```

이 제안은 아직 구현·검증되지 않았습니다. 적용 담당이 callback 내 외부 부작용이 없는지 확인해야 합니다. 현재 로컬 fixture는 B commit을 한 번만 실행하고 retry에서 다시 회수하지 않도록 armed 상태를 닫습니다. 기존 run()은 writeSnapshot()에 위임하므로 replay beforeReplay에도 같은 fresh transaction이 필요합니다.

적용 후 검증:
- 신규 evidence-d4-native-rights.test.ts 12시험의 기존 기대를 그대로 유지하여12PASS 요구.
- A stale snapshot 여섯 경합마다 writeCallbacks2/Bcommits1/current-head denied를 확인하고 원래 원문·capture rights·고정 binding·업무·감사·성공key hash 불변을 유지.
- 기존 evidence-rights-guard-postfix.test.ts actual native1PASS 유지.
- 원래 PGlite source-rights7 및 provider8 회귀 유지.
- 권리 불변40001 일반경합에서 총3회 제한, non40001 재시도 금지, audit/idempotency atomic UoW 시험 추가는 통합 담당 범위.
