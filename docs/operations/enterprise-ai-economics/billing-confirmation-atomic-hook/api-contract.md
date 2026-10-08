# 같은 transaction 연결 계약

신규 port는 `src/application/platform/ports/billing-confirmation-signals.ts`다.

```ts
interface BillingConfirmationSignals {
  confirmed(context: RequestContext, change: BillingConfirmationChange): Promise<void>
}
```

`change`는 저장소에서 다시 읽은 `confirmedImport`, 확정에 포함된 `records`, 이 확정에서 생성한 `heads`, 서버 대체 계획의 `replacedImportIds`다. 자료 모드·업무·적용 조건은 caller 라벨 대신 불변 mapping/admission으로 대사한다. 서로 다른 출처/기간/조직은 영향을 받았다고 추정하지 않는다.

통합 연결은 `new DrizzleUnitOfWork(database, transactionDb => sink)`다. sink는 `createObservationTransactionalPorts(transactionDb)`와 동일 transaction의 typed mapping reader를 사용한다. Observations.revise의 optionalTransaction으로 전달하면 nested transaction을 만들지 않는다. 같은 condition/target/oldImport/newImport는 기존 natural-key dedup을 사용한다. 새 신호는 open, 새 평가 연결은 null이며 과거 Economic1/TC/예산 문서를 수정하지 않는다.

factory 미등록 상태의 기존 플랫폼 청구는 전사 매핑 소비를 주장하지 않는다. production mapping adapter 도착 후 공통 구성에서 등록하고 실제 source 권리·자료 모드 admission·등록 감사 실패 rollback을 검증해야 한다.
