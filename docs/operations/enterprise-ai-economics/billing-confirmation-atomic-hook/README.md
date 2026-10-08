# 청구 확정과 후속 신호의 원자 hook

`ConfirmBillingImport`는 원천 행 포함·확정과 head 교체 후 저장소에서 확정 배치와 포함 행을 다시 읽고, 같은 transaction의 `billingConfirmationSignals.confirmed(context, change)`를 호출한다. 실패를 무시하지 않는다. 신호 기록 뒤 청구 감사가 실패해도 원천과 신호를 함께 rollback한다. 이 함수는 caller의 자료 모드·서비스 라벨을 받지 않는다.

`DrizzleUnitOfWork(database, confirmationSignalsFactory?)`의 factory에는 이미 시작한 부모 transaction DB를 전달한다. `createObservationTransactionalPorts(transactionDb)`는 같은 DB의 strict 저장소·현재 접근·source 권리·등록 감사를 조립하고 새 transaction을 만들지 않는다. Observation UoW도 같은 helper를 재사용한다. 기존 청구·fixture의 port 호환은 유지한다.

격리 정식 migration PGlite의 세 시험이 PASS다. 실제 합성 후속 조건에 원자 신호를 쓰고, 같은 사건 자연키를 다시 처리해도 신호와 감사는 한 번만 저장했다. 신호를 쓴 뒤 sink 실패와 등록 신호 후 청구 감사 실패에서 head·신호·감사·배치 상태·원래 행을 대사했다. 고정 영향 대상은 fixture로 주입했다. 이 결과가 production billing mapping/admission reader를 구현했다는 뜻은 아니다. 실제 고객 자료는 사용하지 않았다.

첫 RED는 원천 확정이 성공하지만 hook 호출이 0회였다. 구현 후 2 PASS / 1 FAIL의 포함 행 기대 오류를 보존했다. 미리보기 행의 `included`가 이미 true일 수 있으므로 false를 가정하지 않고 원래 전체 행과 대사하도록 시험을 바로잡았다. 최종 owning3 + 기존 청구/후속3파일9 = 고유4파일12 PASS, exit0이다. 타입, 소유6TS와 최종 시험의 ESLint warning0, Prettier, architecture1628/8340, 기존 engine artifact 검사가 통과했다. 중간 타입 오류 로그와 마지막 성공 로그도 함께 보존한다.

검증 명령·native JSON/로그는 [manifest](artifact-manifest.json)에 고정했다. UI 매핑 후속 `c118dd49→4cf3bff3`, `e7e3f0fd→93e765ef`를 수신했고 신규 source5/native31 manifest와 전체 보고47 Git blob bytes가 일치했다. UI worker의 owning107/합성 browser 결과를 전체 최신 gate로 승격하지 않는다.

다음 연결은 실제 고정 billing mapping/admission/영향 조건 reader와 production composition의 factory 등록이다. 매핑한 source에서 observation writer가 꺼졌거나 권리가 없으면 원천 교체도 실패해야 한다. 그 소비·독립 PG·Next 전체·V11/V14/55 전체는 미완료다. 공식180은 96 PASS / 0 FAIL / 84 PARTIAL을 유지한다. 운영 DB와 고객 연결은 보류다.
