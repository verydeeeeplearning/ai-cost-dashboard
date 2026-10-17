# 선택·고정 명령의 명시 수용 경계

신규 시험은 `test/integration/http/enterprise/decision-selection-acceptance-boundaries.test.ts`입니다. 기존 workflow fixture 하나와 정상 case·preview·freeze·decision HTTP factory를 재사용합니다. SQL은 COUNT와 저장 bytes·hash를 읽는 독립 oracle로만 사용하며 자료를 만들거나 수정하지 않습니다.

기존 `decision-workflow-evaluation.test.ts`의 안건 head 변경 시험은 변경 이후 preview 자체를 거절합니다. DBE-28이 요구하는 정상 preview 이후의 변경과 freeze 충돌을 직접 증명하지는 않습니다. 기존 `acceptance-decision-lifecycle.test.ts`는 포트폴리오 선택 이후 승인·link·상업 계약 개정·관측 0건을 확인합니다. DBE-30의 검토 안건 선택과 지급·예산 전체 사건 0건은 별도 범위입니다. 따라서 같은 assertion을 복제하지 않고 아래 두 빈틈을 검증합니다.

- DBE-30은 정상 검토 평가에서 명시 select를 저장합니다. decision record 1건과 정확한 선택 대안을 확인하고, 투자 승인·승인 head·예산 기준선·allocation·link·상업 계약·계약 개정·계약 소비·계약 소비 개정·현금 사건·지급 분류를 전후 모두 0건으로 대사합니다. 기존 case·alternative·evaluation rows의 bytes와 hash를 보존하고 같은 선택 재전송도 새 사건을 만들지 않아야 합니다.
- DBE-28은 현재 고정 대안·TCA로 preview 200을 받은 뒤 정상 case revise 명령에서 같은 대안 entity의 이름을 명시 변경합니다. 새로운 alternative revision ID·hash·이름을 확인하고, 이전 preview의 fingerprint와 case revision으로 freeze가 409인지 확인합니다. 실패 이후 저장 rows가 개정 직후와 같고 과거 평가 GET도 원래 본문과 같아야 합니다.

`dbe28-30-선택경계-SQL-01`의 첫 실행은 1개 fixture·1개 파일·2건 PASS입니다. Vitest 14.08초, runner 23.74초이며 afterAll에서 fixture를 닫았습니다. 최초 실패는 없으므로 RED 실패 이력으로 기록하지 않습니다.

11종의 승인·예산·계약·지급 관련 table은 정상 선택 전후와 같은 선택 재전송 이후 모두 0건입니다. 정상 preview 200 이후 같은 alternative entity를 정상 개정하여 새 revision ID·hash·이름을 확인했습니다. 이전 preview의 고정 명령은 409이며 실패 이후 전체 저장 rows가 개정 직후와 같습니다. 과거 평가 GET 본문도 원래 평가와 같습니다.

제품 코드·기존 시험·공통 수용 원장·기존 manifest·엔진·0078은 변경하지 않았습니다. 실행 전 checkpoint는 `native/dbe28-30-source-before-sql-20261012-02/`이며 [명시 assertion 대사](dbe28-30-verified-20261012.csv)로 원문 expected와 연결합니다. 이 두 조건의 통과를 다른 218개 조건이나 전체 카드의 완료로 확대하지 않습니다.
