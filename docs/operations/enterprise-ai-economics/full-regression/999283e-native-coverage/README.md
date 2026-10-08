# 999283e 고정 소스 전체 회귀·coverage

실제 hidden native runner75880은 2026-10-08 01:52:56.3267832~02:29:13.4878664 UTC에 실행했고 exit1로 끝났다. 기준 HEAD는999283eca01c348a1128c31aa399008a3f7a1b0b다. maxWorkers2, 기존 시험 제외 및 계층별 기준을 유지했다. 공통 소스/config2495개 raw SHA256이 시작·종료 사이에 모두 같았다.

Native 결과는681파일 PASS/1파일 SKIP,6950시험 PASS/0FAIL/2SKIP이다. Vitest JSON의 success=true는 시험 결과이며 process exit1인 coverage gate를 대체하지 않는다. 이전4100210의12px 글꼴 실패는999283e에서13px로 수정됐고 같은 전체 회귀에서 통과했다.

Application branches8234/9219=89.3155439852%로90%에64분기가 모자란다. Infrastructure branches8470/10577=80.0794176042%로80% 기준을 통과했고 domain branches5494/6032=91.0809018568%도90% 기준을 통과했다. 나머지 설정한 계층 기준은 native runner가 실패로 기록하지 않았다. 기준이나 분모를 낮추지 않았다.

command/run/test-results/coverage-summary/coverage-final/source manifest와 raw SHA 대사를 보존했다. 큰 native JSON 두 파일은 gzip mtime0으로 보관했고 압축을 풀면 원본 bytes와 정확히 같다. layer-analysis는 native per-file coverage-summary의 합계이며 infrastructure의 deficit90은 참고 계산값으로 실제 요구 기준이 아니다. 해당 요구 기준의 부족은 deficit80=0이다.

이후 지원료·청구 leaf와 자동 원장 출처 구현은 별도 변경이다. 이 whole 결과로 후속 소스의 coverage나180개 제품 인수를 통과했다고 주장하지 않는다. 전체 제품 완료/main 반영은 남아 있다.
