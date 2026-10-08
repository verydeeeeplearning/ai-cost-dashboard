# 저장 TCA의 공개 p99 계약

기존 POST /api/organizations/:organizationId/enterprise/tca-evaluations/preview 와 POST 같은 base의 freeze body/GET :runId/export URL을 유지한다. 입력7 tca에 optional publicTailLatency를 추가한다. body.scenario의 organization/mode와 원장·경계·현재 권리는 기존 계약대로 검사하고 ENTERPRISE_TCA_WRITES_ENABLED는 기존 defaultfalse다.

실제 고정 공개 표본의 요청 예:

```json
{
  "revisionId": "inferencex-observed-2026-10-05",
  "normalizedHash": "ee7677f9604729232de7062936817334d0a6db25211bd2fe68cc9d8ab3166e47",
  "rowId": "440994",
  "model": "dsv4",
  "inputTokens": 8192,
  "outputTokens": 1024,
  "limits": {
    "ttft": {
      "value": "800",
      "unit": "ms"
    },
    "itl": {
      "value": "70",
      "unit": "ms"
    }
  }
}
```

이 고정 rowId는 actual154→64/90의 동일 strictv2/model/length 행이다. revisionId는 opaque 고정 공개ID이며 내부UUID evidenceRef로 보내지 않는다. normalizedHash는 bundled 파일 전체의 고정 정규 hash다. row/원문/metric/권리/통과율 입력을 받지 않는다. limits 값은 비음수 canonical 최대40자/소수12자리, 단위는 s/ms/us/ns이며 두 지표를 모두 보낸다. 미등록필드는 입력7 strict 변환에서 INVALID_SCENARIO422, wrong normalized hash는409, 미선택/다른 조건 행은422다.

입력 manifest.publicTailLatency에는 request·source revision/hash/URL/retrievedAt/rights/synthetic·rawRow ID/hash/hashVersion·evaluationHash가 고정된다. 결과 publicTailLatency는 같은 source/conditions/rawRowCanonicalJson/rawRowHashVersion·goodput-tail-latency-v1 evaluation을 저장한다. sourceKind=public_benchmark, rawBytesHash=null, rights=unconfirmed, scope=public_benchmark_configuration, jointSuccessRate=null/customerQualityConfirmed=false/publicationAllowed=false를 유지한다. 실제 단위 미입수는 undetermined/measured null이다. 업무 품질 공동 통과율·분모·실현 절감을 계산하지 않는다.

production dependency publicObservations와 DB strict reader가 같은 실제 FixedEnterprisePublicObservationReader를 사용한다. optional 입력이 있는데 reader가 없으면 ENGINE_VERSION_UNAVAILABLE다. GET과 backup은 고정 source를 다시 읽어 저장된 문서 전체를 재현한다. URL·raw 행·단위를 자기일치 hash로 위조해도 DB strict reader는 거부한다. 고객 연결을 활성화하지 않는다.

full CSV는 이 optional 결과가 있는 경우에만 publicTail* 열을 덧붙이고 unknown measured/jointSuccessRate는 빈 값이다. 해당 결과가 없는 구형 CSV 열/bytes를 변경하지 않는다. restricted CSV는 이 source/행/조건/측정값을 포함하지 않는다. 보고용 PDF/검토 projection과 화면 연결은 후속이며 기존 DTO에 이 필드를 임의 복제하지 않는다. UI는 server Result3의 같은 지문을 그대로 표시하고 권리 미확인/공개 참고/단위 미입수 라벨을 보존해야 한다.
