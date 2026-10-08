# 기존 매핑 계약과 후속 연결

이번 UI는 기존 `GET /api/organizations/{organizationId}/enterprise/baseline-mapping-revisions/{revisionId}?dataMode=demo`만 소비한다. `enterprise-investments-api.ts`의 `baselineMappingRead`와 `EnterpriseInvestments.readBaselineMapping()`의 반환 타입을 참조하며 DTO를 복제하지 않는다. 서버 응답은 `private, no-store`, 현재 `project.read`와 현재 근거 read를 재검사한다. 소유 client에 getter를 추가했다.

서버에는 `POST /baseline-mappings` 생성 및 `POST /baseline-mappings/{mappingId}/revisions` CAS 개정도 이미 있다. 이번 제품 UI는 생성/개정을 추가하지 않았다. 시험 fixture만 기존 production factory에 위임하여 합성 승인 원래 기준선의 snapshot canonical SHA256·선택기간·명시 가정을 저장한다. 이 저장은 기존 예산 승인이나 투자 승인을 생성하지 않는다. 공개 `user_assumption` 근거는 합성 기간 해석 가정이며 공개 가격/성능 자료를 대체하지 않는다.

이전 제안의 `project-baseline-mappings` 신규 API는 잘못된 경로였다. 기존 mapping 생성/개정/GET을 없다고 설명한 부분도 정정한다. 새로운 endpoint를 만들 필요가 없다. 기존 보고는 이력으로 보존하고 이 문서로 정정한다.

통합 담당이 전달 예정인 현재 read는 기존 `/portfolios/{id}/authorizations`와 `/portfolios/{id}/budget-links`에 GET을 추가한다. 반환은 authorization과 `{authorization, links, summary}`이며 고정 `baseline_mapping_revision_id` projection을 포함할 예정이다. 이전 `/current` 신규 경로 제안은 철회했다. exact typed DTO/commit·composition이 도착한 뒤 client consumer를 연결하며, 현재 local source에서 이 GET 완료를 주장하지 않는다.

고정 매핑 조회 후 명시한 참조 적용은 baseline/project ID 입력과 URL 참조만 바꾼다. 재방문은 URL ID를 그대로 신뢰하지 않고 기존 GET으로 현재 권리를 재확인한다. 입력 수정/조회 실패 시 기존 매핑 상세를 숨긴다. 연결 버튼은 조회된 매핑과 입력 baseline/project/mapping ID가 일치하고 실제 authorization/reservation 상태가 있을 때만 허용한다. 서버의 기존 링크 금액/기간/기준/CAS/권리 검사도 그대로 따른다.
