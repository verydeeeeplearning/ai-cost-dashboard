# DWI-16 고정 운영 모델 후보 원장 저장

상태는 `in_progress`입니다. 이 기록은 고정 G05 모델의 후보 비용행을 실제 native TCA 원장에 저장하는 애플리케이션 범위입니다. 후속 E1 평가, HTTP와 화면의 통합 완료를 뜻하지 않습니다.

`MaterializeDecisionModelCosts.preview`는 같은 고정 모델과 E0 평가의 현재 읽기 권리를 확인하고 계산 결과를 반환합니다. `execute`는 검토한 `expectedProjectionHash`, 현재 쓰기 권한, 모델과 모든 원천의 현재 처리 권리를 같은 transaction에서 확인합니다. 입력은 조직·시연 범위, case/E0 ID, 모델 manifest hash와 분류 가정뿐입니다. 사용자가 금액을 입력하지 않습니다. 고객 모드 저장은 허용하지 않습니다.

기준 대안은 `MODEL_BASELINE_IS_REFERENCE_ONLY`로 반환하며 모델 원장을 만들지 않습니다. E0의 실제 기준 TCA를 보존합니다. 후보 대안은 고정 모델의 수요·공개 단가·인건비로 계산한 토큰과 인건비 행을 저장합니다. 고정비 분류가 미확인이면 확인된 3행만 저장하며 미확인 고정비, `missingFields`, `knownPartial`을 유지합니다. 경계에는 모든 TCA 분류를 포함하므로 미확인 비용을 제외해 총액을 확정하지 않습니다. 명시 분류로 4행이 있어도 `direct_only`, `fullTca=false`를 유지합니다.

원장·경계·비용행 ID는 projection hash로 고정합니다. 경제적 사건 ID는 모델 sourceManifestHash, 대안 ID와 rowKind로 고정하며 고정비 분류와 분리합니다. 기존 ID 생성 함수를 사용하므로 분류가 바뀐 두 추정의 같은 토큰 비용을 한 원장에 중복 합산할 수 없습니다. 저장된 원장의 재실행은 현재 원천 권리를 다시 확인하고 원본 ID·hash를 반환하며 새 쓰기를 하지 않습니다. 쓰기 시작 이후 실패는 500 무결성 오류로 전파하여 원장과 감사 기록을 함께 rollback합니다.

검증은 격리 PGlite SQL fixture와 실제 애플리케이션 클래스를 사용했습니다. `dwi16-model-write-green-07`은 6건을 통과했습니다: preview/검토 불일치/고객 모드/임의 금액 거부, 후보 부분 원장과 E0 불변·재실행 쓰기 0, 처리 권리 거부, 분류 간 사건 ID 안정성과 중복 합산 거부, 감사 실패 전체 rollback, 실제 공개 권리 변경 명령으로 process를 거부한 뒤 읽기 유지·저장 거부입니다. `dwi16-model-write-lint-02`와 `dwi16-model-write-format-02`도 통과했습니다. 초기 RED와 중간 SQL guard 실패, fixture timeout 기록을 보존했습니다.

전체 타입·아키텍처·DB 공통 검사와 E1/HTTP/UI 통합은 root 및 해당 작업자가 담당합니다. 실제 고객 연결, 운영 DB·환경 설정·스케줄 변경과 push는 수행하지 않았습니다. 현재 계산 artifact는 `2bfe763cd658eba67f9ddcd9f7219275b230ec6fd57b9dbc1442b35415f3c2cd`이며 기존 archive 원본은 변경하지 않았습니다. 소유 파일 hash와 실행 증거는 `DWI-16-model-write/result.json`에 기록합니다.
