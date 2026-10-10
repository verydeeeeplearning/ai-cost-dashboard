# DWI-14 고정 분석 모델의 공개 임금 입력

상태는 `in_progress`입니다. 이 기록의 구현 범위는 공식 MOEL 임금을 고정 분석 모델에 채택하는 포트·어댑터·출처 계약과 권리 검증입니다. 모델 v2, 계산·부분 원장·E1·HTTP/UI와 SQL 정책 변경은 root의 통합 범위이며 이 기록만으로 완료 처리하지 않습니다.

`DecisionAnalysisLaborSelection`은 대안 ID, 고정 통계 revision/item/hash, 역할, 모집단, `worked` 시간 정의와 선택 이유를 받습니다. 금액·부담률·계산에 사용할 분수를 입력받지 않습니다. 모집단은 공식 임금 reference와 정확히 같아야 하며 직무 전체 통계를 개발자 등 특정 직무 통계로 바꾸지 않습니다. 실제 업무량과 필요한 근로 분수는 기존 운영 개정과 엔진에서 재계산합니다. 기존 운영 개정의 합성 400 KRW/분 단가는 덮어쓰지 않습니다.

`PublishedDecisionAnalysisLaborInputs.read(context, {scope, period, selections, purpose}, tx)`는 전달된 transaction의 공개 reader와 현재 조직 접근을 사용합니다. 기존 `ReadPublicEconomicAccess.readCurrentInSnapshot`과 `InspectPublicEconomicReference`를 재사용하며 중첩 snapshot을 만들지 않습니다. 신규 계산은 read·process·internal_report가 필요합니다. 고정 결과 읽기는 process의 denied/unconfirmed만 별도로 허용하며 read·보고·만료·철회 제한은 그대로 차단합니다. 원천 미확인, 고정 hash 불일치, 원값 변조, 다른 모집단과 중복 대안을 거부합니다.

반환하는 `DecisionAnalysisLaborBasis`는 선택, 원래 `LaborCostReference`, 실제 DB sourceRevision UUID, 불변 출처 metadata와 pinHash입니다. metadata에는 공식 URL, DB 문서 ID, PDF hash·쪽 번호, 출처 표기·공공누리 근거와 수집 hash, 공표일·조회일·통계 기간을 보존합니다. `observedAt`과 `effectivePeriod`는 null입니다. 조회일을 관측일이나 효력일로 바꾸지 않습니다. 다른 기간 적용은 `snapshot_reference` 가정이며 채택 기간은 모델 정책에 별도로 고정해야 합니다.

pinHash는 `sha256(canonicalJson({policyVersion:'decision-analysis-public-labor/1', selection, reference, sourceRevisionId, source}))`입니다. 현재 권리 개정·조회 purpose를 넣지 않아 처리권 개정 후에도 고정 원본이 변하지 않습니다. 현재 권리는 매번 따로 검사합니다. 모든 반환값은 복사합니다.

원값은 2025년 월평균 임금 4,205,000 KRW와 월평균 실제 근로시간 153.8시간입니다. 사용자 부담이 제외된 임금이므로 부담 정책을 선택하지 않으면 전체 인건비는 unknown이며 확인된 임금 부분합만 사용할 수 있습니다. 기본 부담률 0이나 20%를 주입하지 않습니다. 단위당 표시값을 먼저 반올림하여 전체 근로시간에 곱하지 않고, 엔진이 원래 reference와 재계산한 분수를 기존 `calculateLaborCostReference`에 전달하여 마지막 비용까지 계산해야 합니다. 공개 통계와 합성 업무량을 결합해도 고객 실측·총인건비·현금 절감으로 표시하지 않습니다.

RED는 어댑터 누락으로 실패한 `dwi14-wage-model-red-01`입니다. `dwi14-wage-model-green-03`에서 unit·실제 격리 SQL 2개 파일·11건이 통과했습니다. 실제 공개 evidence writer로 출처·권리·available을 등록하고 같은 transaction에서 읽었습니다. 처리권 회수 후 고정 읽기·pin 불변, 신규 계산 거부, 읽기 철회, 조직 접근, 만료·철회·보고 제한과 원값 정합성을 확인했습니다. 존재하지 않는 조직은 기존 정책의 NOT_FOUND를 유지합니다. 실행 증거와 소유 파일 hash는 `DWI-14-model-labor-inputs/result.json`에 기록합니다.

이 어댑터 때문에 새 DB 테이블을 만들지는 않습니다. root는 기존 모델·native 원장 guard의 새 정책 분기와 archive를 담당합니다. 기존 원본·동결 MOEL JSON·writer 시험을 수정하지 않았으며 고객 연결·운영 DB·환경 변경·commit/push를 수행하지 않았습니다.
