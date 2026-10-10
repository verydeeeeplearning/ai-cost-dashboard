# DWI-19 고정 품질 해석 정책

고정 서비스·품질 정의·측정 요구사항과 실제 원천의 `definitionKey`를 명시적으로 연결합니다. 정의 이름이나 최신 revision을 추측하지 않습니다. 같은 고정 조합의 정책 본문은 수정할 수 없으며, 철회 상태만 CAS로 추가합니다. 철회한 정책을 다시 등록해도 활성화하지 않습니다.

G05 모델 없이 고정 workflow와 기준안 TCA 자료에서 품질을 조회할 수 있습니다. 합성 SQL fixture의 관측 부분은 `92070 / (100000 - 1000) = 0.93`입니다. 이 값은 전체 모집단의 성과나 제약 충족 판정이 아닙니다. API·GPU 대안에 기준안 품질을 복제하지 않습니다. 미등록, 철회, 원천 key 혼합, 고정 정의 불일치, 분모 선언 누락은 숫자 품질을 반환하지 않습니다.

품질 해석 근거는 원래 workflow fingerprint와 별도로 반환합니다. `sourceBasis`에는 정책 revision/hash, 현재 상태 revision/hash, 품질 해석 fingerprint가 있습니다. fingerprint는 고정 원천과 실제 측정 결과도 포함합니다. 마지막 읽기 snapshot에서 workflow 전체 현재 권리와 품질 정책을 같은 transaction으로 확인합니다. 읽기와 재전송 권한 확인은 자료나 감사를 저장하지 않습니다.

등록·철회 쓰기는 시연 모드만 허용합니다. 등록 응답을 재전송할 때도 현재 권한과 정책 상태를 확인하며, 철회 뒤 과거 활성 응답은 `STALE_REVISION`으로 거부합니다. 새 등록 요청은 기존 철회 상태를 반환합니다.

## 검증

- `dwi19-binding-codec-red-01`: 저장 codec 부재를 확인했습니다.
- `dwi19-binding-registration-replay-red-01`: 철회 뒤 과거 등록 응답을 재전송할 수 있는 결함을 실제 SQL로 확인했습니다. 5개 중 1개가 실패했습니다.
- `dwi19-binding-registration-replay-green-01`: SQL 정책과 strict codec 2개 파일, 8개 시험을 통과했습니다.
- 초기 SQL 실행의 FK index 순서·statement 구분 오류는 migration 준비 실패입니다. 기능 실패 시험으로 세지 않습니다. 실제 등록 시 감사 details 누락은 수정했습니다.

최종 owned 회귀·형식·lint 결과와 파일 hash는 연결한 `DWI-19-quality-binding/result.json`에 기록합니다. 공통 UoW, 0067 실제 migration/journal/meta, G04 HTTP·mapper·화면 통합과 전체 품질 검사는 root가 맡습니다. 이 문서는 고객 연결, 전체 모집단 성과, 제품 전체 완료를 주장하지 않습니다.
