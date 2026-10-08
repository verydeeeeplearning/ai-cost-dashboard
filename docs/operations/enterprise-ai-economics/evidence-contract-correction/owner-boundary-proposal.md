# owner 공개 적용 ID 경계 제안

신규 HTTP 음성 대조2건은 public text 구문을 통과한 `manual-fixed-catalog-reference`를 UUID applicability 컬럼에 조회해500/22P02를 냅니다. canonical 양성 대조와 불일치 source404는 통과합니다. [raw 최종 결과](evidence/provider/run-20261008T081251554Z/findings.json)를 보존했습니다.

최소 수정 대상은 `src/application/enterprise/evidence-reference-access.ts`의 `requireEvidenceReferenceAccess`입니다. 기존 synthetic_fixture 예외 직후, contexts/DB lookup 이전에 적용 ID가 canonical UUID 형식인지 검사하고 미등록 불투명 ID는 현재 binding 없음과 같은 NOT_FOUND404로 거부하는 안입니다. public metadata의 text ID 계약과 도메인 parser를 일괄 UUID로 바꾸지 않습니다.

```diff
 const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
+const canonicalUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

     if (
       ref.scope === 'public' &&
       ref.dataType === 'synthetic_fixture' &&
       !/^[a-f0-9-]{36}$/i.test(ref.revisionId)
     )
       continue
+    if (!canonicalUuid.test(ref.applicabilityRevisionId))
+      throw new PlatformError('NOT_FOUND')
     const contexts: EnterpriseEvidenceContext[] = [
```

이는 구현하지 않은 owner patch 제안입니다. owner가 의미 검증422를 선택해도 새 oracle의 허용 범위에 포함됩니다. 공개 metadata 조회의 manual_reference_only·원래 unconfirmed 권리를 승인된 계산 binding으로 승격하거나 guard를 우회하지 않습니다.

과거에 저장된 opaque 참조의 read/list/readEvaluation 정책도 owner가 결정해야 합니다. 과거 원문·hash를 보존하는 것과 현재 권리를 새로 인정하는 것은 다릅니다. 자동 이행, 원문 수정, 미확인 권리 승격은 제안하지 않습니다.

기존 strict6FAIL을 지우거나 공통 UoW/SQL을 바꾸는 patch는 이번 확인된 입력 경계 수리에 필요하지 않습니다. bounded 자동 retry 정책의 계획·전체 callback 검토는 별도이며, 이번 실제 HTTP 동일키 재요청15PASS와 구분합니다.
