# DWI-16 고정 모델 대안 비용 projection

고정 모델 M0의 기준 수요를 네 비용 행으로 분해하는 helper와 native v4 원천 형식을 추가했습니다. 기존 운영 계산과 같은 입력으로 input token, output token, 인력 공수 비용을 계산하고 합계를 대사합니다. 명시적으로 분류한 고정비를 네 번째 행에 넣습니다. 분류가 없으면 금액은 unclassifiedFixedCost로 보존하며 materialization을 허용하지 않습니다.

sourceDecisionModel은 모델 ID·본문 hash·전체 원천 manifest hash, 원래 평가 E0·안건 개정·대안, 기준 수요·배수, 분석 artifact hash, 대안별 projection hash와 고정 분류 근거를 보존합니다. 분류 근거는 해당 대안 fixedCash에 이미 고정된 exact evidence ref만 허용합니다. 기존 v1·v2·v3 및 legacy projection은 유지합니다.

이 결과는 period_cost/as_reported/direct_only 조건의 운영 추정입니다. 실제 청구, 지급, 회피 현금이나 실현 절감으로 표시하지 않습니다. GPU 원천이 없으면 기존 대안 ID를 유지하고 unknown으로 남깁니다. 의존 관계는 E0 → M0 → 대안 ledger/TCA → 새 평가 E1이며 E0를 덮어쓰지 않습니다.

DrizzleTcaDecisionModelInputReader.validate(boundary, lines)는 실제 SQL 고정 모델·원래 평가·안건·대안과 scope/기간/통화/hash를 대조하고 helper를 재실행해 모든 비용 draft 필드와 금액·원천·projection hash를 비교합니다. 반환 모델의 현재 권한 검사는 root가 같은 transaction의 HydrateDecisionSensitivity.requireFixedAccess에 연결합니다. Reader 자체는 접근 허용을 반환하지 않습니다.

검증: dwi16-candidate-projection-red는 helper 모듈 부재로 실패했습니다. dwi16-candidate-projection-final은 3개 파일 13개 시험을 통과했습니다. dwi16-candidate-lint01은 담당 9개 파일 lint를 통과했습니다. actual SQL reader 시험은 공유 fixture 감사 오류로 첫 실행이 중단됐고, 해당 오류 수정 후 dwi16-candidate-reader-green02에서 1개 의미 있는 SQL 시험을 통과했습니다. 저장 모델에서 네 행을 재현하고 금액, 없는 모델 ID, mode, 모델에 없는 분류 근거의 변조를 거부했습니다.

Native SQL 0068 저장 제약·TCA 생성·새 workflow 평가·API/화면 연결과 공통 최종 품질 검사는 root가 담당합니다. 이 기록은 DWI-16 전체 완료를 주장하지 않습니다. 운영 PostgreSQL과 고객 연동은 실행하지 않았습니다.
