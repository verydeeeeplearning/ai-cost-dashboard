# DWI-18 고정 평가 원천의 그래프 입력 연결

2026-10-11에 `HydrateDecisionCostGraphs`를 추가했습니다. 사용자는 조직·mode, 안건 ID, 현재 고정 workflow 평가 ID와 비교할 고정 평가 ID만 선택합니다. 원금액·요인 기여·단가는 명령으로 받지 않습니다. DWI-18은 `in_progress`이며 실제 저장 API·analysis job·화면 연결과 전체 검증은 별도 통합 작업입니다.

## 읽는 고정 근거와 현재 권한

서버는 `EnterpriseDecisions.readWorkflowEvaluation`의 기존 엄격한 고정 읽기를 사용합니다. 고정 안건 개정의 기준안과 비용 기준에 맞는 TCA를 정확히 하나 선택하고 TCA 지문·입력/결과 hash·boundary·원장 hash를 검사합니다. 고정 업무·기간·통화가 일치하지 않거나 기준안 TCA가 없으면 오류를 반환합니다. 기준안 TCA가 없는 오류의 메시지는 `BASELINE_TCA_UNAVAILABLE`입니다.

원장은 기존 `requireTcaLedgerReadAccess`로 읽습니다. 입력 snapshot의 전체 현재 권한을 확인하고 고정 사실·의존·사슬·매핑을 실제 저장소에서 hash로 조회합니다. snapshot의 제외된 원천도 현재 자료 권한에서 빠지지 않습니다. 반환 전에 같은 고정 선택을 다시 읽어 현재 권한과 결과 지문을 확인합니다. 브라우저에 저장한 당시의 역할로 현재 접근을 인정하지 않습니다.

`fixedSources`에는 workflow·TCA·boundary·원장/행 참조, 전체 snapshot, 고정 사실과 매핑, 비용 행의 고정 단가·단위 과금 내역, 실제 대사 결과를 보존합니다. Money는 기존 DTO로 변환해 Decimal의 계산값을 문자열로 유지합니다. 공통 TCA의 고정 근거·공개 가격 참조는 TCA manifest와 원장 행의 evidence 및 unitCharge 참조를 유지합니다. 공개 단가와 모델별 토큰·재시도 입력을 연결할 증거가 부족하면 원천 금액을 나눠 가짜 단가를 만들지 않습니다.

## G01 관측·추정·전망과 기간

native 청구 행이 실제로 사용한 사실의 유효 기간을 확인합니다. v2 대사에서 미청구 추정 범위가 남으면 `observed/usage_estimate`, 확인 청구만 남으면 `observed/invoiced_cost`로 표시합니다. 전체 TCA가 미확인이라면 금액을 전체 확정 총액으로 표시하지 않고 기존 부분합을 유지합니다. 그래프에 사용하지 않은 제외 원천의 추정 여부로 관측 표시를 바꾸지 않습니다.

관측 구간은 실제 사용한 고정 fact의 `effectivePeriod`와 boundary 기간의 교집합입니다. 서로 다른 기간의 금액을 교집합 금액으로 비례 환산하거나 표시하지 않습니다. 합계에 사용한 원천 기간이 서로 다르면 해당 관측 지점을 만들지 않고 `TEMPORAL_SCOPE_NOT_ALIGNED`를 반환합니다.

현재 고정 snapshot manifest에는 실제 수집·관측 범위 끝인 `dataThrough`가 없습니다. 따라서 관측 지점의 `dataThrough`는 null이고 `DATA_THROUGH_NOT_FIXED`를 반환합니다. snapshot의 `capturedAt`은 fixedSources에 별도로 보존합니다. 이를 수집 끝으로 쓰거나 기간을 잘라 비용을 바꾸지 않습니다. 입력 snapshot을 받지 않은 과거 native 원장은 `LEGACY_FULL_INPUT_SNAPSHOT_UNAVAILABLE`로 한계를 표시합니다.

모든 비용 행이 엔진 전망·공개 가격 추정·수동 가정일 때만 고정 TCA를 `forecast`로 표시합니다. 실제 비용과 전망이 섞였거나 시간 구간 근거가 없으면 임의의 관측/전망 합계를 만들지 않고 `TEMPORAL_REPRESENTATION_UNAVAILABLE`을 반환합니다. 예산·잔여 월 전망을 새로 추정하지 않습니다.

비교 ID가 없으면 이전 평가를 추측하지 않고 opening과 residual을 null로 유지하며 `COMPARISON_EVALUATION_REQUIRED`를 반환합니다. 동일 기간의 두 개정은 `same_period`로 비교하고 G01에 같은 관측을 두 번 더하지 않습니다. 앞 평가의 기간이 뒤 평가와 겹치지 않을 때 `sequential_periods`를 사용합니다. 기간 겹침·다른 업무·통화·비용 기준·범위는 비교 제한 또는 오류입니다.

## G02와 job 소비 계약

현재 native billing 계약에는 공통 API 순차 대체에 필요한 고정 모델별 단가·모델 비율·별도 재시도 구조가 모두 없습니다. 따라서 실제 hydrate는 `groups:[]`와 `API_DRIVER_STRUCTURE_UNAVAILABLE`을 반환합니다. 전체 전후 총액을 확인한 경우에만 기존 계산기가 미설명 잔차를 계산하고, 부분합/미산정 총액의 잔차는 null입니다. 과거 합성 oracle의 네 기여를 실제 청구 그래프에 넣지 않습니다.

입력은 `DecisionCostGraphSelection`, 출력은 `DecisionCostGraphHydration`이며 `graphInput`과 실제 `DecisionCostGraphsDto`가 `graphs`에 있습니다. `inputManifestHash`는 hydration 정책 개정·선택·전체 fixedSources·graphInput의 hash입니다. `policyVersion=decision-cost-graph-hydration/1`은 순수 계산 정책과 별도입니다. job의 `sourceManifestHash`에는 이 값을 사용하며 그래프 자체의 `graphs.inputManifestHash`와 구분합니다. job은 안건 개정·평가 지문·비교 평가 지문·analysis engine artifact·정책을 함께 고정해야 합니다.

`replay(context, stored)`는 저장된 선택 ID에서 다시 hydrate하고 전체 고정 문서·입력 hash·그래프 지문을 대조합니다. 받은 금액과 사실을 계산 입력으로 신뢰하지 않습니다. 권한이 회수되면 재현도 거부합니다. 지원하지 않는 과거 hydration 정책의 재실행은 `ENGINE_VERSION_UNAVAILABLE`로 거부합니다. 저장 결과 읽기는 원본 문서와 현재 권한 검사 경계를 유지해야 하며 최신 조립 규칙으로 과거 결과를 덮어쓰지 않습니다. 현재 구현의 `accessValidation`은 `checked_at_hydration_and_return`이고 `persisted:false`입니다. 저장·process/internal_report 권한·감사·멱등·job 발행은 호출자의 기존 명령 경계에 남습니다.

## 고정 workflow 평가 목록

`EnterpriseEvaluationRepository.listWorkflowByCase(scope, caseId, limit)`와 실제 DB 구현을 추가했습니다. limit은 1~100입니다. 기존 table에서 안건 개정을 join하고 조직·mode·안건·workflow format을 제한하며 `created_at DESC, id DESC`로 정렬합니다. 각 행은 `getWorkflowById`의 엄격한 문서·TCA 참조 검증을 거쳐 반환합니다. 권한은 기존 유스케이스에서 먼저 확인해야 합니다. 기존 `listByCaseRevision`은 일반 평가만 조회하므로 대체하지 않았습니다.

## Analysis 계산기 보존과 새 identity

관측의 `dataThrough:null`을 허용하기 전에 기존 `b03f0e7f62405e224888fb751ea330f655775572bc863b31ed85d16296ea085c`의 48개 원문·생성기·identity를 보관했습니다. 보관 파일은 `src/infrastructure/enterprise/archives/decision-analysis-b03f.{json,mjs,d.mts}`이며 실행 bundle hash는 `3d3137333399d532d4644d07ffadb3f830153264e70edd4eba2051a6e3d362a2`입니다. 생성 스크립트는 보관본을 덮어쓰지 않으며 검증은 원문·bridge·bundle의 고정 hash를 검사합니다.

`decision-analysis-engine-registry.ts`는 고정 artifact를 정확히 선택해 G01/G02의 원래 inputManifest에서 문서 전체를 재현합니다. G05는 명시적으로 Money인 운영 단가·현금 사건·자원 비용을 보관 엔진의 Money로 변환합니다. 현재 실행기의 계산을 보관 엔진의 계산으로 대신하지 않습니다. 보관 G01/G02 지문 `7a6b2261c9d8439e659ed31ec73144c86d757cad132feef1148d9fe44f59cc43`과 G05 지문 `ea2076112ffe6ee16d9e967865259650ff40952837c608bdf0bfac62815b80b6`을 기존 live 계산기와 비교한 뒤 고정했습니다. 새 실행기에서도 보관 지문이 유지되며 미지원 artifact와 변조 결과는 거부합니다.

이후 domain은 실제 수집 끝이 없는 관측 지점의 null을 그대로 허용합니다. 고정 유효 기간과 수집 범위 확인 여부는 별개이며 null을 캡처 시각이나 원천 신선도 확정으로 바꾸지 않습니다. 새 analysis identity는 `f411bb7041a360d53e017bc5c2f7becc0036b573dd048d585bc7204e6fd499f4`입니다. TCA·legacy projection의 identity와 보관본은 변경하지 않았습니다.

## 검증과 남은 작업

실제 격리 SQL fixture를 기존 합성 명령으로 준비하고 hydration 유스케이스를 직접 호출했습니다. 부분 청구의 12,320,000원 부분합, 같은 기간의 관측 중복 방지, 실제 memberships 역할 회수 뒤 거부, 조직·mode·안건 필터, 목록 상한, replay 변조 거부, 새 원천 정정 뒤 과거 원천·금액·hash 불변을 확인했습니다. 시험용 사내 금액·가격은 합성 자료입니다. 새 그래프 HTTP endpoint를 시험했다는 뜻이 아닙니다.

최종 신규 SQL/application 6개·archive 3개를 포함한 5개 파일·32개 시험이 통과했습니다. 수집 끝 null의 원천 기간 보존, 기존 G01/G02·G05 회귀와 보관 문서의 재현을 함께 확인했습니다. MutationContext의 함수·Request 객체를 복사하지 않고 RequestContext의 DTO 필드만 선택해 읽도록 수정한 반례도 포함합니다.

명령·source hash·RED/GREEN·회귀는 [실행 증거](DWI-18-hydration/result.json)를 따릅니다. 기존 8GiB 저장 상한 wrapper와 증거 보존 규칙을 유지했습니다. 공통 UoW binding, 실제 job/API·UI와 자동 이전 선택, 공개 가격·재시도 입력의 분해 근거 연결, 다른 기간의 실제 SQL 평가 선택, 전체 타입/Quality Gate·브라우저·운영 적용은 통합 담당 작업에 남습니다. TCA·legacy 계산기·원장 정책·migration·고객 시스템·환경 변수·배포는 변경하지 않았습니다.
