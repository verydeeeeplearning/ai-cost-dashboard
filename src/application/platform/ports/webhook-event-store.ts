/** Clerk 웹훅의 수신 ID를 업무 변경과 같은 트랜잭션에서 한 번만 기록한다. */
export interface WebhookEventStore {
  claim(svixId: string, eventType: string, receivedAt: Date): Promise<boolean>
}
