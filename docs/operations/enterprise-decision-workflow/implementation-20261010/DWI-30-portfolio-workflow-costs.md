# 고정 workflow 원가의 포트폴리오 적용

이번 범위는 DWI-30 P06과 DWI-36 X01입니다. 앞선 DWI-29 보고서 기록에서 후속 포트폴리오 작업을 DWI-31로 지칭한 부분은 이 문서에서 바로잡습니다. DWI-31은 G06 현금 화면이며, 이전 증거 문서의 바이트는 보존합니다. 전체 작업 카드는 `in_progress`입니다.

선택한 workflow 평가의 정확한 대안과 TCA 원장을 포트폴리오 평가에 연결했습니다. 고정 평가의 원래 format, fingerprint, 원가 상태, 부분 금액, 직접비 범위와 합성 의존을 보존합니다. 선택한 대안의 기존 component 비용은 제외하여 같은 비용을 다시 더하지 않습니다. 선택은 승인이나 현금 절감으로 바뀌지 않습니다.

고정 workflow 원가는 배율 1과 원천 기간이 일치하는 경우에만 사용할 수 있습니다. 기간이나 배율을 바꾸려면 원천 평가를 다시 계산해야 합니다. 기존 legacy component의 배율 계산은 유지합니다. 비교 비용 기준에 맞는 TCA pin이 없는 workflow는 금액과 부분 금액 없이 미확인으로 반환합니다. 직접비만 있는 모델은 전체 TCA로 확정하지 않습니다. 처리량이나 기간 비율로 금액을 임의 배분하지 않습니다.

원장 사건 ID와 포함 부모 사건 ID를 함께 고정합니다. 기존·공유 비용과 원천 사건이 겹치거나 부모와 자식 관계가 양방향으로 겹치면 전체 금액과 부분 금액을 미확인으로 처리합니다. UUID는 기존 정책대로 대소문자와 무관하게 대조하고, 내용 hash는 정확히 대조합니다.

preview, 고정 GET, CSV, 목록, 의존 조회와 현재 선택 조회는 마지막 새 snapshot에서 같은 고정 원천을 다시 확인합니다. 첫 snapshot 뒤 원천 읽기권이나 membership을 회수하면 응답을 거부합니다. 처리권만 회수하면 기존 고정 읽기와 허용된 보고는 유지하고 새 preview·freeze는 거부합니다. 보고의 사용권은 일반 읽기권과 별도로 검사합니다. freeze는 같은 write transaction에서 원천과 고정 평가를 다시 검증합니다.

원본 runtime을 편집하기 전에 v1의 22개 원문과 실행 bundle을 보관했습니다. 기존 문서는 보관 엔진으로 재현하고 v1 원문으로 읽습니다. 신규 문서는 v2이며 원천 manifest와 별도 portfolio 엔진 identity를 고정합니다. 기존 TCA·analysis·legacy projection 계산 원본은 이번 범위에서 수정하지 않았습니다.

- 원본 archive artifact: `292036d1777c6705b81d3a7b16fb53a9daf86cfed0b8148987631522b34b92fe`
- 원본 JSON SHA-256: `f8a82b510f4a07765cd1067c56a87cce51b9346f92ce5faad81e4d40f16f7b72`
- 원본 실행 bundle SHA-256: `3df82bd7928847b58dd9be930fd31a61143d8620990376c0c0e3bf06a1cbbee3`
- 신규 portfolio artifact: `e5787ac1f7995ee00a66dc0f06d98aaa21d11931fbb7b88bbea3636179dc4293`

0072는 기존 migration을 변경하지 않고 v2의 정확한 원천 pin, 금액, 미확인 상태와 중복 비용 처리를 검사합니다. 원문·입력·결과·fingerprint를 모두 다시 해시한 부분 금액 1원, 큰 금액, calculated 승격, 원장 hash와 부모 사건 pin 변조를 실제 SQL INSERT에서 거부했습니다. v1 저장·재조회도 유지합니다. schema 변화가 없어 0071 snapshot의 schema를 보존하고 새 snapshot ID와 journal 순서만 추가했습니다.

검증 기록은 같은 폴더의 `DWI-30-portfolio-workflow-costs/result.json`과 `native/dwi30-portfolio-*`에 있습니다. 도메인·순수 엔진 시험과 실제 격리 SQL·HTTP 검증을 구분합니다. 실제 HTTP 시험은 preview→freeze→GET·CSV·보고, 처리권 회수, 읽기권 회수, membership 변경과 v1 원문 재조회를 검증합니다. PDF용 보고 입력 경로는 검증하지만 새 PDF 파일의 시각 검사는 이번 범위에 포함하지 않습니다. Decimal 곱셈의 즉시 12자리 half-even 반올림을 작은 두 행의 SQL/domain 대사로 확인했습니다.

9개 파일 회귀의 첫 실행은 50개 통과, 1개 실패입니다. 실패는 기존 위조 평가 시험이 v2 fingerprint에서 engineArtifactHash를 누락하여 엄격 파서가 먼저 거부한 시험 입력 문제입니다. 제품 코드를 바꾸지 않고 v2 envelope를 정확히 다시 해시하도록 보강한 재실행에서 해당 파일 2개 시험이 통과했습니다. SQL·HTTP 전용 시험 5개도 통과했습니다. 범위 lint와 root 통합 typecheck·db check·static check·artifact check·format 검사가 통과했습니다. root 전체 회귀의 최종 판정은 별도 통합 기록을 따릅니다.

남은 범위는 전체 포트폴리오 화면과 DWI-36 X01 전달 흐름의 완료 판정, 별도 G06 현금 평가, 운영 배포와 사용자 확인입니다. 이번 검증은 격리 합성 고객 자료를 사용하며 실제 고객 연결·실현 성과·예산 승인 완료를 뜻하지 않습니다. 실행은 기존 guard의 8 GiB 상한과 최소 여유 공간 16 GiB를 따랐고, 운영 DB·환경 설정·사용자 서버·기존 증거를 변경하거나 삭제하지 않았습니다. 커밋과 push는 수행하지 않았습니다.
