/** Immutable response-time predecessor: 449971f17ad5ec5757bea2ec0a7404999e00e5f1436cc4a696f0e832bdc27447. */

// src/application/mappers/canonical-json.ts
function canonicalJson(value) {
  return JSON.stringify(
    value,
    (_key, item) => item !== null && typeof item === "object" && !Array.isArray(item) ? Object.fromEntries(
      Object.entries(item).toSorted(([left], [right]) => compareText(left, right))
    ) : item
  );
}
function compareText(left, right) {
  return left < right ? -1 : 1;
}

// src/application/platform/platform-errors.ts
function fieldErrorsFromIssues(issues) {
  return Object.freeze(issues.map((issue) => Object.freeze({ ...issue })));
}
var PlatformError = class extends Error {
  code;
  publicMessage;
  fieldErrors;
  details;
  status;
  constructor(code, message, options = {}) {
    super(message ?? code);
    this.name = "PlatformError";
    this.code = code;
    this.publicMessage = message ?? null;
    this.fieldErrors = fieldErrorsFromIssues(options.fieldErrors ?? []);
    this.details = options.details === void 0 ? null : Object.freeze({ ...options.details });
    this.status = options.status ?? null;
  }
};

// src/application/tca/evidence-manifest.ts
async function requireHash(revision, hasher) {
  const wire = JSON.parse(JSON.stringify(revision));
  delete wire.payloadHash;
  if (await hasher.sha256Hex(canonicalJson(wire)) !== revision.payloadHash)
    throw new PlatformError("INTEGRITY_VIOLATION");
}
async function evidenceManifestForLines(boundary, lines, fixedBindings, hasher) {
  const evidenceBindings = [];
  const used = /* @__PURE__ */ new Set();
  for (const line of lines)
    for (const ref of line.evidence) {
      const matches = fixedBindings.filter(
        (fixed2) => fixed2.lineRevisionId === line.id && canonicalJson(fixed2.ref) === canonicalJson(ref)
      );
      if (matches.length !== 1) throw new PlatformError("INTEGRITY_VIOLATION");
      const fixed = matches[0];
      if (used.has(fixed)) throw new PlatformError("INTEGRITY_VIOLATION");
      used.add(fixed);
      const { source, capture, evidence, rights, applicability } = fixed.binding;
      const processingRights = fixed.processingRights ?? rights;
      if (evidence.id !== ref.revisionId || applicability.id !== ref.applicabilityRevisionId || evidence.sourceRevisionId !== source.id || capture.sourceRevisionId !== source.id || evidence.captureRevisionId !== capture.id || evidence.rightsRevisionId !== rights.id || capture.rightsRevisionId !== rights.id || applicability.evidenceRevisionId !== evidence.id || processingRights.sourceRevisionId !== source.id || processingRights.sourceKind !== source.sourceKind || source.sourceKind !== ref.dataType || evidence.context.scope !== ref.scope || applicability.target.type !== "business_service" || boundary.target.type !== "service" || applicability.target.entityId !== boundary.target.serviceId || applicability.target.revisionId !== boundary.target.serviceRevisionId || applicability.status === "not_applicable")
        throw new PlatformError("INTEGRITY_VIOLATION");
      for (const node2 of [source, capture, evidence, rights, processingRights, applicability])
        await requireHash(node2, hasher);
      const node = (revision) => ({
        id: revision.id,
        hash: revision.payloadHash
      });
      evidenceBindings.push({
        lineRevisionId: line.id,
        ref,
        source: { ...node(source), schemaVersion: source.sourceSchemaVersion },
        capture: {
          ...node(capture),
          mode: capture.capture.mode,
          rawBytesHash: capture.capture.rawBytesHash,
          capturedAt: capture.capture.capturedAt
        },
        evidence: { ...node(evidence), referenceRevisionId: evidence.referenceRevisionId },
        captureRights: node(rights),
        processingRights: node(processingRights),
        applicability: node(applicability)
      });
    }
  if (used.size !== fixedBindings.length) throw new PlatformError("INTEGRITY_VIOLATION");
  return evidenceBindings;
}

// src/application/enterprise/revision-hash.ts
function enterpriseRevisionHash(revision, hasher) {
  const document = Object.fromEntries(
    Object.entries(revision).filter(([key]) => key !== "payloadHash")
  );
  return hasher.sha256Hex(canonicalJson(document));
}

// src/domain/errors/domain-error.ts
var DomainError = class extends Error {
  code;
  constructor(code, message) {
    super(message);
    this.name = new.target.name;
    this.code = code;
  }
};
var InvalidArgumentError = class extends DomainError {
  constructor(message) {
    super("INVALID_ARGUMENT", message);
  }
};
var InvalidInputError = class extends DomainError {
  field;
  constructor(field, message) {
    super("INVALID_INPUT", message);
    this.field = field;
  }
};
var InvalidDecimalError = class extends DomainError {
  constructor(input) {
    super("INVALID_DECIMAL", `지원하지 않는 10진수 형식이다: '${input}'`);
  }
};
var DivisionByZeroError = class extends DomainError {
  constructor() {
    super("DIVISION_BY_ZERO", "0으로 나눌 수 없다.");
  }
};
var InvalidCurrencyError = class extends DomainError {
  constructor(currency) {
    super("INVALID_CURRENCY", `ISO 4217 형식이 아닌 통화 코드다: '${currency}'`);
  }
};
var CurrencyMismatchError = class extends DomainError {
  constructor(left, right) {
    super("CURRENCY_MISMATCH", `통화가 다른 금액은 환산 없이 계산할 수 없다: ${left}, ${right}`);
  }
};

// src/domain/value-objects/decimal.ts
var DECIMAL_SCALE = 12;
var MAX_DECIMAL_TEXT_LENGTH = 40;
var SCALE = DECIMAL_SCALE;
var UNITS_PER_ONE = 10n ** BigInt(SCALE);
var DECIMAL_PATTERN = new RegExp(String.raw`^(-?)(\d+)(?:\.(\d{1,${SCALE}}))?$`);
var Decimal = class _Decimal {
  static ZERO = new _Decimal(0n);
  static ONE = new _Decimal(UNITS_PER_ONE);
  units;
  constructor(units3) {
    this.units = units3;
  }
  /** '-12.5' 형식의 문자열만 허용한다. 지수 표기, 부호 '+', 자릿수 구분 쉼표는 거부한다. */
  static parse(text2) {
    const match = DECIMAL_PATTERN.exec(text2);
    if (match === null) {
      throw new InvalidDecimalError(text2);
    }
    const [, sign = "", integerDigits = "0", fractionDigits = ""] = match;
    const magnitude = BigInt(integerDigits) * UNITS_PER_ONE + BigInt(fractionDigits.padEnd(SCALE, "0"));
    return new _Decimal(sign === "-" ? -magnitude : magnitude);
  }
  static fromInteger(value) {
    if (typeof value === "number" && !Number.isSafeInteger(value)) {
      throw new InvalidDecimalError(String(value));
    }
    return new _Decimal(BigInt(value) * UNITS_PER_ONE);
  }
  plus(other) {
    return new _Decimal(this.units + other.units);
  }
  minus(other) {
    return new _Decimal(this.units - other.units);
  }
  times(other) {
    return new _Decimal(divideHalfEven(this.units * other.units, UNITS_PER_ONE));
  }
  dividedBy(divisor) {
    if (divisor.units === 0n) {
      throw new DivisionByZeroError();
    }
    return new _Decimal(divideHalfEven(this.units * UNITS_PER_ONE, divisor.units));
  }
  /** 이 값 이상인 가장 작은 정수를 반환한다. */
  ceil() {
    const remainder = this.units % UNITS_PER_ONE;
    if (remainder === 0n) {
      return this;
    }
    const truncated = this.units - remainder;
    return new _Decimal(this.units > 0n ? truncated + UNITS_PER_ONE : truncated);
  }
  /** 이 값 이하인 가장 큰 정수를 반환한다. */
  floor() {
    const remainder = this.units % UNITS_PER_ONE;
    if (remainder === 0n) {
      return this;
    }
    const truncated = this.units - remainder;
    return new _Decimal(this.units < 0n ? truncated - UNITS_PER_ONE : truncated);
  }
  compare(other) {
    if (this.units === other.units) {
      return 0;
    }
    return this.units < other.units ? -1 : 1;
  }
  equals(other) {
    return this.units === other.units;
  }
  isZero() {
    return this.units === 0n;
  }
  isNegative() {
    return this.units < 0n;
  }
  isPositive() {
    return this.units > 0n;
  }
  isInteger() {
    return this.units % UNITS_PER_ONE === 0n;
  }
  /**
   * 표시용 문자열을 만든다. 계산용 half-even 규칙과 달리, 정확한 중간값은 0에서 먼 쪽으로 반올림한다.
   * 따라서 이 결과를 다시 계산 입력으로 사용하지 않는다.
   */
  toFixed(fractionDigits) {
    if (!Number.isInteger(fractionDigits) || fractionDigits < 0 || fractionDigits > SCALE) {
      throw new InvalidArgumentError(
        `표시 자릿수는 0 이상 ${SCALE} 이하의 정수여야 한다: ${fractionDigits}`
      );
    }
    const step = 10n ** BigInt(SCALE - fractionDigits);
    const magnitude = absolute(this.units);
    const rounded = (magnitude + step / 2n) / step;
    const text2 = formatFixed(rounded, fractionDigits);
    return this.units < 0n && rounded !== 0n ? `-${text2}` : text2;
  }
  /** 후행 0을 제거한 정규 문자열이다. 직렬화와 근거 기록에 사용한다. */
  toString() {
    const text2 = formatFixed(absolute(this.units), SCALE).replace(/\.?0+$/, "");
    return this.units < 0n ? `-${text2}` : text2;
  }
  /** JSON 직렬화에도 정규 문자열을 사용한다. 내부의 BigInt 값은 JSON으로 직렬화할 수 없기 때문이다. */
  toJSON() {
    return this.toString();
  }
};
function divideHalfEven(numerator, denominator) {
  const quotient = numerator / denominator;
  const remainder = numerator % denominator;
  if (remainder === 0n) {
    return quotient;
  }
  const twiceRemainder = absolute(remainder) * 2n;
  const divisor = absolute(denominator);
  const roundsAwayFromZero = twiceRemainder > divisor || twiceRemainder === divisor && quotient % 2n !== 0n;
  if (!roundsAwayFromZero) {
    return quotient;
  }
  const resultIsNegative = numerator < 0n !== denominator < 0n;
  return resultIsNegative ? quotient - 1n : quotient + 1n;
}
function absolute(value) {
  return value < 0n ? -value : value;
}
function formatFixed(magnitude, fractionDigits) {
  if (fractionDigits === 0) {
    return magnitude.toString();
  }
  const factor = 10n ** BigInt(fractionDigits);
  const fraction = (magnitude % factor).toString().padStart(fractionDigits, "0");
  return `${magnitude / factor}.${fraction}`;
}

// src/domain/value-objects/money.ts
var CURRENCY_CODE_PATTERN = /^[A-Z]{3}$/;
function isCurrencyCode(value) {
  return CURRENCY_CODE_PATTERN.test(value);
}
var Money = class _Money {
  amount;
  currency;
  constructor(amount, currency) {
    this.amount = amount;
    this.currency = currency;
  }
  /** 통화 코드는 ISO 4217 형식(대문자 3자리)이어야 한다. 차이 계산을 위해 음수 금액을 허용한다. */
  static of(amount, currency) {
    if (!isCurrencyCode(currency)) {
      throw new InvalidCurrencyError(currency);
    }
    return new _Money(amount, currency);
  }
  static zero(currency) {
    return _Money.of(Decimal.ZERO, currency);
  }
  plus(other) {
    this.assertSameCurrency(other);
    return new _Money(this.amount.plus(other.amount), this.currency);
  }
  minus(other) {
    this.assertSameCurrency(other);
    return new _Money(this.amount.minus(other.amount), this.currency);
  }
  times(factor) {
    return new _Money(this.amount.times(factor), this.currency);
  }
  dividedBy(divisor) {
    return new _Money(this.amount.dividedBy(divisor), this.currency);
  }
  compare(other) {
    this.assertSameCurrency(other);
    return this.amount.compare(other.amount);
  }
  equals(other) {
    return this.currency === other.currency && this.amount.equals(other.amount);
  }
  isZero() {
    return this.amount.isZero();
  }
  isNegative() {
    return this.amount.isNegative();
  }
  toString() {
    return `${this.amount.toString()} ${this.currency}`;
  }
  assertSameCurrency(other) {
    if (this.currency !== other.currency) {
      throw new CurrencyMismatchError(this.currency, other.currency);
    }
  }
};

// src/domain/enterprise/context.ts
var ENTERPRISE_SOURCE_KINDS = [
  "official_price",
  "public_benchmark",
  "public_statistics",
  "editorial_assessment",
  "organization_invoice",
  "telemetry",
  "labor_record",
  "commercial_contract",
  "user_assumption",
  "synthetic_fixture"
];
var UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
var FIXED_PUBLIC_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/;
var TIMESTAMP_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|[+-]\d{2}:\d{2})$/;
var validatedTimeZones = /* @__PURE__ */ new Set();
var TIME_ZONE_CACHE_LIMIT = 128;
function assertEnterpriseUuid(value, field = "id") {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
    throw new InvalidInputError(field, "식별자는 유효한 UUID여야 한다.");
  }
}
function assertEnterpriseScope(scope) {
  assertEnterpriseUuid(scope.organizationId, "organizationId");
  if (scope.dataMode !== "demo" && scope.dataMode !== "customer") {
    throw new InvalidInputError("dataMode", "자료 모드는 demo 또는 customer여야 한다.");
  }
}
function assertSameEnterpriseScope(expected, actual) {
  assertEnterpriseScope(expected);
  assertEnterpriseScope(actual);
  if (expected.organizationId.toLowerCase() !== actual.organizationId.toLowerCase()) {
    throw new InvalidInputError("organizationId", "다른 조직의 내부 자료를 참조할 수 없다.");
  }
  if (expected.dataMode !== actual.dataMode) {
    throw new InvalidInputError("dataMode", "다른 자료 모드의 내부 개정을 참조할 수 없다.");
  }
}
function assertEnterpriseTimestamp(value, field) {
  const match = typeof value === "string" ? TIMESTAMP_PATTERN.exec(value) : null;
  if (match === null) {
    throw new InvalidInputError(field, "시각은 UTC 또는 명시적 오프셋이 있는 ISO 날짜여야 한다.");
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const offset = match[8] ?? "";
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const daysInMonth = days[month - 1] ?? 0;
  const invalidOffset = offset !== "Z" && (Number(offset.slice(1, 3)) > 23 || Number(offset.slice(4, 6)) > 59);
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > daysInMonth || hour > 23 || minute > 59 || second > 59 || invalidOffset || !Number.isFinite(Date.parse(value))) {
    throw new InvalidInputError(field, "존재하지 않는 날짜 또는 시각이다.");
  }
}
function assertEnterprisePeriod(period) {
  assertEnterpriseTimestamp(period.start, "period.start");
  assertEnterpriseTimestamp(period.end, "period.end");
  if (Date.parse(period.end) <= Date.parse(period.start)) {
    throw new InvalidInputError("period.end", "기간의 종료는 시작보다 뒤여야 한다.");
  }
  if (typeof period.timeZone !== "string" || period.timeZone.trim() !== period.timeZone || /^[+-]/.test(period.timeZone)) {
    throw new InvalidInputError("period.timeZone", "기간의 시간대는 IANA 시간대여야 한다.");
  }
  if (!validatedTimeZones.has(period.timeZone)) {
    try {
      new Intl.DateTimeFormat("en", { timeZone: period.timeZone });
    } catch {
      throw new InvalidInputError("period.timeZone", "기간의 시간대는 유효한 IANA 시간대여야 한다.");
    }
    if (validatedTimeZones.size >= TIME_ZONE_CACHE_LIMIT)
      validatedTimeZones.delete(validatedTimeZones.values().next().value);
    validatedTimeZones.add(period.timeZone);
  }
}
function parseEnterpriseDecimal(value, field = "value") {
  if (typeof value !== "string" || value.length > MAX_DECIMAL_TEXT_LENGTH) {
    throw new InvalidInputError(
      field,
      `10진수 문자열은 ${MAX_DECIMAL_TEXT_LENGTH}자 이하여야 한다.`
    );
  }
  try {
    return Decimal.parse(value);
  } catch {
    throw new InvalidInputError(field, "소수점 이하 12자리까지의 10진수 문자열이어야 한다.");
  }
}
function assertEnterpriseEvidenceRef(ref, scope) {
  assertEnterpriseScope(scope);
  if (!ENTERPRISE_SOURCE_KINDS.includes(ref.dataType)) {
    throw new InvalidInputError("dataType", "근거의 자료 유형이 유효하지 않다.");
  }
  if (ref.scope === "public") {
    for (const field of ["revisionId", "applicabilityRevisionId"]) {
      if (typeof ref[field] !== "string" || !FIXED_PUBLIC_ID_PATTERN.test(ref[field]) || /^(latest|current|head)$/i.test(ref[field])) {
        throw new InvalidInputError(field, "공개 근거는 정확한 고정 개정 ID가 필요하다.");
      }
    }
    return;
  }
  if (ref.scope !== "organization") {
    throw new InvalidInputError("scope", "근거 범위는 public 또는 organization이어야 한다.");
  }
  assertSameEnterpriseScope(scope, ref);
  assertEnterpriseUuid(ref.revisionId, "revisionId");
  assertEnterpriseUuid(ref.applicabilityRevisionId, "applicabilityRevisionId");
}

// src/domain/enterprise/revision.ts
function assertEnterpriseRevisionRef(ref) {
  assertEnterpriseUuid(ref.entityId, "entityId");
  assertEnterpriseUuid(ref.revisionId, "revisionId");
  if (ref.entityId.toLowerCase() === ref.revisionId.toLowerCase()) {
    throw new InvalidInputError("revisionId", "영속 식별자와 개정 식별자는 달라야 한다.");
  }
}
function assertEnterpriseRevision(revision) {
  assertEnterpriseRevisionRef({ entityId: revision.entityId, revisionId: revision.id });
  for (const field of ["revisionNo", "schemaVersion"]) {
    if (!Number.isSafeInteger(revision[field]) || revision[field] < 1) {
      throw new InvalidInputError(field, "개정 번호와 스키마 버전은 양의 안전한 정수여야 한다.");
    }
  }
  if (revision.revisionNo === 1 ? revision.parentRevisionId !== null : revision.parentRevisionId === null) {
    throw new InvalidInputError(
      "parentRevisionId",
      "첫 개정은 부모가 없고 후속 개정에는 부모 개정이 필요하다."
    );
  }
  if (revision.parentRevisionId !== null) {
    assertEnterpriseUuid(revision.parentRevisionId, "parentRevisionId");
    const parentId = revision.parentRevisionId.toLowerCase();
    if (parentId === revision.id.toLowerCase() || parentId === revision.entityId.toLowerCase()) {
      throw new InvalidInputError("parentRevisionId", "부모는 별도 개정의 식별자여야 한다.");
    }
  }
  if (typeof revision.payloadHash !== "string" || !/^[a-f0-9]{64}$/.test(revision.payloadHash)) {
    throw new InvalidInputError("payloadHash", "개정 원문 해시는 소문자 SHA-256 형식이어야 한다.");
  }
  assertEnterpriseTimestamp(revision.createdAt, "createdAt");
  assertEnterpriseUuid(revision.createdBy, "createdBy");
}
function assertEnterpriseProvenance(provenance) {
  if (!ENTERPRISE_SOURCE_KINDS.includes(provenance.sourceKind)) {
    throw new InvalidInputError("sourceKind", "자료의 원천 유형이 유효하지 않다.");
  }
  if (typeof provenance.syntheticDependency !== "boolean" || provenance.sourceKind === "synthetic_fixture" && !provenance.syntheticDependency) {
    throw new InvalidInputError(
      "syntheticDependency",
      "합성 자료와 합성 의존은 true로 기록해야 한다."
    );
  }
}

// src/domain/shared/reason-codes.ts
var COST_AGGREGATE_REASON = Object.freeze({
  noComponents: "NO_COMPONENTS",
  allComponentsNotApplicable: "ALL_COMPONENTS_NOT_APPLICABLE",
  incompleteComponents: "INCOMPLETE_COMPONENTS"
});
var REASON_CODES = Object.freeze({
  missingPrice: "MISSING_PRICE",
  missingRequestCount: "MISSING_REQUEST_COUNT",
  missingThroughput: "MISSING_THROUGHPUT",
  missingCommitmentHistory: "MISSING_COMMITMENT_HISTORY",
  zeroUsers: "ZERO_USERS",
  zeroRequests: "ZERO_REQUESTS",
  zeroAllocationWeight: "ZERO_ALLOCATION_WEIGHT",
  zeroBaseline: "ZERO_BASELINE",
  zeroBudget: "ZERO_BUDGET",
  responseSpeedUnsupported: "RESPONSE_SPEED_UNSUPPORTED"
});
var SEARCH_REASON_CODES = Object.freeze({
  noCrossoverInRange: "NO_CROSSOVER_IN_RANGE",
  fixedCostExceeds: "FIXED_COST_EXCEEDS",
  minCapacityCostExceeds: "MIN_CAPACITY_COST_EXCEEDS",
  notFoundInRange: "NOT_FOUND_IN_RANGE"
});
var ELIGIBILITY_VIOLATION_CODES = Object.freeze({
  tierInsufficient: "TIER_INSUFFICIENT",
  dataConstraint: "DATA_CONSTRAINT",
  responseSpeedInsufficient: "RESPONSE_SPEED_INSUFFICIENT",
  usageModeUnsupported: "USAGE_MODE_UNSUPPORTED",
  workloadCurveMissing: "WORKLOAD_CURVE_MISSING"
});
var UNCONFIRMED_CONDITION_CODES = Object.freeze({
  responseSpeed: "RESPONSE_SPEED_UNCONFIRMED",
  seatUsageLimit: "SEAT_USAGE_LIMIT"
});
var COMPARABILITY_ISSUE_CODES = Object.freeze({
  pricingCondition: "PRICING_CONDITION",
  costBoundary: "COST_BOUNDARY",
  demandBasis: "DEMAND_BASIS"
});
var DECISION_GATE_REASON_CODES = Object.freeze({
  incompleteCost: "INCOMPLETE_COST",
  notComparable: "NOT_COMPARABLE",
  qualityConditionMissing: "QUALITY_CONDITION_MISSING",
  estimatedThroughput: "ESTIMATED_THROUGHPUT",
  throughputApproximated: "THROUGHPUT_APPROXIMATED",
  responseSpeedUnconfirmed: "RESPONSE_SPEED_UNCONFIRMED",
  seatUsageLimit: "SEAT_USAGE_LIMIT",
  priceUnverified: "PRICE_UNVERIFIED",
  qualityTierBelowRequired: "QUALITY_TIER_BELOW_REQUIRED"
});
var DECISION_CONDITION_CODES = Object.freeze({
  throughputAtLeast: "THROUGHPUT_AT_LEAST",
  throughputBelow: "THROUGHPUT_BELOW"
});
var SELECTION_ERROR_REASONS = Object.freeze({
  missingSelection: "MISSING_SELECTION",
  unknownWorkload: "UNKNOWN_WORKLOAD",
  unknownOption: "UNKNOWN_OPTION",
  ineligibleOption: "INELIGIBLE_OPTION"
});
var EXPERIMENT_SKIP_REASONS = Object.freeze({
  /** 좌석형 대안은 요청 수와 토큰 수로 비용이 바뀌지 않는다. */
  seatOption: "SEAT_OPTION",
  /** GPU 대안은 캐시와 배치 처리의 효과를 산정할 근거가 없다. */
  gpuOption: "GPU_OPTION",
  /** API 대안은 단가 조건과 GPU 운영 조건이 없다. */
  apiOption: "API_OPTION",
  /** GPU 구매 대안은 단가 조건이 없다. */
  purchaseOption: "PURCHASE_OPTION",
  /** 하드웨어 비교에서 추가한 대안은 입력한 단가 조건 1개의 가격만 있다. */
  hardwareOption: "HARDWARE_OPTION",
  noCachePricing: "NO_CACHE_PRICING",
  noBatchPricing: "NO_BATCH_PRICING",
  /** 사람이 응답을 기다리는 업무는 배치로 처리하지 않는다. */
  interactiveWorkload: "INTERACTIVE_WORKLOAD",
  /** 응답 속도 목표가 있는 업무는 배치로 처리하지 않는다. */
  responseTarget: "RESPONSE_TARGET",
  /** 하위 대안이 현재 선택한 대안과 같다. */
  sameOption: "SAME_OPTION",
  /** 하위 대안의 품질 등급이 현재 선택한 대안보다 낮지 않다. */
  notLowerTier: "NOT_LOWER_TIER",
  /** 하위 대안이 품질 등급 외의 업무 조건(데이터 처리, 사용 방식, 응답 속도)을 충족하지 않는다. */
  routedOptionIneligible: "ROUTED_OPTION_INELIGIBLE"
});
var EXPERIMENT_IMPACT_CODES = Object.freeze({
  /** 요구 품질 등급보다 낮은 대안으로 처리하는 요청이 있다. */
  qualityTierBelowRequired: "QUALITY_TIER_BELOW_REQUIRED",
  /** 하위 대안의 응답 속도 자료가 없어 응답 속도 목표 충족 여부를 확인하지 못했다. */
  responseSpeedUnconfirmed: "RESPONSE_SPEED_UNCONFIRMED",
  /** 새 단가 조건이 요구하는 약정 기간이다. */
  commitmentMonths: "COMMITMENT_MONTHS",
  /** GPU 가동률을 높이면 요청 대기 시간이 늘 수 있다. */
  utilizationIncreased: "UTILIZATION_INCREASED",
  /** 여유율을 낮추면 수요 증가에 대응할 용량이 줄어든다. */
  headroomReduced: "HEADROOM_REDUCED"
});

// src/domain/shared/missing-reasons.ts
function mergeMissingReasons(reasons) {
  const reasonCodes = [...new Set(reasons.map((reason) => reason.reasonCode))];
  const [onlyReasonCode] = reasonCodes;
  const merged = {
    reasonCode: reasonCodes.length === 1 && onlyReasonCode !== void 0 ? onlyReasonCode : COST_AGGREGATE_REASON.incompleteComponents,
    missingFields: Object.freeze([...new Set(reasons.flatMap((reason) => reason.missingFields))])
  };
  return Object.freeze(merged);
}

// src/domain/value-objects/cost-value.ts
var REASON_CODE_PATTERN = /^[A-Z][A-Z0-9_]*$/;
function calculatedCost(value) {
  const cost2 = { status: "calculated", value };
  return Object.freeze(cost2);
}
function unknownCost(reasonCode, missingFields, knownPartial) {
  assertReasonCode(reasonCode);
  const cost2 = {
    status: "unknown",
    reasonCode,
    missingFields: Object.freeze([...missingFields]),
    ...knownPartial === void 0 ? {} : { knownPartial }
  };
  return Object.freeze(cost2);
}
function notApplicableCost(reasonCode) {
  assertReasonCode(reasonCode);
  const cost2 = { status: "not_applicable", reasonCode };
  return Object.freeze(cost2);
}
function sumCosts(values) {
  if (values.length === 0) {
    return notApplicableCost(COST_AGGREGATE_REASON.noComponents);
  }
  const unknowns = values.filter((cost2) => cost2.status === "unknown");
  const knownTotal = addAll(values.flatMap(knownAmountOf));
  if (unknowns.length > 0) {
    const merged = mergeMissingReasons(unknowns);
    return unknownCost(merged.reasonCode, merged.missingFields, knownTotal);
  }
  if (knownTotal === void 0) {
    const notApplicables = values.filter((cost2) => cost2.status === "not_applicable");
    return notApplicableCost(
      commonReason(notApplicables, COST_AGGREGATE_REASON.allComponentsNotApplicable)
    );
  }
  return calculatedCost(knownTotal);
}
function knownAmountOf(cost2) {
  if (cost2.status === "calculated") {
    return [cost2.value];
  }
  if (cost2.status === "unknown" && cost2.knownPartial !== void 0) {
    return [cost2.knownPartial];
  }
  return [];
}
function addAll(amounts) {
  const [first, ...rest] = amounts;
  return first === void 0 ? void 0 : rest.reduce((total, amount) => total.plus(amount), first);
}
function commonReason(costs, fallback) {
  const [first, ...rest] = costs;
  if (first === void 0 || rest.some((cost2) => cost2.reasonCode !== first.reasonCode)) {
    return fallback;
  }
  return first.reasonCode;
}
function assertReasonCode(reasonCode) {
  if (!REASON_CODE_PATTERN.test(reasonCode)) {
    throw new InvalidArgumentError(`사유 코드는 대문자 스네이크 표기여야 한다: '${reasonCode}'`);
  }
}

// src/domain/tca/support-charge.ts
var SUPPORT_CHARGE_VERSION = "support-charge/1";
var SUPPORT_CHARGE_LIMITS = Object.freeze({
  lines: 1e4,
  tiers: 1e3,
  dependencies: 1e5
});
var scale = 10n ** 12n;
var exactDenominator = scale * scale;
function invalid(field, message) {
  throw new InvalidInputError(field, message);
}
function id(value, field) {
  assertEnterpriseUuid(value, field);
  return value.toLowerCase();
}
function decimal(value, field) {
  const parsed = parseEnterpriseDecimal(value, field);
  if (parsed.isNegative()) invalid(field, "지원료 정책의 금액·요율·구간은 음수일 수 없다.");
  return parsed;
}
function units(value) {
  return BigInt(value.toFixed(12).replace(".", ""));
}
function fromUnits(value) {
  const negative = value < 0n;
  const absolute2 = negative ? -value : value;
  return Decimal.parse(
    (negative ? "-" : "") + String(absolute2 / scale) + "." + String(absolute2 % scale).padStart(12, "0")
  );
}
function roundExact(numerator) {
  let quotient = numerator / scale;
  const twice = numerator % scale * 2n;
  if (twice > scale || twice === scale && quotient % 2n !== 0n) quotient++;
  return fromUnits(quotient);
}
function normalizeSupportChargePolicy(policy) {
  if (policy.version !== 1 || !isCurrencyCode(policy.currency) || !["list", "contract", "declared_assumption"].includes(policy.rateBasis))
    invalid("policy", "지원료 정책 버전·통화·가격 기준을 명시해야 한다.");
  const minimum = policy.minimumAmount === null ? null : decimal(policy.minimumAmount, "minimumAmount");
  const maximum = policy.maximumAmount === null ? null : decimal(policy.maximumAmount, "maximumAmount");
  if (minimum && maximum && minimum.compare(maximum) > 0)
    invalid("maximumAmount", "지원료 상한은 하한보다 작을 수 없다.");
  const common = {
    version: 1,
    currency: policy.currency,
    rateBasis: policy.rateBasis,
    minimumAmount: minimum?.toString() ?? null,
    maximumAmount: maximum?.toString() ?? null
  };
  if (policy.kind === "fixed")
    return { ...common, kind: "fixed", amount: decimal(policy.amount, "amount").toString() };
  if (policy.kind === "rate")
    return { ...common, kind: "rate", rate: decimal(policy.rate, "rate").toString() };
  if (policy.kind !== "graduated" && policy.kind !== "volume")
    invalid("kind", "지원료의 정액·요율·graduated·volume 정책을 명시해야 한다.");
  if (!Array.isArray(policy.tiers) || !policy.tiers.length || policy.tiers.length > SUPPORT_CHARGE_LIMITS.tiers)
    invalid("tiers", "지원료 구간의 수가 지원 범위 안에 있어야 한다.");
  let previous = Decimal.ZERO;
  const tiers = policy.tiers.map((tier, index) => {
    const rate = decimal(tier.rate, "tiers.rate").toString();
    if (tier.upTo === null) {
      if (index !== policy.tiers.length - 1)
        invalid("tiers.upTo", "무한 상한은 마지막 구간에만 지정한다.");
      return { upTo: null, rate };
    }
    const upper = decimal(tier.upTo, "tiers.upTo");
    if (upper.compare(previous) <= 0 || index === policy.tiers.length - 1)
      invalid("tiers.upTo", "구간 상한은 증가하고 마지막 구간은 무한 상한이어야 한다.");
    previous = upper;
    return { upTo: upper.toString(), rate };
  });
  return { ...common, kind: policy.kind, tiers };
}
function assertLine(input, line) {
  assertSameEnterpriseScope(input, line);
  assertEnterprisePeriod(line.period);
  if (line.currency !== input.currency || line.unit !== "money" || Date.parse(line.period.start) !== Date.parse(input.period.start) || Date.parse(line.period.end) !== Date.parse(input.period.end) || line.period.timeZone !== input.period.timeZone)
    invalid("lines", "지원료 모수의 기간·시간대·통화·금액 단위가 일치해야 한다.");
  const cost2 = line.cost;
  if (!cost2 || !["calculated", "unknown", "not_applicable"].includes(cost2.status))
    invalid("lines.cost", "모수 금액의 계산·미산정·적용 불가 상태가 필요하다.");
  const known = cost2.status === "calculated" ? cost2.value : cost2.status === "unknown" ? cost2.knownPartial : void 0;
  if (cost2.status === "calculated" && !(known instanceof Money) || known !== void 0 && (!(known instanceof Money) || !(known.amount instanceof Decimal) || known.currency !== input.currency))
    invalid("lines.cost", "모수 금액은 같은 통화의 Money여야 한다.");
  if (cost2.status === "unknown") {
    if (!Array.isArray(cost2.missingFields) || !cost2.missingFields.every((field) => typeof field === "string"))
      invalid("lines.cost", "미산정 모수의 누락 항목이 필요하다.");
    unknownCost(cost2.reasonCode, cost2.missingFields);
  }
  if (cost2.status === "not_applicable") notApplicableCost(cost2.reasonCode);
}
function graphMissing(root, selected, lines) {
  const children = (key) => key === root ? selected : lines.get(key)?.dependsOnLineIds.map((ref) => id(ref, "dependsOnLineIds"));
  const state = /* @__PURE__ */ new Map([[root, 1]]);
  const stack = [
    { key: root, next: 0, children: selected }
  ];
  const missing = /* @__PURE__ */ new Set();
  while (stack.length) {
    const current = stack.at(-1);
    if (current.next === current.children.length) {
      state.set(current.key, 2);
      stack.pop();
      continue;
    }
    const key = current.children[current.next++];
    if (state.get(key) === 1)
      invalid("dependsOnLineIds", "지원료는 자기 자신이나 순환하는 비용 모수를 참조할 수 없다.");
    if (state.get(key) === 2) continue;
    const dependencies = children(key);
    if (!dependencies) {
      missing.add(key);
      state.set(key, 2);
      continue;
    }
    state.set(key, 1);
    stack.push({ key, next: 0, children: dependencies });
  }
  return [...missing].sort();
}
function calculateSupportCharge(input) {
  assertEnterpriseScope(input);
  assertEnterprisePeriod(input.period);
  const root = id(input.supportLineId, "supportLineId");
  if (!isCurrencyCode(input.currency))
    invalid("currency", "지원료 통화는 유효한 통화 코드여야 한다.");
  const policy = normalizeSupportChargePolicy(input.policy);
  if (policy.currency !== input.currency)
    invalid("policy.currency", "지원료 정책과 모수의 통화가 일치해야 한다.");
  if (!Array.isArray(input.lines) || !Array.isArray(input.baseLineIds) || input.lines.length > SUPPORT_CHARGE_LIMITS.lines || input.baseLineIds.length > SUPPORT_CHARGE_LIMITS.lines)
    invalid("lines", "지원료 모수 행의 수가 지원 범위 안에 있어야 한다.");
  const selected = input.baseLineIds.map((value) => id(value, "baseLineIds")).sort();
  if (new Set(selected).size !== selected.length)
    invalid("baseLineIds", "같은 모수 행을 중복 지정할 수 없다.");
  const lines = /* @__PURE__ */ new Map();
  let dependencyCount = 0;
  for (const line of input.lines) {
    assertLine(input, line);
    const key = id(line.lineId, "lineId");
    if (key === root || lines.has(key))
      invalid("lineId", "지원료 출력 행이나 중복 행을 모수 목록에 넣을 수 없다.");
    if (!Array.isArray(line.dependsOnLineIds))
      invalid("dependsOnLineIds", "비용 모수의 의존 행 목록이 필요하다.");
    dependencyCount += line.dependsOnLineIds.length;
    if (dependencyCount > SUPPORT_CHARGE_LIMITS.dependencies)
      invalid("dependsOnLineIds", "비용 의존 관계의 수가 지원 범위 안에 있어야 한다.");
    line.dependsOnLineIds.forEach((ref) => id(ref, "dependsOnLineIds"));
    lines.set(key, line);
  }
  const selectedSet = new Set(selected);
  const excluded = [...lines.keys()].filter((key) => !selectedSet.has(key)).sort();
  const common = {
    formulaVersion: SUPPORT_CHARGE_VERSION,
    policy,
    includedBaseLineIds: selected,
    excludedBaseLineIds: excluded,
    segments: [],
    appliedMinimum: false,
    appliedMaximum: false
  };
  const finish = (base2, numerator2, segments2) => {
    const minimum = policy.minimumAmount === null ? null : units(Decimal.parse(policy.minimumAmount)) * scale;
    const maximum = policy.maximumAmount === null ? null : units(Decimal.parse(policy.maximumAmount)) * scale;
    const appliedMinimum = minimum !== null && numerator2 < minimum;
    const floored = appliedMinimum ? minimum : numerator2;
    const appliedMaximum = maximum !== null && floored > maximum;
    const bounded = appliedMaximum ? maximum : floored;
    return {
      ...common,
      base: base2,
      segments: segments2,
      appliedMinimum,
      appliedMaximum,
      cost: calculatedCost(Money.of(roundExact(bounded), input.currency))
    };
  };
  if (policy.kind === "fixed") {
    if (selected.length)
      invalid("baseLineIds", "정액 지원료에는 사용하지 않는 비용 모수를 지정하지 않는다.");
    return finish(
      notApplicableCost("SUPPORT_FIXED_NO_BASE"),
      units(Decimal.parse(policy.amount)) * scale,
      []
    );
  }
  if (!selected.length) invalid("baseLineIds", "요율 지원료의 적용 대상 비용 행을 명시해야 한다.");
  const missingGraph = graphMissing(root, selected, lines);
  const missingBase = selected.filter((key) => !lines.has(key));
  let total = Decimal.ZERO;
  let known = false;
  let applicable = false;
  const missingFields = /* @__PURE__ */ new Set();
  for (const key of selected) {
    const cost2 = lines.get(key)?.cost;
    if (!cost2) continue;
    if (cost2.status === "not_applicable") continue;
    applicable = true;
    if (cost2.status === "unknown") {
      missingFields.add("lines." + key + ".cost");
      cost2.missingFields.forEach((field) => missingFields.add("lines." + key + "." + field));
    }
    const value = cost2.status === "calculated" ? cost2.value : cost2.knownPartial;
    if (value) {
      total = total.plus(value.amount);
      known = true;
    }
  }
  const missingReason = missingBase.length ? "SUPPORT_BASE_LINE_MISSING" : missingGraph.length ? "SUPPORT_DEPENDENCY_MISSING" : missingFields.size ? "SUPPORT_BASE_UNCONFIRMED" : null;
  if (missingReason) {
    missingGraph.forEach((key) => missingFields.add("lines." + key));
    const fields = [...missingFields].sort();
    return {
      ...common,
      base: unknownCost(missingReason, fields, known ? Money.of(total, input.currency) : void 0),
      // volume은 경계에서 요율이 낮아질 수 있어 부분 모수를 지원료 하한으로 표시하지 않습니다.
      cost: unknownCost(missingReason, fields)
    };
  }
  if (!applicable) {
    const base2 = notApplicableCost("SUPPORT_BASE_NOT_APPLICABLE");
    return { ...common, base: base2, cost: base2 };
  }
  if (total.isNegative()) invalid("base", "적용 대상 비용 합계는 음수 지원료 모수가 될 수 없다.");
  const base = calculatedCost(Money.of(total, input.currency));
  const segments = [];
  let numerator = 0n;
  const add = (quantity, rate) => {
    const exact = units(quantity) * units(Decimal.parse(rate));
    numerator += exact;
    segments.push({
      quantity: quantity.toString(),
      rate,
      exactAmount: { numerator: String(exact), denominator: String(exactDenominator) }
    });
  };
  if (policy.kind === "rate") add(total, policy.rate);
  else if (policy.kind === "volume") {
    const tier = policy.tiers.find(
      (row) => row.upTo === null || total.compare(Decimal.parse(row.upTo)) <= 0
    );
    add(total, tier.rate);
  } else {
    let previous = Decimal.ZERO;
    for (const tier of policy.tiers) {
      if (total.compare(previous) <= 0) break;
      const end = tier.upTo === null || total.compare(Decimal.parse(tier.upTo)) <= 0 ? total : Decimal.parse(tier.upTo);
      add(end.minus(previous), tier.rate);
      previous = end;
    }
  }
  return finish(base, numerator, segments);
}

// src/domain/tca/support-charge-revision.ts
var SUPPORT_CHARGE_SOURCE_PREFIX = "support-charge/1:";
function supportChargeSourceId(tags) {
  const refs = tags.filter((tag) => tag.startsWith(SUPPORT_CHARGE_SOURCE_PREFIX));
  if (refs.length > 1)
    throw new InvalidInputError("tags", "지원료 비용 행은 하나의 고정 계산을 참조한다.");
  if (refs.length === 0) return null;
  const id2 = refs[0].slice(SUPPORT_CHARGE_SOURCE_PREFIX.length);
  assertEnterpriseUuid(id2, "supportChargeCalculationId");
  return id2;
}
function assertSupportChargePolicyRevision(value) {
  assertEnterpriseScope(value);
  assertEnterpriseRevision(value);
  if (value.schemaVersion !== 1 || value.name.trim().length === 0 || value.name.length > 200)
    throw new InvalidInputError("supportPolicy", "지원료 정책의 형식과 이름이 필요하다.");
  assertEnterpriseUuid(value.boundaryRevisionId, "boundaryRevisionId");
  normalizeSupportChargePolicy(value.policy);
  value.evidence.forEach((ref) => assertEnterpriseEvidenceRef(ref, value));
  if (value.policy.rateBasis !== "declared_assumption" && value.evidence.length === 0)
    throw new InvalidInputError("evidence", "공시·계약 지원료는 고정 근거가 필요하다.");
  if (value.policy.rateBasis === "declared_assumption" && value.assumptions.length === 0)
    throw new InvalidInputError("assumptions", "가정 지원료의 설명이 필요하다.");
  for (const text2 of value.assumptions)
    if (typeof text2 !== "string" || text2.trim().length === 0 || text2.length > 2e3)
      throw new InvalidInputError("assumptions", "지원료 가정 설명이 유효해야 한다.");
}

// src/domain/tca/legacy-plan-projection.ts
var hash = /^[a-f0-9]{64}$/;
function assertLegacyPlanProjection(p) {
  assertEnterpriseScope(p);
  for (const key of [
    "id",
    "createdBy",
    "projectId",
    "scenarioId",
    "scenarioRevisionId",
    "sourceRunId"
  ])
    assertEnterpriseUuid(p[key], key);
  assertEnterpriseTimestamp(p.createdAt, "createdAt");
  if (p.format !== "ai-cost-dashboard/legacy-plan-projection" || p.version !== 1 || !["1.3.0", "2.0.0"].includes(p.sourceEngineVersion) || !["selected", "baseline"].includes(p.selection) || p.quantityBasis !== "declared_assumption" || p.syntheticDependency !== true)
    throw new InvalidInputError("projection", "고정 구형 실행과 합성 가정 분류가 필요하다.");
  for (const key of [
    "payloadHash",
    "revisionInputHash",
    "nativeInputHash",
    "sourceResultHash",
    "sourceDocumentHash",
    "sourceManifestHash",
    "projectionArtifactHash"
  ])
    if (!hash.test(p[key])) throw new InvalidInputError(key, "고정 SHA256이 필요하다.");
  if (!hash.test(p.referenceSnapshot.contentHash) || p.referenceSnapshot.releaseId.length === 0 || p.sourceEngineArtifactTag.length === 0)
    throw new InvalidInputError("source", "원래 고정 릴리스와 opaque 엔진 태그가 필요하다.");
  const classifications = new Map(p.classificationRevisions.map((c) => [c.id, c]));
  if (classifications.size === 0 || classifications.size !== p.classificationRevisions.length)
    throw new InvalidInputError("classifications", "명시적 업무 등록이 필요하다.");
  for (const c of classifications.values()) {
    assertEnterpriseUuid(c.id);
    assertEnterpriseUuid(c.projectWorkloadId);
    if (!hash.test(c.hash) || c.templateWorkloadId.length === 0)
      throw new InvalidInputError("classification", "고정 등록 해시가 필요하다.");
  }
  const periods = new Map(p.periods.map((x) => [x.periodId, x]));
  if (periods.size === 0 || periods.size !== p.periods.length)
    throw new InvalidInputError("periods", "기간별 명시적 달력 연결이 필요하다.");
  for (const period of periods.values()) {
    assertEnterprisePeriod(period.servicePeriod);
    if (period.cashDate !== null) assertEnterpriseTimestamp(period.cashDate, "cashDate");
    if (period.periodId.length === 0 || period.mappingReason.trim().length === 0 || !parseEnterpriseDecimal(period.nativeMonths).isPositive() || !["calendar_months", "explicit_assumption"].includes(period.mappingPolicy))
      throw new InvalidInputError("period", "기간 연결 이유가 필요하다.");
  }
  for (const p2 of periods.values())
    if (p2.mappingPolicy === "calendar_months") {
      const parts = (at) => {
        const values = new Intl.DateTimeFormat("en-GB", {
          timeZone: p2.servicePeriod.timeZone,
          year: "numeric",
          month: "numeric",
          day: "numeric",
          hour: "numeric",
          minute: "numeric",
          second: "numeric",
          hourCycle: "h23"
        }).formatToParts(new Date(at));
        const get = (key) => Number(values.find((x) => x.type === key)?.value);
        if (get("day") !== 1 || get("hour") !== 0 || get("minute") !== 0 || get("second") !== 0 || new Date(at).getUTCMilliseconds() !== 0)
          throw new InvalidInputError(
            "mappingPolicy",
            "같은 달력 개월은 명시한 시간대의 월 시작에서만 연결한다."
          );
        return { year: get("year"), month: get("month") };
      };
      const a = parts(p2.servicePeriod.start), b = parts(p2.servicePeriod.end);
      if (!parseEnterpriseDecimal(p2.nativeMonths).equals(
        parseEnterpriseDecimal(String((b.year - a.year) * 12 + b.month - a.month))
      ))
        throw new InvalidInputError("nativeMonths", "달력 개월과 원래 계산 기간이 같아야 한다.");
    }
  const rows = /* @__PURE__ */ new Set();
  for (const row of p.rows) {
    if (!hash.test(row.rowKey) || rows.has(row.rowKey) || row.source.selection !== p.selection || !periods.has(row.source.periodId))
      throw new InvalidInputError("row", "동일 고정 원천 행을 한 번만 저장한다.");
    rows.add(row.rowKey);
    assertEnterpriseUuid(row.economicEventId);
    assertEnterprisePeriod(row.servicePeriod);
    if (row.cashDate !== null) assertEnterpriseTimestamp(row.cashDate, "cashDate");
    if (row.classificationRevisionIds.length === 0 || new Set(row.classificationRevisionIds).size !== row.classificationRevisionIds.length || row.classificationRevisionIds.some((id2) => !classifications.has(id2)) || row.projectWorkloadIds.length !== row.classificationRevisionIds.length || row.classificationRevisionIds.some(
      (id2, i) => classifications.get(id2).projectWorkloadId !== row.projectWorkloadIds[i]
    ))
      throw new InvalidInputError(
        "row.classifications",
        "같은 고정 등록과 업무 참조를 대사해야 한다."
      );
  }
}

// src/application/tca/fixed-projections.ts
function projectionManifestForLines(lines, fixed) {
  const result = [];
  const used = /* @__PURE__ */ new Set();
  for (const line of lines) {
    if (line.sourceProjection === void 0) continue;
    const matches = fixed.filter(
      (f2) => f2.lineRevisionId === line.id && f2.projection.id === line.sourceProjection.projectionId
    );
    if (matches.length !== 1) throw new PlatformError("INTEGRITY_VIOLATION");
    const f = matches[0], p = f.projection;
    assertLegacyPlanProjection(p);
    assertSameEnterpriseScope(line, p);
    const row = p.rows.find((r) => r.rowKey === line.sourceProjection.rowKey);
    if (!row || used.has(f) || row.economicEventId !== line.economicEventId)
      throw new PlatformError("INTEGRITY_VIOLATION");
    used.add(f);
    result.push({
      lineRevisionId: line.id,
      projection: { id: p.id, hash: p.payloadHash, artifactHash: p.projectionArtifactHash },
      rowKey: row.rowKey,
      economicEventId: row.economicEventId,
      source: {
        runId: p.sourceRunId,
        scenarioRevisionId: p.scenarioRevisionId,
        inputHash: p.nativeInputHash,
        resultHash: p.sourceResultHash,
        documentHash: p.sourceDocumentHash,
        manifestHash: p.sourceManifestHash
      },
      classifications: row.classificationRevisionIds.map((id2) => {
        const c = p.classificationRevisions.find((r) => r.id === id2);
        if (!c) throw new PlatformError("INTEGRITY_VIOLATION");
        return { id: c.id, hash: c.hash };
      })
    });
  }
  if (used.size !== fixed.length) throw new PlatformError("INTEGRITY_VIOLATION");
  return result;
}

// src/domain/tca/cost-boundary-revision.ts
var TCA_CATEGORIES = [
  "model_api",
  "ai_seats",
  "compute",
  "facility_energy",
  "data_search",
  "platform",
  "personnel",
  "security_controls",
  "model_development",
  "change_management",
  "maintenance_support"
];
function assertCostBoundaryRevision(boundary) {
  assertEnterpriseScope(boundary);
  assertEnterpriseRevision(boundary);
  assertEnterprisePeriod(boundary.period);
  if (boundary.schemaVersion !== 1 || boundary.taxonomyVersion !== "tca-taxonomy/1" || !isCurrencyCode(boundary.reportingCurrency) || !["nominal_cash", "period_cost"].includes(boundary.recognitionBasis) || !["exclude", "include_nonrecoverable", "reported"].includes(boundary.taxPolicy))
    throw new InvalidInputError(
      "boundary",
      "비용 경계의 형식·분류·통화·인식·세금 정책이 유효해야 한다."
    );
  if (boundary.target.type === "service")
    assertEnterpriseRevisionRef({
      entityId: boundary.target.serviceId,
      revisionId: boundary.target.serviceRevisionId
    });
  else if (boundary.target.type === "project") {
    assertEnterpriseUuid(boundary.target.projectId, "projectId");
    const ids = /* @__PURE__ */ new Set();
    for (const id2 of boundary.target.workloadIds) {
      assertEnterpriseUuid(id2, "workloadIds");
      if (ids.has(id2.toLowerCase()))
        throw new InvalidInputError("workloadIds", "업무를 중복 지정할 수 없다.");
      ids.add(id2.toLowerCase());
    }
  } else throw new InvalidInputError("target", "고정 업무 또는 프로젝트 범위가 필요하다.");
  for (const field of ["fxPolicyRevisionId", "allocationPolicyRevisionId"])
    if (boundary[field] !== null) assertEnterpriseUuid(boundary[field], field);
  const categories = /* @__PURE__ */ new Set();
  for (const category of boundary.categoryScope) {
    if (!TCA_CATEGORIES.includes(category.categoryId) || categories.has(category.categoryId) || !["included", "excluded", "not_applicable", "unknown"].includes(category.status))
      throw new InvalidInputError("categoryScope", "분류와 포함 상태는 중복 없이 지정해야 한다.");
    categories.add(category.categoryId);
    if (typeof category.ownerRole !== "string" || category.ownerRole.trim().length === 0 || category.ownerRole.length > 200)
      throw new InvalidInputError("ownerRole", "경계를 확인할 담당 역할이 필요하다.");
    if ((category.status === "excluded" || category.status === "not_applicable") && (typeof category.reason !== "string" || category.reason.trim().length === 0))
      throw new InvalidInputError("reason", "제외 또는 적용 불가에는 사유가 필요하다.");
  }
  const inputs = /* @__PURE__ */ new Set();
  for (const input of boundary.expectedInputs) {
    if (typeof input.key !== "string" || input.key.trim().length === 0 || input.key.length > 200 || inputs.has(input.key) || !TCA_CATEGORIES.includes(input.categoryId) || typeof input.required !== "boolean")
      throw new InvalidInputError(
        "expectedInputs",
        "필요한 입력의 이름·분류·필수 여부가 유효해야 한다."
      );
    inputs.add(input.key);
    if (!boundary.categoryScope.some(
      (category) => category.categoryId === input.categoryId && category.status === "included"
    ))
      throw new InvalidInputError("expectedInputs", "필요 입력은 포함한 분류에 연결해야 한다.");
  }
}

// src/domain/enterprise/discount-factor.ts
var DISCOUNT_SUPPORT_V1 = Object.freeze({
  maxFlows: 1e4,
  maxPeriodIndex: 1200,
  maxDatedDays: 36500,
  maxDistinctDatedDays: 1200,
  internalDigits: 48,
  maxRootIterations: 512,
  maxAbsoluteAmount: "1000000000000000000000000",
  minimumRate: "-0.9",
  maximumRate: "1"
});
var scale2 = 10n ** 12n;
function rational(numerator, denominator = 1n) {
  if (denominator === 0n) throw new InvalidInputError("denominator", "유리수 분모는 0일 수 없다.");
  if (denominator < 0n) {
    numerator = -numerator;
    denominator = -denominator;
  }
  let a = numerator < 0n ? -numerator : numerator, b = denominator;
  while (b !== 0n) {
    const remainder = a % b;
    a = b;
    b = remainder;
  }
  return { numerator: numerator / a, denominator: denominator / a };
}
function decimalRational(value) {
  const normalized = (typeof value === "string" ? parseEnterpriseDecimal(value) : value).toString();
  const negative = normalized.startsWith("-"), unsigned = negative ? normalized.slice(1) : normalized;
  const [whole = "0", fraction = ""] = unsigned.split(".");
  return rational((negative ? -1n : 1n) * BigInt(whole + fraction), 10n ** BigInt(fraction.length));
}
function multiplyRational(a, b) {
  return rational(a.numerator * b.numerator, a.denominator * b.denominator);
}
function roundRational12(value) {
  const negative = value.numerator < 0n;
  const scaled = (negative ? -value.numerator : value.numerator) * scale2;
  let units3 = scaled / value.denominator;
  const twiceRemainder = scaled % value.denominator * 2n;
  if (twiceRemainder > value.denominator || twiceRemainder === value.denominator && units3 % 2n !== 0n)
    units3 += 1n;
  const text2 = `${negative && units3 !== 0n ? "-" : ""}${units3 / scale2}.${(units3 % scale2).toString().padStart(12, "0")}`;
  return Decimal.parse(text2);
}

// src/domain/tca/charge-units.ts
var rounding = Object.freeze({ scale: 12, mode: "half_even" });
var CHARGE_UNIT_SUPPORT = Object.freeze({
  maxDecimalTextLength: MAX_DECIMAL_TEXT_LENGTH,
  maxFactorIntegerDigits: MAX_DECIMAL_TEXT_LENGTH,
  maxUnitTextLength: 200,
  rounding
});
function unknown(reason, field) {
  return Object.freeze({
    cost: unknownCost(reason, [field]),
    exactAmount: null,
    rounding,
    appliedConversionPins: Object.freeze([])
  });
}
function validUnit(unit) {
  return unit !== null && typeof unit === "object" && [unit.id, unit.dimension].every(
    (value) => typeof value === "string" && value.length > 0 && value.length <= CHARGE_UNIT_SUPPORT.maxUnitTextLength && value.trim() === value && !/[\u0000-\u001f\u007f]/.test(value)
  );
}
function sameUnit(a, b) {
  return a.id === b.id && a.dimension === b.dimension;
}
function fixedAdoptedPin(pin) {
  if (!pin || pin.adopted !== true || typeof pin.payloadHash !== "string" || !/^[a-f0-9]{64}$/.test(pin.payloadHash))
    return false;
  try {
    assertEnterpriseUuid(pin.revisionId);
    return true;
  } catch {
    return false;
  }
}
function positiveFactor(factor) {
  if (!factor || ![factor.numerator, factor.denominator].every(
    (value) => typeof value === "string" && value.length <= CHARGE_UNIT_SUPPORT.maxFactorIntegerDigits && /^[0-9]+$/.test(value)
  ))
    return null;
  const numerator = BigInt(factor.numerator), denominator = BigInt(factor.denominator);
  return numerator > 0n && denominator > 0n ? rational(numerator, denominator) : null;
}
function parsedDecimal(value) {
  if (typeof value !== "string") return null;
  try {
    return decimalRational(value);
  } catch {
    return null;
  }
}
function calculateChargeAmount(input) {
  if (input.quantity === null) return unknown("CHARGE_QUANTITY_MISSING", "quantity");
  if (input.rate === null) return unknown("CHARGE_RATE_MISSING", "rate");
  if (!(input.rate.price instanceof Money)) return unknown("CHARGE_RATE_MISSING", "rate.price");
  if (input.currency === null || !isCurrencyCode(input.currency))
    return unknown("CHARGE_CURRENCY_INVALID", "currency");
  const quantity = parsedDecimal(input.quantity.value);
  if (quantity === null || quantity.numerator < 0n)
    return unknown("CHARGE_QUANTITY_INVALID", "quantity.value");
  if (input.rate.per === null) return unknown("CHARGE_DENOMINATOR_INVALID", "rate.per");
  const per = parsedDecimal(input.rate.per.quantity);
  if (per === null || per.numerator <= 0n)
    return unknown("CHARGE_DENOMINATOR_INVALID", "rate.per.quantity");
  if (!validUnit(input.quantity.unit)) return unknown("CHARGE_UNIT_INVALID", "quantity.unit");
  if (!validUnit(input.rate.per.unit)) return unknown("CHARGE_UNIT_INVALID", "rate.per.unit");
  if (input.quantity.unit.dimension !== input.rate.per.unit.dimension)
    return unknown("CHARGE_DIMENSION_MISMATCH", "rate.per.unit.dimension");
  let unitFactor = rational(1n), fxFactor = rational(1n);
  const pins = [];
  if (sameUnit(input.quantity.unit, input.rate.per.unit)) {
    if (input.unitConversion !== null)
      return unknown("CHARGE_UNEXPECTED_CONVERSION", "unitConversion");
  } else {
    if (input.unitConversion === null)
      return unknown("CHARGE_UNIT_CONVERSION_REQUIRED", "unitConversion");
    const conversion = input.unitConversion;
    const factor = positiveFactor(conversion.factor);
    if (!validUnit(conversion.fromUnit) || !validUnit(conversion.toUnit) || !sameUnit(input.quantity.unit, conversion.fromUnit) || !sameUnit(input.rate.per.unit, conversion.toUnit) || !fixedAdoptedPin(conversion.evidence) || factor === null)
      return unknown("CHARGE_UNIT_CONVERSION_INVALID", "unitConversion");
    unitFactor = factor;
    pins.push(conversion.evidence);
  }
  if (input.rate.price.currency === input.currency) {
    if (input.fxConversion !== null) return unknown("CHARGE_UNEXPECTED_CONVERSION", "fxConversion");
  } else {
    if (input.fxConversion === null) return unknown("CHARGE_FX_REQUIRED", "fxConversion");
    const conversion = input.fxConversion;
    const factor = positiveFactor(conversion.factor);
    if (conversion.fromCurrency !== input.rate.price.currency || conversion.toCurrency !== input.currency || !fixedAdoptedPin(conversion.evidence) || factor === null)
      return unknown("CHARGE_FX_INVALID", "fxConversion");
    fxFactor = factor;
    pins.push(conversion.evidence);
  }
  const exact = multiplyRational(
    multiplyRational(
      multiplyRational(quantity, unitFactor),
      rational(per.denominator, per.numerator)
    ),
    multiplyRational(decimalRational(input.rate.price.amount), fxFactor)
  );
  return Object.freeze({
    cost: calculatedCost(Money.of(roundRational12(exact), input.currency)),
    exactAmount: Object.freeze({
      numerator: exact.numerator.toString(),
      denominator: exact.denominator.toString()
    }),
    rounding,
    appliedConversionPins: Object.freeze(pins.map((pin) => Object.freeze({ ...pin })))
  });
}

// src/domain/tca/unit-charge-line.ts
function cost(value) {
  return value.status === "calculated" ? {
    status: value.status,
    value: { amount: value.value.amount.toString(), currency: value.value.currency }
  } : value.status === "unknown" ? {
    status: value.status,
    reasonCode: value.reasonCode,
    missingFields: value.missingFields,
    knownPartial: value.knownPartial === void 0 ? void 0 : {
      amount: value.knownPartial.amount.toString(),
      currency: value.knownPartial.currency
    }
  } : value;
}
function comparable(value) {
  return {
    cost: cost(value.cost),
    exactAmount: value.exactAmount,
    rounding: value.rounding,
    appliedConversionPins: value.appliedConversionPins.map((p) => ({
      revisionId: p.revisionId,
      payloadHash: p.payloadHash,
      adopted: p.adopted
    }))
  };
}
function assertUnitChargeLine(value, amount) {
  const fail = () => new InvalidInputError(
    "unitCharge",
    "명시 단위 계산과 고정 변환 근거가 저장 금액과 일치해야 한다."
  );
  if (value.format !== "ai-cost-dashboard/unit-charge" || value.version !== 1 || value.input.rate?.price !== null && value.input.rate?.price !== void 0 && !(value.input.rate.price instanceof Money))
    throw fail();
  const expected = calculateChargeAmount(value.input);
  if (JSON.stringify(comparable(expected)) !== JSON.stringify(comparable(value.calculation)) || JSON.stringify(cost(expected.cost)) !== JSON.stringify(cost(amount)))
    throw fail();
  const conversions = [value.input.unitConversion, value.input.fxConversion].filter(
    (c) => c !== null
  );
  if (conversions.length !== value.conversionFacts.length) throw fail();
  for (const [index, conversion] of conversions.entries()) {
    const fact = value.conversionFacts[index];
    if (fact.evidence.revisionId !== conversion.evidence.revisionId || (fact.document.kind === "unit" ? value.input.unitConversion !== conversion : value.input.fxConversion !== conversion) || JSON.stringify(fact.document.factor) !== JSON.stringify(conversion.factor))
      throw fail();
    if (fact.document.kind === "unit") {
      const c = value.input.unitConversion;
      if (JSON.stringify(fact.document.fromUnit) !== JSON.stringify(c.fromUnit) || JSON.stringify(fact.document.toUnit) !== JSON.stringify(c.toUnit))
        throw fail();
    } else {
      const c = value.input.fxConversion;
      if (fact.document.fromCurrency !== c.fromCurrency || fact.document.toCurrency !== c.toCurrency)
        throw fail();
    }
  }
}

// src/domain/enterprise/decision-fact-lineage.ts
function assertDecisionFactIdentity(value) {
  if (!value || [value.sourceRecordKey, value.sourceRevision].some(
    (v) => typeof v !== "string" || !v.trim() || v.length > 512 || v.includes("\0") || !v.isWellFormed()
  ))
    throw new InvalidInputError("factIdentity", "고정 원천 키와 개정이 필요합니다.");
}

// src/domain/tca/decision-fact-cost-source.ts
function assertDecisionFactCostSource(source) {
  const hash2 = (value) => {
    if (!/^[a-f0-9]{64}$/.test(value))
      throw new InvalidInputError("sourceDecisionFact", "고정 원천 해시가 필요합니다.");
  };
  if (!["decision-fact-costs/1", "decision-fact-costs/2"].includes(source.policyVersion) || source.policyVersion === "decision-fact-costs/2" !== (source.reconciliation !== void 0) || source.dependencies.length > 1e3 || source.history.length < 1 || source.history.length > 256 || source.limitations.length > 100)
    throw new InvalidInputError(
      "sourceDecisionFact",
      "지원하는 정책과 원천 참조 범위가 필요합니다."
    );
  if (source.reconciliation) {
    const reconciliation = source.reconciliation;
    if (reconciliation.policyVersion !== "decision-cost-reconciliation/1" || reconciliation.inputs.length < 1 || reconciliation.inputs.length > 256)
      throw new InvalidInputError("reconciliation", "고정 대사 정책과 참여 원천이 필요합니다.");
    hash2(reconciliation.resultHash);
    const ids = new Set(reconciliation.inputs.map((input) => input.fact.recordId));
    if (ids.size !== reconciliation.inputs.length || !ids.has(source.fact.recordId))
      throw new InvalidInputError("reconciliation", "중복 없는 참여 원천과 주 원천이 필요합니다.");
    for (const input of reconciliation.inputs)
      assertDecisionFactCostSource({
        ...input,
        policyVersion: "decision-fact-costs/1",
        inputFingerprint: source.inputFingerprint,
        dependencies: source.dependencies
      });
  }
  hash2(source.inputFingerprint);
  hash2(source.mapping.payloadHash);
  assertEnterpriseUuid(source.mapping.revisionId);
  for (const pin of [source.fact, ...source.dependencies, ...source.history]) {
    assertDecisionFactIdentity(pin);
    if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(pin.sourceId))
      throw new InvalidInputError("sourceId", "등록한 원천 식별자가 필요합니다.");
    hash2(pin.payloadHash);
  }
  for (const pin of [source.fact, ...source.dependencies]) assertEnterpriseUuid(pin.recordId);
  for (const limit of source.limitations)
    if (!/^[A-Z][A-Z0-9_]{0,99}$/.test(limit))
      throw new InvalidInputError("limitations", "정의한 입력 제한 코드가 필요합니다.");
  if (!source.history.some(
    (pin) => pin.sourceId === source.fact.sourceId && pin.sourceRecordKey === source.fact.sourceRecordKey && pin.sourceRevision === source.fact.sourceRevision && pin.payloadHash === source.fact.payloadHash
  ))
    throw new InvalidInputError("history", "주 원천은 고정 정정 이력에 포함되어야 합니다.");
}

// src/domain/tca/decision-model-cost-source.ts
var DECISION_MODEL_COST_POLICY = "decision-model-costs/1";
var DECISION_MODEL_ROLE_LABOR_COST_POLICY = "decision-model-costs/3";
var DECISION_MODEL_LABOR_COST_POLICY = "decision-model-costs/2";
var DECISION_MODEL_COST_ROW_KINDS = [
  "input_tokens",
  "output_tokens",
  "personnel",
  "fixed_cost"
];
function assertDecisionModelCostSource(source, scope) {
  const fail = (field) => {
    throw new InvalidInputError(field, "고정 운영 모델의 직접비 추정 원천을 확인해야 합니다.");
  };
  for (const id2 of [
    source.model.id,
    source.sourceEvaluation.id,
    source.case.id,
    source.case.revisionId,
    source.alternativeRevisionId
  ])
    assertEnterpriseUuid(id2);
  for (const hash2 of [
    source.model.hash,
    source.model.sourceManifestHash,
    source.sourceEvaluation.fingerprint,
    source.analysisEngineArtifactHash,
    source.projectionHash
  ])
    if (!/^[a-f0-9]{64}$/.test(hash2)) fail("sourceDecisionModel.hash");
  if (source.format !== "ai-cost-dashboard/decision-model-cost-source" || !(source.version === 1 && source.projectionPolicyVersion === DECISION_MODEL_COST_POLICY || source.version === 2 && source.projectionPolicyVersion === DECISION_MODEL_LABOR_COST_POLICY || source.version === 3 && source.projectionPolicyVersion === DECISION_MODEL_ROLE_LABOR_COST_POLICY) || source.costScope !== "direct_only" || source.recognitionBasis !== "period_cost" || source.purpose !== "conditional_operating_estimate" || !DECISION_MODEL_COST_ROW_KINDS.includes(source.rowKind))
    fail("sourceDecisionModel");
  const demand = source.baseDemand, value = parseEnterpriseDecimal(demand.value), multiplier = parseEnterpriseDecimal(demand.multiplier), total = parseEnterpriseDecimal(demand.total);
  if (value.isNegative() || !multiplier.isPositive() || !value.times(multiplier).equals(total) || !["item", "request"].includes(demand.unit) || !demand.populationId.trim() || demand.populationId.length > 200)
    fail("sourceDecisionModel.baseDemand");
  const classification = source.fixedCostClassification;
  if (source.rowKind === "fixed_cost" && classification === null)
    fail("sourceDecisionModel.fixedCostClassification");
  if (classification) {
    if (!TCA_CATEGORIES.includes(classification.categoryId) || !classification.policyVersion.trim() || classification.policyVersion.length > 200 || !classification.reason.trim() || classification.reason.length > 2e3)
      fail("sourceDecisionModel.fixedCostClassification");
    assertEnterpriseEvidenceRef(classification.evidence, scope);
  }
}

// src/domain/tca/cost-line.ts
var TCA_LEGACY_COMPONENTS = {
  model_api: ["compute"],
  ai_seats: ["software"],
  compute: ["compute"],
  facility_energy: ["facility"],
  data_search: ["compute", "software"],
  platform: ["software"],
  personnel: ["personnel"],
  security_controls: ["software", "personnel"],
  model_development: ["compute", "personnel"],
  change_management: ["personnel", "software"],
  maintenance_support: ["maintenance"]
};
function knownLineAmount(value) {
  return value.status === "calculated" ? value.value : value.status === "unknown" ? value.knownPartial : void 0;
}
function assertCostLineRevision(line) {
  assertEnterpriseScope(line);
  assertEnterpriseRevision(line);
  assertEnterpriseProvenance(line.provenance);
  if (![1, 2, 3, 4].includes(line.schemaVersion))
    throw new InvalidInputError("schemaVersion", "지원하지 않는 비용 행 형식이다.");
  if (line.schemaVersion === 2 !== (line.unitCharge !== void 0))
    throw new InvalidInputError("unitCharge", "v2에만 명시 단위 계산을 저장한다.");
  if (line.schemaVersion === 3 !== (line.sourceDecisionFact !== void 0))
    throw new InvalidInputError("sourceDecisionFact", "v3에만 자동 수집 원천을 고정합니다.");
  if (line.schemaVersion === 4 !== (line.sourceDecisionModel !== void 0))
    throw new InvalidInputError(
      "sourceDecisionModel",
      "v4에만 고정 운영 모델의 조건부 직접비 원천을 저장합니다."
    );
  if (line.sourceDecisionModel !== void 0) {
    const source = line.sourceDecisionModel;
    assertDecisionModelCostSource(source, line);
    const category = source.rowKind === "personnel" ? "personnel" : source.rowKind === "fixed_cost" ? source.fixedCostClassification.categoryId : "model_api";
    if (line.origin !== "engine_projection" || line.provenance.sourceKind !== "user_assumption" || line.evidenceLevel !== "assumed" || line.chargeType !== "charge" || !(line.originalAmount.status === "calculated" || (source.version === 2 || source.version === 3) && source.rowKind === "personnel" && line.originalAmount.status === "unknown" && (line.originalAmount.reasonCode === "EMPLOYER_BURDEN_UNCONFIRMED" && line.originalAmount.missingFields.length === 1 && line.originalAmount.missingFields[0] === "employerBurden" || source.version === 3 && line.originalAmount.reasonCode === "LABOR_ROLE_PHASE_UNCONFIRMED" && line.originalAmount.missingFields.every(
      (field) => field === "employerBurden" || field.startsWith("rolePhase.")
    )) && line.originalAmount.knownPartial !== void 0) || line.evidence.length !== 0 || line.sourceProjection !== void 0 || line.unitCharge !== void 0 || line.sourceDecisionFact !== void 0 || line.fx !== null || line.quantity !== null || line.rate !== null || line.rateUnitQuantity !== null || line.cashDate !== null || line.recognitionPolicy !== "as_reported" || line.categoryId !== category || line.inclusion !== "separate" || line.includedInLineId !== null || line.scope.kind !== "unallocated" || line.assumptions.length === 0)
      throw new InvalidInputError(
        "sourceDecisionModel",
        "모델의 직접비 추정을 청구 원천·현금·재환산·다른 분류와 혼합할 수 없습니다."
      );
  }
  if (line.sourceDecisionFact !== void 0) {
    assertDecisionFactCostSource(line.sourceDecisionFact);
    if (line.origin !== "organization_record" || line.evidence.length !== 0 || line.sourceProjection !== void 0 || line.fx !== null || line.quantity !== null || line.rate !== null || line.rateUnitQuantity !== null || line.recognitionPolicy !== "as_reported")
      throw new InvalidInputError(
        "sourceDecisionFact",
        "고정 수집 원천과 다른 비용 생성·환산 경로를 혼합할 수 없습니다."
      );
  }
  if (line.unitCharge !== void 0) {
    if (line.quantity !== null || line.rate !== null || line.rateUnitQuantity !== null || line.fx !== null || line.sourceProjection !== void 0)
      throw new InvalidInputError("unitCharge", "명시 계산과 구형 계산·환산을 중복 적용할 수 없다.");
    assertUnitChargeLine(line.unitCharge, line.originalAmount);
  }
  assertEnterpriseUuid(line.boundaryRevisionId, "boundaryRevisionId");
  assertEnterpriseUuid(line.economicEventId, "economicEventId");
  if (typeof line.sourceLineKey !== "string" || line.sourceLineKey.trim().length === 0 || line.sourceLineKey.length > 200)
    throw new InvalidInputError("sourceLineKey", "원천 비용 행 식별자가 필요하다.");
  const components = TCA_LEGACY_COMPONENTS[line.categoryId];
  const projectedSeatCompute = line.origin === "engine_projection" && line.sourceProjection !== void 0 && line.categoryId === "ai_seats" && line.legacyComponent === "compute";
  if (!components?.includes(line.legacyComponent) && !projectedSeatCompute)
    throw new InvalidInputError(
      "legacyComponent",
      "관리 분류에 대응하는 기존 집계 요소 하나를 지정해야 한다."
    );
  if (![
    "engine_projection",
    "public_rate_estimate",
    "organization_record",
    "manual_assumption"
  ].includes(line.origin) || !["observed", "reported", "reference", "assumed", "mixed"].includes(line.evidenceLevel) || !["charge", "tax", "credit", "refund", "adjustment"].includes(line.chargeType) || !["one_time", "recurring", "metered"].includes(line.recurrence) || !["as_reported", "calendar_days", "equal_months"].includes(line.recognitionPolicy) || ![
    "separate",
    "included_in_other",
    "allocation_decomposition",
    "excluded",
    "unresolved"
  ].includes(line.inclusion))
    throw new InvalidInputError("line", "비용 행의 출처·인식·부호·포함 정책이 유효해야 한다.");
  if (line.originalAmount.status === "calculated" && !(line.originalAmount.value instanceof Money))
    throw new InvalidInputError("originalAmount", "금액은 Money여야 한다.");
  if (line.originalAmount.status === "unknown" && (!/^[A-Z][A-Z0-9_]*$/.test(line.originalAmount.reasonCode) || !Array.isArray(line.originalAmount.missingFields)))
    throw new InvalidInputError("originalAmount", "미산정 사유와 누락 항목이 필요하다.");
  if (!["calculated", "unknown", "not_applicable"].includes(line.originalAmount.status))
    throw new InvalidInputError("originalAmount", "금액 상태가 유효하지 않다.");
  const known = knownLineAmount(line.originalAmount);
  if (known !== void 0 && (!(known instanceof Money) || ["charge", "tax"].includes(line.chargeType) && known.isNegative() || ["credit", "refund"].includes(line.chargeType) && known.amount.isPositive()))
    throw new InvalidInputError(
      "chargeType",
      "금액 부호는 청구·세금·크레딧·환불 유형과 일치해야 한다."
    );
  assertEnterprisePeriod(line.servicePeriod);
  if (line.cashDate !== null) assertEnterpriseTimestamp(line.cashDate, "cashDate");
  if (line.includedInLineId !== null)
    assertEnterpriseUuid(line.includedInLineId, "includedInLineId");
  if (["included_in_other", "allocation_decomposition"].includes(line.inclusion) !== (line.includedInLineId !== null))
    throw new InvalidInputError("includedInLineId", "포함·분해 관계에만 부모 비용 행이 필요하다.");
  if (line.inclusion === "included_in_other" && line.originalAmount.status !== "not_applicable")
    throw new InvalidInputError(
      "originalAmount",
      "단가에 포함된 설명 행은 합산 금액 대신 적용 불가 상태를 사용한다."
    );
  if (line.scope.kind === "direct_workload")
    assertEnterpriseUuid(line.scope.projectWorkloadId, "projectWorkloadId");
  else if (line.scope.kind === "shared_pool")
    assertEnterpriseRevisionRef({
      entityId: line.scope.resourceId,
      revisionId: line.scope.resourceRevisionId
    });
  else if (line.scope.kind !== "unallocated")
    throw new InvalidInputError("scope", "비용의 직접·공유·미배분 범위를 지정해야 한다.");
  if (typeof line.ownerRole !== "string" || line.ownerRole.trim().length === 0 || line.ownerRole.length > 200)
    throw new InvalidInputError("ownerRole", "담당 역할이 필요하다.");
  if (line.taxRecoverable !== null && typeof line.taxRecoverable !== "boolean")
    throw new InvalidInputError(
      "taxRecoverable",
      "세금 회수 가능 여부를 명시하거나 미확인으로 둔다."
    );
  line.evidence.forEach((ref) => assertEnterpriseEvidenceRef(ref, line));
  if (line.origin === "manual_assumption" && line.assumptions.length === 0)
    throw new InvalidInputError("assumptions", "수동 가정의 설명이 필요하다.");
  if (line.sourceProjection !== void 0) {
    assertEnterpriseUuid(line.sourceProjection.projectionId, "sourceProjection.projectionId");
    if (line.origin !== "engine_projection" || !/^[a-f0-9]{64}$/.test(line.sourceProjection.rowKey) || line.evidence.length !== 0 || line.provenance.syntheticDependency !== true || line.evidenceLevel !== "assumed")
      throw new InvalidInputError(
        "sourceProjection",
        "고정 계획 투영은 등록 proof와 합성 가정 분류가 필요하다."
      );
  }
  if (line.origin !== "manual_assumption" && line.evidence.length === 0 && line.sourceProjection === void 0 && line.sourceDecisionFact === void 0 && line.sourceDecisionModel === void 0)
    throw new InvalidInputError("evidence", "계산·공시·조직 비용에는 고정 근거가 필요하다.");
  if (["observed", "reported"].includes(line.evidenceLevel) && ["public_rate_estimate", "manual_assumption"].includes(line.origin))
    throw new InvalidInputError(
      "evidenceLevel",
      "공개 추정과 수동 가정을 고객 관측·보고 비용으로 바꿀 수 없다."
    );
  for (const text2 of [...line.tags, ...line.assumptions])
    if (typeof text2 !== "string" || text2.trim().length === 0 || text2.length > 2e3)
      throw new InvalidInputError("assumptions", "태그와 가정 설명은 비어 있을 수 없다.");
  const rateFields = [line.quantity, line.rate, line.rateUnitQuantity];
  if (rateFields.some((value) => value !== null) && !rateFields.every((value) => value !== null))
    throw new InvalidInputError("rate", "사용량·단가·단가 분모를 함께 지정해야 한다.");
  if (line.quantity !== null && (parseEnterpriseDecimal(line.quantity.value).isNegative() || line.quantity.unit.trim().length === 0 || !parseEnterpriseDecimal(line.rateUnitQuantity).isPositive()))
    throw new InvalidInputError("quantity", "사용량은 0 이상이며 단가 분모와 단위가 필요하다.");
  if (line.fx !== null) {
    assertEnterpriseUuid(line.fx.revisionId, "fx.revisionId");
    if (!parseEnterpriseDecimal(line.fx.rate).isPositive())
      throw new InvalidInputError("fx.rate", "환산율은 양수여야 한다.");
  }
}

// src/domain/tca/inclusion-graph.ts
function costInclusionGraph(lines) {
  const byId = /* @__PURE__ */ new Map();
  for (const line of lines) {
    const key = line.entityId.toLowerCase();
    if (byId.has(key))
      throw new InvalidInputError("lines", "한 평가에서 같은 비용 행의 여러 개정을 합칠 수 없다.");
    byId.set(key, line);
  }
  const decomposition = /* @__PURE__ */ new Map();
  const successors = /* @__PURE__ */ new Map();
  const ordered = [];
  for (const line of lines) {
    if (line.includedInLineId !== null) {
      const parent = byId.get(line.includedInLineId.toLowerCase());
      if (!parent)
        throw new InvalidInputError("includedInLineId", "고정 원장에 포함 관계의 부모가 없다.");
      if (parent.economicEventId.toLowerCase() !== line.economicEventId.toLowerCase())
        throw new InvalidInputError(
          "economicEventId",
          "포함·분해는 같은 경제적 사건의 관계여야 한다."
        );
      const following = successors.get(parent.entityId.toLowerCase()) ?? [];
      following.push(line);
      successors.set(parent.entityId.toLowerCase(), following);
      if (line.inclusion === "allocation_decomposition") {
        const children = decomposition.get(parent.entityId.toLowerCase()) ?? [];
        children.push(line);
        decomposition.set(parent.entityId.toLowerCase(), children);
      }
    } else ordered.push(line);
  }
  for (let index = 0; index < ordered.length; index++) {
    const children = successors.get(ordered[index].entityId.toLowerCase());
    if (children) for (const child of children) ordered.push(child);
  }
  if (ordered.length !== lines.length)
    throw new InvalidInputError("includedInLineId", "비용 포함 관계가 순환한다.");
  return { byId, decomposition, ordered };
}

// src/domain/tca/recognition.ts
var dateFormatters = /* @__PURE__ */ new Map();
var DATE_FORMATTER_CACHE_LIMIT = 128;
function formatter(zone) {
  const existing = dateFormatters.get(zone);
  if (existing !== void 0) return existing;
  const created = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hourCycle: "h23"
  });
  if (dateFormatters.size >= DATE_FORMATTER_CACHE_LIMIT)
    dateFormatters.delete(dateFormatters.keys().next().value);
  dateFormatters.set(zone, created);
  return created;
}
function dateParts(at, zone) {
  const parts = formatter(zone).formatToParts(new Date(at));
  const part = (type) => Number(parts.find((item) => item.type === type)?.value);
  if (part("hour") !== 0 || part("minute") !== 0 || part("second") !== 0 || new Date(at).getUTCMilliseconds() !== 0)
    throw new InvalidInputError(
      "period",
      "달력 원가 배분의 기간 경계는 지정 시간대의 자정이어야 한다."
    );
  return { year: part("year"), month: part("month"), day: part("day") };
}
function units2(start, end, zone, policy) {
  const a = dateParts(start, zone), b = dateParts(end, zone);
  if (policy === "equal_months") {
    if (a.day !== 1 || b.day !== 1)
      throw new InvalidInputError("period", "월 균등 배분은 월 시작 경계를 명시해야 한다.");
    return BigInt((b.year - a.year) * 12 + b.month - a.month);
  }
  const day = (value) => {
    const date = /* @__PURE__ */ new Date(0);
    date.setUTCFullYear(value.year, value.month - 1, value.day);
    date.setUTCHours(0, 0, 0, 0);
    return date.getTime();
  };
  return BigInt((day(b) - day(a)) / 864e5);
}
function grossRecognitionCumulative(line, boundary) {
  const known = knownLineAmount(line.originalAmount);
  if (known === void 0) return null;
  let total = decimalRational(known.amount);
  if (known.currency === boundary.reportingCurrency) {
    if (line.fx !== null)
      throw new InvalidInputError("fx", "동일 통화에는 환산을 다시 적용하지 않는다.");
  } else {
    if (line.fx === null || line.fx.revisionId.toLowerCase() !== boundary.fxPolicyRevisionId?.toLowerCase() || line.fx.fromCurrency !== known.currency || line.fx.toCurrency !== boundary.reportingCurrency)
      throw new InvalidInputError("fx", "다른 통화에는 같은 경계에 고정한 환산 정책이 필요하다.");
    total = multiplyRational(total, decimalRational(line.fx.rate));
  }
  if (boundary.recognitionBasis === "nominal_cash") {
    if (line.cashDate === null) return null;
    const at = Date.parse(line.cashDate);
    return {
      before: at < Date.parse(boundary.period.start) ? total : rational(0n),
      after: at < Date.parse(boundary.period.end) ? total : rational(0n)
    };
  }
  const origin = Date.parse(line.servicePeriod.start), finish = Date.parse(line.servicePeriod.end);
  const position = (at) => Math.max(origin, Math.min(finish, Date.parse(at)));
  const start = position(boundary.period.start), end = position(boundary.period.end);
  if (line.servicePeriod.timeZone !== boundary.period.timeZone)
    throw new InvalidInputError("timeZone", "원가 배분은 같은 시간대를 사용해야 한다.");
  if (line.recognitionPolicy === "as_reported") {
    if (start < end && (start !== origin || end !== finish)) return null;
    return {
      before: start === finish ? total : rational(0n),
      after: end === finish ? total : rational(0n)
    };
  }
  const policy = line.recognitionPolicy;
  const whole = units2(
    line.servicePeriod.start,
    line.servicePeriod.end,
    boundary.period.timeZone,
    policy
  );
  if (whole <= 0n) throw new InvalidInputError("period", "인식할 서비스 기간이 필요하다.");
  const cumulative = (at) => multiplyRational(
    total,
    rational(
      units2(
        line.servicePeriod.start,
        new Date(at).toISOString(),
        boundary.period.timeZone,
        policy
      ),
      whole
    )
  );
  return { before: cumulative(start), after: cumulative(end) };
}
function recognizeGrossCostLine(line, boundary) {
  if (boundary.recognitionBasis === "nominal_cash") {
    if (line.cashDate === null) return unknownCost("CASH_DATE_UNCONFIRMED", [line.sourceLineKey]);
    if (Date.parse(line.cashDate) < Date.parse(boundary.period.start) || Date.parse(line.cashDate) >= Date.parse(boundary.period.end))
      return notApplicableCost("OUTSIDE_CASH_PERIOD");
  } else {
    const start = Math.max(Date.parse(line.servicePeriod.start), Date.parse(boundary.period.start)), end = Math.min(Date.parse(line.servicePeriod.end), Date.parse(boundary.period.end));
    if (start >= end) return notApplicableCost("OUTSIDE_SERVICE_PERIOD");
    if (line.servicePeriod.timeZone !== boundary.period.timeZone)
      throw new InvalidInputError("timeZone", "원가 배분은 같은 시간대를 사용해야 한다.");
    if (line.recognitionPolicy === "as_reported" && (start !== Date.parse(line.servicePeriod.start) || end !== Date.parse(line.servicePeriod.end)))
      return unknownCost("PARTIAL_PERIOD_POLICY_MISSING", ["recognitionPolicy"]);
  }
  const cumulative = grossRecognitionCumulative(line, boundary);
  if (cumulative === null) return line.originalAmount;
  const amount = Money.of(
    roundRational12(cumulative.after).minus(roundRational12(cumulative.before)),
    boundary.reportingCurrency
  );
  return line.originalAmount.status === "calculated" ? calculatedCost(amount) : line.originalAmount.status === "unknown" ? unknownCost(line.originalAmount.reasonCode, line.originalAmount.missingFields, amount) : line.originalAmount;
}
function applyCostLinePolicies(line, boundary, gross) {
  if (line.inclusion === "included_in_other" || line.inclusion === "excluded")
    return notApplicableCost(line.inclusion === "excluded" ? "COST_EXCLUDED" : "INCLUDED_IN_OTHER");
  if (line.inclusion === "unresolved")
    return unknownCost("INCLUSION_UNCONFIRMED", [line.sourceLineKey]);
  if (line.chargeType === "tax" && boundary.taxPolicy === "exclude")
    return notApplicableCost("TAX_EXCLUDED");
  if (line.chargeType === "tax" && boundary.taxPolicy === "include_nonrecoverable") {
    if (line.taxRecoverable === null)
      return unknownCost("TAX_RECOVERY_UNCONFIRMED", [line.sourceLineKey]);
    if (line.taxRecoverable) return notApplicableCost("RECOVERABLE_TAX_EXCLUDED");
  }
  return gross;
}
function recognizeCostLine(line, boundary) {
  const policy = applyCostLinePolicies(line, boundary, line.originalAmount);
  if (policy !== line.originalAmount) return policy;
  return recognizeGrossCostLine(line, boundary);
}

// src/domain/tca/decomposition.ts
var scale3 = 10n ** 12n;
function sameMetadata(parent, child) {
  const a = parent.fx, b = child.fx;
  const sameFx = a === null ? b === null : b !== null && a.revisionId.toLowerCase() === b.revisionId.toLowerCase() && a.fromCurrency === b.fromCurrency && a.toCurrency === b.toCurrency && decimalRational(a.rate).numerator * decimalRational(b.rate).denominator === decimalRational(b.rate).numerator * decimalRational(a.rate).denominator;
  return sameFx && parent.recognitionPolicy === child.recognitionPolicy && parent.servicePeriod.timeZone === child.servicePeriod.timeZone && Date.parse(parent.servicePeriod.start) === Date.parse(child.servicePeriod.start) && Date.parse(parent.servicePeriod.end) === Date.parse(child.servicePeriod.end) && (parent.cashDate === null ? child.cashDate === null : child.cashDate !== null && Date.parse(parent.cashDate) === Date.parse(child.cashDate));
}
function validateGross(parent, children) {
  if (parent.inclusion === "excluded" || parent.inclusion === "included_in_other")
    throw new InvalidInputError(
      "allocation_decomposition",
      "제외 행과 설명 행을 금액 분해의 부모로 채택할 수 없다."
    );
  let currency = knownLineAmount(parent.originalAmount)?.currency;
  let sum;
  for (const child of children) {
    if (!sameMetadata(parent, child))
      throw new InvalidInputError(
        "allocation_decomposition",
        "분해의 원통화·환산·기간·현금일·인식 정책은 부모와 같아야 한다."
      );
    const known = knownLineAmount(child.originalAmount);
    if (known !== void 0) {
      currency ??= known.currency;
      if (known.currency !== currency)
        throw new InvalidInputError(
          "allocation_decomposition",
          "분해 전 원금은 같은 원통화로 검증해야 한다."
        );
      sum = sum === void 0 ? known : sum.plus(known);
    }
  }
  const complete = parent.originalAmount.status !== "unknown" && children.every((child) => child.originalAmount.status !== "unknown");
  const original = knownLineAmount(parent.originalAmount);
  if (complete && (original === void 0 ? sum !== void 0 && !sum.isZero() : !original.equals(sum ?? Money.zero(original.currency))))
    throw new InvalidInputError(
      "allocation_decomposition",
      "분해한 자식 원금 합계는 부모 원금과 같아야 한다."
    );
  if (!complete && parent.originalAmount.status === "calculated" && sum !== void 0) {
    const nonnegative = children.every((child) => ["charge", "tax"].includes(child.chargeType));
    const nonpositive = children.every((child) => ["refund", "credit"].includes(child.chargeType));
    if (nonnegative && sum.compare(parent.originalAmount.value) > 0 || nonpositive && sum.compare(parent.originalAmount.value) < 0)
      throw new InvalidInputError(
        "allocation_decomposition",
        "확인된 부분 원금만으로도 부모 원금의 보존 범위를 넘는다."
      );
  }
  return complete;
}
function apportion(target, ideals) {
  const rounded = decimalRational(roundRational12(target));
  const targetUnits = rounded.numerator * scale3 / rounded.denominator;
  const portions = ideals.map(({ id: id2, value }) => {
    const scaled = multiplyRational(value, rational(scale3));
    let floor = scaled.numerator / scaled.denominator;
    if (scaled.numerator < 0n && scaled.numerator % scaled.denominator !== 0n) floor--;
    return {
      id: id2,
      units: floor,
      remainder: rational(scaled.numerator - floor * scaled.denominator, scaled.denominator)
    };
  });
  const residual = targetUnits - portions.reduce((sum, item) => sum + item.units, 0n);
  if (residual < 0n || residual > BigInt(portions.length))
    throw new InvalidInputError(
      "allocation_decomposition",
      "누적 원금 배분의 최소 단위 보존에 실패했다."
    );
  portions.sort((a, b) => {
    const difference = a.remainder.numerator * b.remainder.denominator - b.remainder.numerator * a.remainder.denominator;
    return difference === 0n ? a.id.localeCompare(b.id) : difference > 0n ? -1 : 1;
  });
  for (let index = 0; index < Number(residual); index++) portions[index].units++;
  return new Map(portions.map((portion) => [portion.id, rational(portion.units, scale3)]));
}
function recognizeDecompositions(boundary, graph) {
  const gross = /* @__PURE__ */ new Map();
  const anchors = /* @__PURE__ */ new Map();
  const missingFields = [];
  const includedCategories = new Set(
    boundary.categoryScope.filter((category) => category.status === "included").map((category) => category.categoryId)
  );
  for (const line of graph.ordered) {
    const key = line.entityId.toLowerCase();
    const children = graph.decomposition.get(key);
    if (!gross.has(key))
      gross.set(
        key,
        children !== void 0 || line.inclusion === "allocation_decomposition" ? recognizeGrossCostLine(line, boundary) : includedCategories.has(line.categoryId) ? recognizeCostLine(line, boundary) : notApplicableCost("CATEGORY_EXCLUDED")
      );
    if (children === void 0) continue;
    if (line.inclusion === "unresolved") missingFields.push(`inclusion.${key}`);
    if (!validateGross(line, children)) {
      missingFields.push(`decomposition.${key}`);
      continue;
    }
    const cumulative = anchors.get(key) ?? grossRecognitionCumulative(line, boundary);
    if (cumulative === null || line.originalAmount.status !== "calculated") continue;
    const parentAmount = decimalRational(line.originalAmount.value.amount);
    const ideals = (position) => children.map((child) => {
      const amount = knownLineAmount(child.originalAmount);
      let value = rational(0n);
      if (amount !== void 0) {
        value = parentAmount.numerator === 0n ? grossRecognitionCumulative(child, boundary)[position] : multiplyRational(
          cumulative[position],
          multiplyRational(
            decimalRational(amount.amount),
            rational(parentAmount.denominator, parentAmount.numerator)
          )
        );
      }
      return { id: child.entityId.toLowerCase(), value };
    });
    const before = apportion(cumulative.before, ideals("before")), after = apportion(cumulative.after, ideals("after"));
    for (const child of children) {
      const childKey = child.entityId.toLowerCase();
      const allocated = { before: before.get(childKey), after: after.get(childKey) };
      anchors.set(childKey, allocated);
      const standalone = recognizeGrossCostLine(child, boundary);
      gross.set(
        childKey,
        standalone.status === "calculated" ? calculatedCost(
          Money.of(
            roundRational12(allocated.after).minus(roundRational12(allocated.before)),
            boundary.reportingCurrency
          )
        ) : standalone
      );
    }
  }
  return { gross, missingFields };
}

// src/domain/tca/cost-ledger.ts
function evaluateCostLedger(boundary, ledger) {
  assertCostBoundaryRevision(boundary);
  assertEnterpriseRevision(ledger);
  assertSameEnterpriseScope(boundary, ledger);
  if (ledger.schemaVersion !== 1 || ledger.boundaryRevisionId.toLowerCase() !== boundary.id.toLowerCase() || ledger.lines.length > 1e4)
    throw new InvalidInputError("ledger", "지원 형식과 고정 비용 경계·행 수를 확인해야 한다.");
  const sourceKeys = /* @__PURE__ */ new Set(), revisionIds = /* @__PURE__ */ new Set();
  const targetWorkloads = new Set(
    boundary.target.type === "project" ? boundary.target.workloadIds.map((id2) => id2.toLowerCase()) : []
  );
  for (const line of ledger.lines) {
    assertCostLineRevision(line);
    assertSameEnterpriseScope(boundary, line);
    if (line.boundaryRevisionId.toLowerCase() !== boundary.id.toLowerCase() || sourceKeys.has(line.sourceLineKey) || revisionIds.has(line.id.toLowerCase()))
      throw new InvalidInputError(
        "sourceLineKey",
        "같은 원장의 경계·원문 행·개정은 중복 없이 연결해야 한다."
      );
    sourceKeys.add(line.sourceLineKey);
    revisionIds.add(line.id.toLowerCase());
    if (line.quantity !== null && line.originalAmount.status === "calculated") {
      const quantity = decimalRational(line.quantity.value), unit = decimalRational(line.rateUnitQuantity);
      const computed = Money.of(
        roundRational12(
          multiplyRational(
            multiplyRational(quantity, rational(unit.denominator, unit.numerator)),
            decimalRational(line.rate.amount)
          )
        ),
        line.rate.currency
      );
      if (!computed.equals(line.originalAmount.value))
        throw new InvalidInputError(
          "originalAmount",
          "단가·사용량·단가 분모와 원금이 일치하지 않는다."
        );
    }
    if (line.scope.kind === "shared_pool" && boundary.allocationPolicyRevisionId === null)
      throw new InvalidInputError(
        "allocationPolicyRevisionId",
        "공유 비용에는 미배분을 포함한 명시적 배부 정책이 필요하다."
      );
    if (line.scope.kind === "direct_workload" && boundary.target.type === "project" && boundary.target.workloadIds.length > 0) {
      const workloadId = line.scope.projectWorkloadId.toLowerCase();
      if (!targetWorkloads.has(workloadId))
        throw new InvalidInputError("projectWorkloadId", "직접 비용 업무가 선언한 경계 밖에 있다.");
    }
  }
  const graph = costInclusionGraph(ledger.lines);
  const decomposition = recognizeDecompositions(boundary, graph);
  const categories = new Map(boundary.categoryScope.map((entry) => [entry.categoryId, entry]));
  const linesBySource = new Map(ledger.lines.map((line) => [line.sourceLineKey, line]));
  const adoptedCategories = new Set(ledger.lines.map((line) => line.categoryId));
  const events = /* @__PURE__ */ new Set();
  const recognized = /* @__PURE__ */ new Map();
  for (const line of ledger.lines) {
    const category = categories.get(line.categoryId);
    const cost2 = category?.status === "included" ? applyCostLinePolicies(
      line,
      boundary,
      decomposition.gross.get(line.entityId.toLowerCase())
    ) : category?.status === "excluded" || category?.status === "not_applicable" ? notApplicableCost("CATEGORY_EXCLUDED") : unknownCost("CATEGORY_SCOPE_UNCONFIRMED", [`category.${line.categoryId}`]);
    recognized.set(line.entityId.toLowerCase(), cost2);
    if (line.inclusion === "separate" || line.inclusion === "unresolved") {
      const event = line.economicEventId.toLowerCase();
      if (events.has(event))
        throw new InvalidInputError(
          "economicEventId",
          "같은 경제적 사건의 추정·청구·표현을 중복 합산할 수 없다."
        );
      events.add(event);
    }
  }
  const rows = ledger.lines.map((line) => ({
    lineRevisionId: line.id,
    sourceLineKey: line.sourceLineKey,
    economicEventId: line.economicEventId,
    cost: recognized.get(line.entityId.toLowerCase()),
    includedInTotal: !["included_in_other", "excluded"].includes(line.inclusion) && !graph.decomposition.has(line.entityId.toLowerCase())
  }));
  const missingFields = [...decomposition.missingFields];
  for (const categoryId of TCA_CATEGORIES) {
    const category = categories.get(categoryId);
    if (category === void 0 || category.status === "unknown" || category.status === "included" && !adoptedCategories.has(categoryId))
      missingFields.push(`category.${categoryId}`);
  }
  for (const expected of boundary.expectedInputs) {
    const line = linesBySource.get(expected.key);
    if (line !== void 0 && line.categoryId !== expected.categoryId)
      throw new InvalidInputError("expectedInputs", "선언한 입력과 원장 행의 분류가 다르다.");
  }
  const required = boundary.expectedInputs.filter((input) => input.required);
  let resolvedCount = 0;
  for (const expected of required) {
    const line = linesBySource.get(expected.key);
    if (!line) {
      missingFields.push(expected.key);
      continue;
    }
    if (line.categoryId !== expected.categoryId)
      throw new InvalidInputError("expectedInputs", "필수 입력과 원장 행의 분류가 다르다.");
    const cost2 = recognized.get(line.entityId.toLowerCase());
    if (cost2.status === "unknown") missingFields.push(...cost2.missingFields, expected.key);
    else resolvedCount++;
  }
  let total = sumCosts(rows.filter((row) => row.includedInTotal).map((row) => row.cost));
  if (missingFields.length > 0 && total.status !== "unknown")
    total = unknownCost(
      "LEDGER_INPUTS_MISSING",
      [...new Set(missingFields)],
      total.status === "calculated" ? total.value : void 0
    );
  if (total.status === "unknown") missingFields.push(...total.missingFields);
  const unallocated = sumCosts(
    rows.filter(
      (row, index) => row.includedInTotal && ledger.lines[index].scope.kind === "unallocated"
    ).map((row) => row.cost)
  );
  return {
    total,
    recognitionBasis: boundary.recognitionBasis,
    rows,
    completeness: {
      status: missingFields.length === 0 ? "complete" : "partial",
      requiredCount: required.length,
      resolvedCount,
      missingFields: [...new Set(missingFields)]
    },
    syntheticDependency: ledger.lines.some((line) => line.provenance.syntheticDependency),
    evidenceLevels: [...new Set(ledger.lines.map((line) => line.evidenceLevel))],
    excludedCategories: boundary.categoryScope.filter((entry) => entry.status === "excluded").map((entry) => entry.categoryId),
    unallocated,
    claimEligibility: {
      boundaryTotal: total.status === "calculated" && missingFields.length === 0,
      realizedSavings: false
    }
  };
}

// src/application/tca/project-support-charge.ts
async function projectSupportCharge(input, hasher) {
  const { boundary, ledger, policy, metadata } = input;
  assertSupportChargePolicyRevision(policy);
  assertSameEnterpriseScope(boundary, ledger);
  assertSameEnterpriseScope(boundary, policy);
  if (policy.boundaryRevisionId !== boundary.id || policy.policy.currency !== boundary.reportingCurrency)
    throw new PlatformError("VALIDATION_FAILED");
  for (const value2 of [boundary, ledger, policy, ...ledger.lines])
    if (await enterpriseRevisionHash(value2, hasher) !== value2.payloadHash)
      throw new PlatformError("INTEGRITY_VIOLATION");
  const evaluated = evaluateCostLedger(boundary, ledger);
  const fixedDependencies = new Map(
    input.dependencies.map((calculation2) => [calculation2.id, calculation2])
  );
  if (fixedDependencies.size !== input.dependencies.length)
    throw new PlatformError("INTEGRITY_VIOLATION");
  const used = /* @__PURE__ */ new Set();
  const rows = ledger.lines.map((line2, index) => {
    const dependencyId = supportChargeSourceId(line2.tags);
    const dependency = dependencyId === null ? null : fixedDependencies.get(dependencyId);
    if (dependencyId !== null && !dependency) throw new PlatformError("INTEGRITY_VIOLATION");
    if (dependency) {
      assertSameEnterpriseScope(boundary, dependency);
      if (dependency.outputLine.id !== line2.id || dependency.outputLine.hash !== line2.payloadHash || dependency.boundary.id !== boundary.id || dependency.boundary.hash !== boundary.payloadHash || dependency.formulaVersion !== "support-charge/1" || dependency.result.formulaVersion !== dependency.formulaVersion || canonicalJson(dependency.result.cost) !== canonicalJson(line2.originalAmount))
        throw new PlatformError("INTEGRITY_VIOLATION");
      used.add(dependency.id);
    }
    return {
      organizationId: boundary.organizationId,
      dataMode: boundary.dataMode,
      lineId: line2.id,
      period: boundary.period,
      currency: boundary.reportingCurrency,
      unit: "money",
      cost: evaluated.rows[index].cost,
      dependsOnLineIds: dependency?.baseLines.map((ref) => ref.id) ?? []
    };
  });
  if (used.size !== fixedDependencies.size) throw new PlatformError("INTEGRITY_VIOLATION");
  for (const dependency of input.dependencies)
    if (await enterpriseRevisionHash(dependency, hasher) !== dependency.payloadHash)
      throw new PlatformError("INTEGRITY_VIOLATION");
  const result = calculateSupportCharge({
    organizationId: boundary.organizationId,
    dataMode: boundary.dataMode,
    supportLineId: metadata.lineId,
    currency: boundary.reportingCurrency,
    period: boundary.period,
    baseLineIds: input.baseLineRevisionIds,
    lines: rows,
    policy: policy.policy
  });
  const amount = result.cost.status === "calculated" ? result.cost.value : result.cost.status === "unknown" ? result.cost.knownPartial : void 0;
  if (amount && amount.amount.toString().length > 40)
    throw new PlatformError("UNSUPPORTED_SCHEMA_VERSION");
  const candidate = {
    organizationId: boundary.organizationId,
    dataMode: boundary.dataMode,
    id: metadata.lineId,
    entityId: metadata.entityId,
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: "0".repeat(64),
    createdBy: metadata.createdBy,
    createdAt: metadata.createdAt,
    boundaryRevisionId: boundary.id,
    economicEventId: metadata.economicEventId,
    sourceLineKey: "support:" + metadata.calculationId,
    categoryId: "maintenance_support",
    legacyComponent: "maintenance",
    tags: [SUPPORT_CHARGE_SOURCE_PREFIX + metadata.calculationId],
    origin: "manual_assumption",
    provenance: {
      sourceKind: "user_assumption",
      syntheticDependency: boundary.dataMode === "demo" || policy.policy.rateBasis === "declared_assumption" || ledger.lines.some((line2) => line2.provenance.syntheticDependency)
    },
    evidenceLevel: "assumed",
    chargeType: "charge",
    originalAmount: result.cost,
    fx: null,
    quantity: null,
    rate: null,
    rateUnitQuantity: null,
    servicePeriod: boundary.period,
    cashDate: metadata.cashDate,
    recognitionPolicy: "as_reported",
    recurrence: "recurring",
    inclusion: "separate",
    includedInLineId: null,
    scope: { kind: "unallocated" },
    ownerRole: "지원료 정책 확인 담당",
    taxRecoverable: null,
    evidence: policy.evidence,
    assumptions: [
      "고정 지원료 정책과 같은 기간의 비용 모수로 산정한 비용이며 실현 효과가 아닙니다.",
      ...policy.assumptions
    ]
  };
  const line = { ...candidate, payloadHash: await enterpriseRevisionHash(candidate, hasher) };
  const baseRefs = result.includedBaseLineIds.map((id2) => {
    const source = ledger.lines.find((line2) => line2.id.toLowerCase() === id2);
    if (!source) throw new PlatformError("NOT_FOUND");
    return { id: source.id, hash: source.payloadHash };
  });
  const value = {
    organizationId: boundary.organizationId,
    dataMode: boundary.dataMode,
    id: metadata.calculationId,
    entityId: metadata.entityId,
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: "0".repeat(64),
    createdAt: metadata.createdAt,
    createdBy: metadata.createdBy,
    formulaVersion: "support-charge/1",
    boundary: { id: boundary.id, hash: boundary.payloadHash },
    sourceLedger: { id: ledger.id, hash: ledger.payloadHash },
    policy: { id: policy.id, hash: policy.payloadHash },
    outputLine: { id: line.id, hash: line.payloadHash },
    baseLines: baseRefs,
    dependencyCalculations: input.dependencies.map((value2) => ({
      id: value2.id,
      hash: value2.payloadHash
    })),
    result
  };
  const calculation = { ...value, payloadHash: await enterpriseRevisionHash(value, hasher) };
  return { line, calculation };
}

// src/application/tca/fixed-support-charges.ts
async function supportManifestForLines(boundary, lines, fixed, hasher) {
  const byId = new Map(fixed.map((value) => [value.calculation.id, value]));
  if (byId.size !== fixed.length) throw new PlatformError("INTEGRITY_VIOLATION");
  const used = /* @__PURE__ */ new Set();
  const visiting = /* @__PURE__ */ new Set();
  async function verify(id2) {
    if (visiting.has(id2)) throw new PlatformError("INTEGRITY_VIOLATION");
    if (used.has(id2)) return;
    const value = byId.get(id2);
    if (!value) throw new PlatformError("INTEGRITY_VIOLATION");
    visiting.add(id2);
    const c = value.calculation;
    assertSameEnterpriseScope(boundary, c);
    if (c.boundary.id !== boundary.id || c.boundary.hash !== boundary.payloadHash || value.policy.id !== c.policy.id || value.policy.payloadHash !== c.policy.hash || value.sourceLedger.id !== c.sourceLedger.id || value.sourceLedger.payloadHash !== c.sourceLedger.hash)
      throw new PlatformError("INTEGRITY_VIOLATION");
    for (const revision of [
      c,
      value.policy,
      value.boundary,
      value.sourceLedger,
      value.outputLine,
      ...value.sourceLedger.lines
    ])
      if (await enterpriseRevisionHash(revision, hasher) !== revision.payloadHash)
        throw new PlatformError("INTEGRITY_VIOLATION");
    const dependencies = [];
    for (const ref of c.dependencyCalculations) {
      await verify(ref.id);
      const dependency = byId.get(ref.id).calculation;
      if (dependency.payloadHash !== ref.hash) throw new PlatformError("INTEGRITY_VIOLATION");
      dependencies.push(dependency);
    }
    const projected = await projectSupportCharge(
      {
        boundary: value.boundary,
        ledger: value.sourceLedger,
        policy: value.policy,
        baseLineRevisionIds: c.baseLines.map((ref) => ref.id),
        dependencies,
        metadata: {
          calculationId: c.id,
          lineId: value.outputLine.id,
          entityId: value.outputLine.entityId,
          economicEventId: value.outputLine.economicEventId,
          createdBy: c.createdBy,
          createdAt: c.createdAt,
          cashDate: value.outputLine.cashDate
        }
      },
      hasher
    );
    if (canonicalJson(projected.calculation) !== canonicalJson(c) || canonicalJson(projected.line) !== canonicalJson(value.outputLine))
      throw new PlatformError("INTEGRITY_VIOLATION");
    visiting.delete(id2);
    used.add(id2);
  }
  for (const line of lines) {
    const id2 = supportChargeSourceId(line.tags);
    if (id2 !== null) {
      await verify(id2);
      if (canonicalJson(byId.get(id2).outputLine) !== canonicalJson(line))
        throw new PlatformError("INTEGRITY_VIOLATION");
    }
  }
  if (used.size !== fixed.length) throw new PlatformError("INTEGRITY_VIOLATION");
  const manifests = [];
  for (const value of fixed) {
    const c = value.calculation;
    manifests.push({
      lineRevisionId: value.outputLine.id,
      calculation: { id: c.id, hash: c.payloadHash },
      formulaVersion: c.formulaVersion,
      policy: c.policy,
      boundary: c.boundary,
      sourceLedger: c.sourceLedger,
      baseLineRevisions: c.baseLines,
      dependencyCalculations: c.dependencyCalculations,
      sourceCostLineRevisions: value.sourceLedger.lines.map((line) => ({
        id: line.id,
        hash: line.payloadHash
      })),
      sourceEvidenceBindings: await evidenceManifestForLines(
        value.boundary,
        value.sourceLedger.lines,
        value.evidenceBindings,
        hasher
      ),
      sourceProjectionBindings: projectionManifestForLines(
        value.sourceLedger.lines,
        value.projectionBindings
      )
    });
  }
  return manifests;
}

// src/application/tca/engine-artifact.ts
var TCA_ENGINE_ARTIFACT_HASH = "449971f17ad5ec5757bea2ec0a7404999e00e5f1436cc4a696f0e832bdc27447";

// src/domain/value-objects/vendor-price-key.ts
var DEFAULT_PRICE_MARKET = Object.freeze({
  vendorChannel: "direct",
  quantization: null,
  serviceTier: "standard",
  priceKind: "list"
});

// src/domain/value-objects/cost-boundary.ts
var COST_COMPONENTS = Object.freeze([
  "compute",
  "personnel",
  "software",
  "facility",
  "maintenance"
]);

// src/domain/value-objects/gpu-acquisition.ts
var GPU_PRICE_SOURCES = Object.freeze([
  "org_quote",
  "public_list",
  "reference_estimate"
]);

// src/domain/value-objects/gpu-hardware.ts
var GPU_VENDORS = Object.freeze(["nvidia", "amd"]);

// src/domain/value-objects/quality-tier.ts
var QUALITY_TIERS = Object.freeze(["basic", "balanced", "flagship"]);

// src/domain/entities/deployment-option.ts
var DATA_ENVIRONMENTS = Object.freeze(["provider_managed", "self_managed"]);
var API_CHANNELS = Object.freeze(["closed", "open"]);
var GPU_HOSTINGS = Object.freeze(["hyperscaler", "neocloud", "on_premise"]);
var RECURRING_COMPONENTS = Object.freeze([
  "personnel",
  "software",
  "facility",
  "maintenance"
]);
var RECURRING_COST_BASES = Object.freeze([
  "per_month",
  "per_year",
  "per_gpu_month"
]);
var THROUGHPUT_SOURCES = Object.freeze(["estimated", "measured"]);
var RENTAL_PRICING_CONDITIONS = Object.freeze([
  "on_demand",
  "reserved_1_month",
  "reserved_1_year",
  "reserved_3_year"
]);
var GPU_BILLING_UNITS = Object.freeze(["gpu_hour", "gpu_month"]);
var COMMITMENT_MONTHS = Object.freeze({
  on_demand: 0,
  reserved_1_month: 1,
  reserved_1_year: 12,
  reserved_3_year: 36
});
var SEAT_BILLINGS = Object.freeze(["monthly", "annual"]);
var SEAT_COMMITMENT_MONTHS = Object.freeze({
  monthly: 0,
  annual: 12
});
var READINESS_FIELDS = Object.freeze([
  "staffFte",
  "leadTimeWeeks",
  "commitmentMonths"
]);

// src/domain/value-objects/response-target.ts
var MAX_RESPONSE_OUTPUT_TOKENS = Decimal.fromInteger(1e5);
var MAX_COMPLETION_SECONDS = Decimal.fromInteger(3600);

// src/domain/value-objects/units.ts
var TOKENS_PER_MILLION = Decimal.fromInteger(1e6);
var HOURS_PER_MONTH = Decimal.fromInteger(730);
var MONTHS_PER_YEAR = Decimal.fromInteger(12);
var SECONDS_PER_HOUR = Decimal.fromInteger(3600);
var MAX_DAYS_PER_MONTH = Decimal.fromInteger(31);

// src/domain/entities/workload.ts
var DATA_REQUIREMENTS = Object.freeze(["any", "self_managed_only"]);
var USAGE_MODES = Object.freeze(["interactive", "automated"]);
var DEMAND_PROFILE_FIELDS = Object.freeze([
  "requestsPerUserPerDay",
  "inputTokensPerRequest",
  "outputTokensPerRequest",
  "multiplier",
  "workingDaysPerMonth"
]);

// src/domain/policies/eligibility.ts
var REQUIRED_ENVIRONMENT = Object.freeze({ any: void 0, self_managed_only: "self_managed" });

// src/domain/services/experiment.ts
var EXPERIMENT_KINDS = Object.freeze([
  "model_routing",
  "context_reduction",
  "prompt_caching",
  "batch_processing",
  "commitment",
  "gpu_operations"
]);
var LOWEST_TIER = QUALITY_TIERS[0];
var NO_DISCOUNT = Object.freeze({
  cacheReadShare: Decimal.ZERO,
  cacheWriteShare: Decimal.ZERO,
  batchShare: Decimal.ZERO
});

// src/domain/services/formula-ids.ts
var FORMULA_IDS = Object.freeze({
  periodDemand: "demand.period_tokens",
  periodDemandByUsers: "demand.period_tokens_by_users",
  apiTokenCost: "api.token_cost",
  apiTokenCostDiscounted: "api.token_cost_discounted",
  apiTokenCostBatchPrices: "api.token_cost_batch_prices",
  apiPriceRevisionCost: "api.price_revision_cost",
  gpuSizing: "capacity.gpu_count",
  gpuSizingByResponseSpeed: "capacity.gpu_count_by_response_speed",
  gpuSizingByWorkloadCurve: "capacity.gpu_count_by_workload_curve",
  monthlyThroughput: "capacity.monthly_throughput",
  hardwareOperatingThroughput: "hardware.operating_point_throughput",
  hardwareCurveMetrics: "hardware.curve_metrics",
  gpuRent: "self_host.gpu_rent",
  gpuRentCommitment: "self_host.gpu_rent_commitment",
  gpuPurchase: "self_host.gpu_purchase",
  recurringCost: "recurring.component_cost",
  cumulativeTco: "tco.cumulative",
  sharedAllocation: "shared.token_share_allocation",
  sharedUserAllocation: "shared.user_share_allocation",
  soleWorkloadAllocation: "shared.sole_workload_allocation",
  soleSeatWorkloadAllocation: "shared.sole_workload_seat_allocation",
  equalWorkloadAllocation: "shared.equal_workload_allocation",
  equalSeatWorkloadAllocation: "shared.equal_workload_seat_allocation",
  seatSubscription: "seat.subscription_cost",
  costPerUser: "unit.cost_per_user",
  monthlyCostPerUser: "unit.monthly_cost_per_user",
  costPerRequest: "unit.cost_per_request",
  budgetVariance: "budget.variance",
  currencyConversion: "currency.conversion"
});
var ASSUMPTION_CODES = Object.freeze({
  hoursPerMonth: "HOURS_PER_MONTH",
  secondsPerHour: "SECONDS_PER_HOUR",
  monthsPerYear: "MONTHS_PER_YEAR",
  pricingCondition: "PRICING_CONDITION",
  rentalRenewal: "RENTAL_RENEWAL_POLICY",
  throughputSource: "THROUGHPUT_SOURCE",
  responseSpeed: "RESPONSE_SPEED",
  costBasis: "COST_BASIS",
  allocationBasis: "ALLOCATION_BASIS",
  seatBilling: "SEAT_BILLING",
  exchangeRateAsOf: "EXCHANGE_RATE_AS_OF",
  priceSource: "PRICE_SOURCE",
  interpolation: "INTERPOLATION",
  lengthMatch: "LENGTH_MATCH"
});

// src/domain/services/gpu-sizing.ts
var EXACT_SCALE = Decimal.fromInteger(10n ** 12n);
var HALF = Decimal.parse("0.5");

// src/domain/services/hardware-comparison.ts
var MILLION = Decimal.fromInteger(1e6);

// src/application/dtos/scenario-input.ts
var SCENARIO_SCHEMA_VERSION = 4;
var BASE_SCENARIO_SCHEMA_VERSION = 3;
var REFERENCE_SCENARIO_SCHEMA_VERSION = 5;
var DECISION_SCENARIO_SCHEMA_VERSION = 6;
var REFERENCE_CONTRACT_POLICIES = Object.freeze([
  "public_only",
  "contract_required",
  "contract_then_public"
]);
var FX_SELECTION_PROVIDERS = Object.freeze(["ECB", "organization"]);
var HARDWARE_OPTION_HOSTINGS = Object.freeze(["hyperscaler", "neocloud"]);
var EXPERIMENT_SETTING_KEYS = Object.freeze({
  model_routing: "modelRouting",
  context_reduction: "contextReduction",
  prompt_caching: "promptCaching",
  batch_processing: "batchProcessing",
  commitment: "commitment",
  gpu_operations: "gpuOperations"
});
var EXPERIMENT_EXAMPLE_VALUES = Object.freeze({
  model_routing: { topShare: "0.3" },
  context_reduction: { reduction: "0.2" },
  prompt_caching: { readShare: "0.5", writeShare: "0.1" },
  batch_processing: { share: "0.5" },
  gpu_operations: { utilization: "0.85", headroomFactor: "1.1" }
});
function scenarioSchemaVersionOf(input) {
  if ((input.apiOptions?.length ?? 0) > 0 || Object.values(input.adoptedImprovements ?? {}).some((rule) => rule?.enabled === true) || (input.references?.modelPerformanceSelections?.length ?? 0) > 0)
    return DECISION_SCENARIO_SCHEMA_VERSION;
  return input.references !== void 0 ? REFERENCE_SCENARIO_SCHEMA_VERSION : (input.hardwareOptions?.length ?? 0) > 0 ? SCENARIO_SCHEMA_VERSION : BASE_SCENARIO_SCHEMA_VERSION;
}

// src/application/scenario/normalize-scenario-input.ts
function normalizeScenarioBase(input) {
  const hardwareOptions = input.hardwareOptions ?? [];
  const schemaVersion = scenarioSchemaVersionOf(input);
  const adoptedImprovements = normalizeAdoptedImprovements(input.adoptedImprovements);
  return {
    schemaVersion,
    releaseId: input.releaseId,
    workloadSetId: input.workloadSetId,
    pricingCondition: input.pricingCondition,
    periods: input.periods.map((period) => ({
      periodId: period.periodId,
      employees: normalizeDecimal(period.employees)
    })).toSorted((left, right) => compareText(left.periodId, right.periodId)),
    workloads: input.workloads.map((workload) => ({
      workloadId: workload.workloadId,
      requiredTier: workload.requiredTier,
      dataRequirement: workload.dataRequirement,
      ...normalizePeriodValues("participationRates", workload.participationRates),
      ...normalizePeriodValues("users", workload.users),
      ...normalizeDemand(workload.demand),
      ...normalizeResponseTarget(workload.responseTarget)
    })).toSorted((left, right) => compareText(left.workloadId, right.workloadId)),
    selection: input.selection,
    baselineSelection: input.baselineSelection,
    throughput: input.throughput === void 0 ? null : {
      ...input.throughput,
      tokensPerGpuPerMonth: normalizeDecimal(input.throughput.tokensPerGpuPerMonth),
      ...normalizeCurve(input.throughput.curve)
    },
    budget: normalizeBudget(input.budget),
    ...hardwareOptions.length === 0 ? {} : { hardwareOptions: hardwareOptions.map(normalizeHardwareOption) },
    ...input.references === void 0 ? {} : { references: normalizeReferences(input.references) },
    ...(input.apiOptions?.length ?? 0) === 0 ? {} : {
      apiOptions: input.apiOptions.map(({ id: id2, modelId, sourceOptionId }) => ({ id: id2, modelId, sourceOptionId })).toSorted((left, right) => compareKey(left.id, right.id))
    },
    ...adoptedImprovements === void 0 ? {} : { adoptedImprovements }
  };
}
function normalizeReferences(references) {
  return {
    publicReleaseId: references.publicReleaseId,
    contractReleaseId: references.contractReleaseId,
    contractPolicy: references.contractPolicy,
    valuationDate: references.valuationDate,
    exchangeRateRevisionId: references.exchangeRateRevisionId,
    ...references.exchangeRate === void 0 ? {} : {
      exchangeRate: {
        rate: normalizeDecimal(references.exchangeRate.rate),
        asOf: references.exchangeRate.asOf,
        provider: references.exchangeRate.provider
      }
    },
    throughputSelections: references.throughputSelections.map((selection) => ({
      optionId: selection.optionId,
      workloadId: selection.workloadId,
      revisionId: selection.revisionId,
      utilization: normalizeDecimal(selection.utilization)
    })).toSorted(
      (left, right) => compareKey(left.optionId, right.optionId) || compareKey(left.workloadId, right.workloadId) || compareKey(left.revisionId, right.revisionId)
    ),
    // 공급업체 가격 선택은 입력한 경우에만 포함하므로, 선택이 없는 기존 입력의 계산 키는 바뀌지 않는다(2D 7-5).
    ...references.vendorPriceSelections === void 0 ? {} : {
      vendorPriceSelections: references.vendorPriceSelections.map(({ optionId, priceRevisionId }) => ({ optionId, priceRevisionId })).toSorted(
        (left, right) => compareKey(left.optionId, right.optionId) || compareKey(left.priceRevisionId, right.priceRevisionId)
      )
    },
    ...(references.modelPerformanceSelections?.length ?? 0) === 0 ? {} : {
      modelPerformanceSelections: references.modelPerformanceSelections.map((row) => ({
        ...row,
        metricIds: row.metricIds.toSorted(compareKey)
      })).toSorted(
        (left, right) => compareKey(left.modelId, right.modelId) || compareKey(left.snapshotId, right.snapshotId)
      )
    }
  };
}
function compareKey(left, right) {
  return left === right ? 0 : compareText(left, right);
}
function normalizeHardwareOption(option) {
  return {
    ...option,
    gpusPerUnit: normalizeDecimal(option.gpusPerUnit),
    price: { ...option.price, hourlyPerGpu: normalizeDecimal(option.price.hourlyPerGpu) },
    workloads: Object.fromEntries(
      Object.entries(option.workloads).map(([workloadId, curve]) => [
        workloadId,
        { curveId: curve.curveId, operatingPoint: normalizeDecimal(curve.operatingPoint) }
      ])
    )
  };
}
function normalizeAdoptedImprovements(settings) {
  const active = Object.fromEntries(
    Object.entries(settings ?? {}).filter(([, rule]) => rule?.enabled === true)
  );
  if (Object.keys(active).length === 0) return void 0;
  const normalized = normalizeExperiments(active);
  return Object.fromEntries(
    Object.entries(normalized).map(([key, rule]) => [
      key,
      "workloadIds" in rule ? { ...rule, workloadIds: rule.workloadIds.toSorted(compareKey) } : rule
    ])
  );
}
function normalizeExperiments(experiments) {
  if (experiments === void 0) return null;
  return {
    ...experiments.modelRouting === void 0 ? {} : {
      modelRouting: {
        ...experiments.modelRouting,
        topShare: normalizeOptionalDecimal(experiments.modelRouting.topShare)
      }
    },
    ...experiments.contextReduction === void 0 ? {} : {
      contextReduction: {
        ...experiments.contextReduction,
        reduction: normalizeOptionalDecimal(experiments.contextReduction.reduction)
      }
    },
    ...experiments.promptCaching === void 0 ? {} : {
      promptCaching: {
        ...experiments.promptCaching,
        readShare: normalizeOptionalDecimal(experiments.promptCaching.readShare),
        writeShare: normalizeOptionalDecimal(experiments.promptCaching.writeShare)
      }
    },
    ...experiments.batchProcessing === void 0 ? {} : {
      batchProcessing: {
        ...experiments.batchProcessing,
        share: normalizeOptionalDecimal(experiments.batchProcessing.share)
      }
    },
    ...experiments.commitment === void 0 ? {} : { commitment: experiments.commitment },
    ...experiments.gpuOperations === void 0 ? {} : {
      gpuOperations: {
        ...experiments.gpuOperations,
        utilization: normalizeOptionalDecimal(experiments.gpuOperations.utilization),
        headroomFactor: normalizeOptionalDecimal(experiments.gpuOperations.headroomFactor)
      }
    }
  };
}
function normalizeOptionalDecimal(text2) {
  return text2 === "" ? text2 : normalizeDecimal(text2);
}
function normalizePeriodValues(key, values) {
  return values === void 0 ? {} : {
    [key]: Object.fromEntries(
      Object.entries(values).map(([periodId, value]) => [periodId, normalizeDecimal(value)])
    )
  };
}
function normalizeDemand(demand) {
  const entries = Object.entries(demand ?? {}).flatMap(
    ([field, text2]) => text2 === void 0 ? [] : [[field, normalizeDecimal(text2)]]
  );
  return entries.length === 0 ? {} : { demand: Object.fromEntries(entries) };
}
function normalizeResponseTarget(target) {
  return target === void 0 ? {} : {
    responseTarget: {
      outputTokens: normalizeDecimal(target.outputTokens),
      completionSeconds: normalizeDecimal(target.completionSeconds)
    }
  };
}
function normalizeCurve(curve) {
  if (curve === void 0) return {};
  return {
    curve: curve.map((point) => ({
      interactivity: Decimal.parse(point.interactivity),
      tokensPerGpuPerMonth: normalizeDecimal(point.tokensPerGpuPerMonth)
    })).toSorted((left, right) => left.interactivity.compare(right.interactivity)).map((point) => ({ ...point, interactivity: point.interactivity.toString() }))
  };
}
function normalizeBudget(budget) {
  if (budget === void 0) return null;
  return budget.mode === "total" ? { ...budget, total: normalizeDecimal(budget.total) } : {
    ...budget,
    periods: Object.fromEntries(
      Object.entries(budget.periods).map(([periodId, amount]) => [
        periodId,
        normalizeDecimal(amount)
      ])
    )
  };
}
function normalizeDecimal(text2) {
  return Decimal.parse(text2).toString();
}

// src/domain/enterprise/business-service.ts
function assertEnterpriseText(value, field, maxLength = 200) {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > maxLength)
    throw new InvalidInputError(field, `필수 문장은 1~${maxLength}자여야 한다.`);
}

// src/domain/enterprise/alternative.ts
function sameEnterprisePeriod(left, right) {
  return left.timeZone === right.timeZone && Date.parse(left.start) === Date.parse(right.start) && Date.parse(left.end) === Date.parse(right.end);
}

// src/domain/enterprise/outcome-definition.ts
function assertOutcomeDefinitionRevision(value) {
  assertEnterpriseRevision(value);
  assertEnterpriseScope(value);
  assertEnterpriseUuid(value.serviceId, "serviceId");
  assertEnterprisePeriod(value.period);
  assertEnterpriseText(value.outcomeUnit, "outcomeUnit");
  assertEnterpriseText(value.populationId, "populationId");
  if (!["draft", "complete"].includes(value.status) || !["joint_quality_slo", "completion", "draft_acceptance"].includes(value.outcomeKind) || !["item", "request"].includes(value.unit) || value.deduplicationRule !== "outcome_id")
    throw new InvalidInputError(
      "definition",
      "결과 정의의 상태·종류·단위·중복 정책이 유효하지 않습니다."
    );
  if (!Number.isSafeInteger(value.maxAttempts) || value.maxAttempts < 1 || value.maxAttempts > 100)
    throw new InvalidInputError("maxAttempts", "재시도는 1~100회의 시도 상한을 명시해야 합니다.");
  assertEnterpriseTimestamp(value.reworkDeadline, "reworkDeadline");
  if (Date.parse(value.reworkDeadline) < Date.parse(value.period.end))
    throw new InvalidInputError(
      "reworkDeadline",
      "재작업 기한은 관측 기간 종료보다 앞설 수 없습니다."
    );
  for (const field of [
    "completionRule",
    "qualityRule",
    "sloRule",
    "humanReviewPolicy",
    "failurePolicy"
  ])
    if (value[field] !== null) assertEnterpriseText(value[field], field, 2e3);
  if (value.status === "complete" && (value.completionRule === null || value.humanReviewPolicy === null || value.failurePolicy === null || value.outcomeKind === "joint_quality_slo" && (value.qualityRule === null || value.sloRule === null)))
    throw new InvalidInputError(
      "definition",
      "완성된 결과 정의에는 완료·검수·실패와 해당 품질·SLO 정책이 필요합니다."
    );
}

// src/application/tca/documents.ts
var TCA_ENGINE_VERSION = "tca-1.0.0";
var TCA_POLICY_VERSION = "tca-recognition/1";

// src/domain/goodput/validation.ts
function nonNegative(value, field) {
  const parsed = parseEnterpriseDecimal(value, field);
  if (parsed.isNegative()) throw new InvalidInputError(field, "0 이상의 값이 필요합니다.");
  return parsed;
}
function text(value, field) {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > 200)
    throw new InvalidInputError(field, "200자 이하의 식별자가 필요합니다.");
}

// src/domain/goodput/tail-latency.ts
var nanosecondsPerUnit = {
  s: 1000000000n,
  ms: 1000000n,
  us: 1000n,
  ns: 1n
};
function assertObject(value, field) {
  if (value === null || typeof value !== "object" || Array.isArray(value))
    throw new InvalidInputError(field, "명시적인 입력 객체가 필요하다.");
}
function assertRowRef(row, field) {
  assertObject(row, field);
  text(row.rowId, field + ".rowId");
  if (row.rowId !== row.rowId.trim())
    throw new InvalidInputError(field + ".rowId", "행 ID의 앞뒤 공백은 허용하지 않는다.");
  if (typeof row.rawRowHash !== "string" || !/^[0-9a-f]{64}$/.test(row.rawRowHash))
    throw new InvalidInputError(field + ".rawRowHash", "소문자 SHA-256 원시 행 해시가 필요하다.");
}
function exactNanoseconds(value, field) {
  assertObject(value, field);
  if (!["s", "ms", "us", "ns"].includes(value.unit))
    throw new InvalidInputError(field + ".unit", "s·ms·us·ns의 명시적인 지연 단위가 필요하다.");
  const normalized = nonNegative(value.value, field + ".value").toString();
  const [whole, fraction = ""] = normalized.split(".");
  return {
    numerator: BigInt(whole + fraction) * nanosecondsPerUnit[value.unit],
    denominator: 10n ** BigInt(fraction.length)
  };
}
function assertMetric(value, kind, row) {
  if (value === null) return;
  const field = kind + "P99";
  assertObject(value, field);
  if (value.kind !== kind)
    throw new InvalidInputError(field + ".kind", "지연 항목과 측정 종류가 일치해야 한다.");
  if (value.statistic !== "p99")
    throw new InvalidInputError(field + ".statistic", "평균·중앙값 대신 실제 p99가 필요하다.");
  text(value.sourceField, field + ".sourceField");
  const endings = ["/p99_" + kind, "/" + kind + "_p99", "/" + kind + "/p99"];
  if (!value.sourceField.startsWith("/") || !endings.some(
    (ending) => value.sourceField.endsWith(ending) || value.sourceField.endsWith(ending + "_" + value.unit)
  ) || /(?:^|[\/_.-])(?:mean|avg|average|median|p50|p90|p95)(?:$|[\/_.-])/.test(value.sourceField))
    throw new InvalidInputError(
      field + ".sourceField",
      "해당 p99 원시 필드가 필요하며 평균·TPOT 등 다른 지표로 대체할 수 없다."
    );
  assertRowRef(value.row, field + ".row");
  if (value.row.rowId !== row.rowId || value.row.rawRowHash !== row.rawRowHash)
    throw new InvalidInputError(field + ".row", "두 지연은 같은 원시 행 ID와 해시여야 한다.");
  exactNanoseconds(value, field);
}
function check(kind, metric, limit, row) {
  const evidence = {
    kind,
    row: { ...row },
    sourceField: metric?.sourceField ?? null,
    measured: metric === null ? null : { statistic: metric.statistic, value: metric.value, unit: metric.unit },
    limit: { value: limit.value, unit: limit.unit }
  };
  if (metric === null) return { ...evidence, status: "undetermined", reasonCode: "P99_MISSING" };
  const measured = exactNanoseconds(metric, kind + "P99");
  const threshold = exactNanoseconds(limit, "limits." + kind);
  return measured.numerator * threshold.denominator <= threshold.numerator * measured.denominator ? { ...evidence, status: "satisfied", reasonCode: "P99_WITHIN_LIMIT" } : { ...evidence, status: "violated", reasonCode: "P99_LIMIT_EXCEEDED" };
}
function evaluateTailLatency(row, limits) {
  assertRowRef(row, "row");
  assertObject(limits, "limits");
  exactNanoseconds(limits.ttft, "limits.ttft");
  exactNanoseconds(limits.itl, "limits.itl");
  assertMetric(row.ttftP99, "ttft", row);
  assertMetric(row.itlP99, "itl", row);
  const ref = { rowId: row.rowId, rawRowHash: row.rawRowHash };
  const ttft = check("ttft", row.ttftP99, limits.ttft, ref);
  const itl = check("itl", row.itlP99, limits.itl, ref);
  const statuses = [ttft.status, itl.status];
  return {
    engineVersion: "goodput-tail-latency-v1",
    status: statuses.includes("violated") ? "violated" : statuses.includes("undetermined") ? "undetermined" : "satisfied",
    row: ref,
    checks: { ttft, itl }
  };
}

// src/domain/enterprise/public-evidence-observation.ts
function enterprisePowerValidity(metrics) {
  if (metrics.power_valid === 0) return "invalid";
  return metrics.power_valid === 1 && metrics.power_metric_schema_version === 2 ? "valid" : "unconfirmed";
}
function selectEnterprisePublicBenchmarkObservations(rows, target) {
  if (!target.model || !Number.isSafeInteger(target.inputTokens) || !Number.isSafeInteger(target.outputTokens) || target.inputTokens <= 0 || target.outputTokens <= 0)
    throw new InvalidInputError("target", "모델과 양의 정확 입출력 길이가 필요합니다.");
  const selected = [], excluded = [];
  for (const row of rows) {
    const reason = row.model !== target.model ? "MODEL_MISMATCH" : row.benchmark_type !== "single_turn" ? "SCENARIO_MISMATCH" : row.isl !== target.inputTokens || row.osl !== target.outputTokens ? "LENGTH_MISMATCH" : enterprisePowerValidity(row.metrics) !== "valid" ? "STRICT_V2_UNCONFIRMED" : null;
    if (reason === null) selected.push(row);
    else excluded.push({ id: row.id, reason });
  }
  return {
    selected,
    excluded,
    requestRows: rows.length,
    selectedRows: selected.length,
    excludedRows: excluded.length,
    availabilityMeaning: "measured_configuration_found",
    providerInventoryConfirmed: false,
    customerQualityConfirmed: false
  };
}

// src/application/tca/public-tail-latency.ts
async function evaluateTcaPublicTailLatency(request, fixed, hasher) {
  if (!request) {
    if (fixed) throw new PlatformError("INTEGRITY_VIOLATION");
    return null;
  }
  if (!fixed) throw new PlatformError("VALIDATION_REQUIRED");
  const { source, row } = fixed;
  const tail = row.tailLatency;
  if (!tail) throw new PlatformError("VALIDATION_REQUIRED");
  if (source.revisionId !== request.revisionId || source.normalizedHash !== request.normalizedHash || source.sourceKind !== "public_benchmark" || source.rights !== "unconfirmed" || source.rawBytesHash !== null || row.id !== request.rowId || tail.rowId !== row.id || tail.rawRowHashVersion !== "inferencex-json-row/1" || selectEnterprisePublicBenchmarkObservations([row], request).selectedRows !== 1 || await hasher.sha256Hex(tail.rawRowCanonicalJson) !== tail.rawRowHash)
    throw new PlatformError("INTEGRITY_VIOLATION");
  let raw;
  try {
    raw = JSON.parse(tail.rawRowCanonicalJson);
  } catch {
    throw new PlatformError("INTEGRITY_VIOLATION");
  }
  if (!raw || canonicalJson(raw) !== tail.rawRowCanonicalJson || raw.id !== row.id || raw.model !== row.model || raw.hardware !== row.hardware || raw.benchmark_type !== row.benchmark_type || raw.isl !== row.isl || raw.osl !== row.osl)
    throw new PlatformError("INTEGRITY_VIOLATION");
  const evaluation = evaluateTailLatency(tail, request.limits);
  return {
    manifest: {
      request,
      source,
      rawRow: { rowId: tail.rowId, hash: tail.rawRowHash, hashVersion: tail.rawRowHashVersion },
      evaluationHash: await hasher.sha256Hex(canonicalJson(evaluation))
    },
    result: {
      scope: "public_benchmark_configuration",
      source,
      conditions: {
        model: row.model,
        hardware: row.hardware,
        benchmarkType: "single_turn",
        inputTokens: request.inputTokens,
        outputTokens: request.outputTokens
      },
      rawRowHashVersion: tail.rawRowHashVersion,
      rawRowCanonicalJson: tail.rawRowCanonicalJson,
      evaluation,
      jointSuccessRate: null,
      customerQualityConfirmed: false,
      publicationAllowed: false
    }
  };
}

// src/application/tca/evaluate-tca.ts
function normalizeTcaScenario(input) {
  const { tca, ...base } = input;
  const normalized = normalizeScenarioBase({
    ...base,
    schemaVersion: scenarioSchemaVersionOf(base)
  });
  return { ...normalized, schemaVersion: 7, tca };
}
function tcaCostDto(cost2) {
  const amount = (value) => ({ amount: value.amount.toString(), currency: value.currency });
  if (cost2.status === "calculated") return { status: "calculated", value: amount(cost2.value) };
  if (cost2.status === "not_applicable")
    return { status: "not_applicable", reasonCode: cost2.reasonCode };
  return {
    status: "unknown",
    reasonCode: cost2.reasonCode,
    missingFields: [...cost2.missingFields],
    ...cost2.knownPartial === void 0 ? {} : { knownPartial: amount(cost2.knownPartial) }
  };
}
async function requireHash2(revision, hasher) {
  const wire = JSON.parse(JSON.stringify(revision));
  delete wire.payloadHash;
  if (await hasher.sha256Hex(canonicalJson(wire)) !== revision.payloadHash)
    throw new PlatformError("INTEGRITY_VIOLATION");
}
async function evaluateTca(input, hasher) {
  const { input: scenario, boundary, ledger } = input;
  const plan = scenario.tca;
  if (scenario.schemaVersion !== 7 || plan.policyVersion !== TCA_POLICY_VERSION)
    throw new PlatformError("UNSUPPORTED_SCHEMA_VERSION");
  assertSameEnterpriseScope(plan, boundary);
  assertSameEnterpriseScope(plan, ledger);
  if (boundary.id !== plan.boundaryRevisionId || boundary.payloadHash !== plan.boundaryHash || ledger.id !== plan.ledgerRevisionId || ledger.payloadHash !== plan.ledgerHash)
    throw new PlatformError("INTEGRITY_VIOLATION");
  await requireHash2(boundary, hasher);
  await requireHash2(ledger, hasher);
  for (const line of ledger.lines) await requireHash2(line, hasher);
  for (const fixed of input.projectionBindings ?? []) await requireHash2(fixed.projection, hasher);
  const projections = projectionManifestForLines(ledger.lines, input.projectionBindings ?? []);
  const supports = await supportManifestForLines(
    boundary,
    ledger.lines,
    input.supportBindings ?? [],
    hasher
  );
  const evidenceBindings = await evidenceManifestForLines(
    boundary,
    ledger.lines,
    input.evidenceBindings ?? [],
    hasher
  );
  const evaluated = evaluateCostLedger(boundary, ledger);
  const publicTailLatency = await evaluateTcaPublicTailLatency(
    plan.publicTailLatency,
    input.publicTailLatency,
    hasher
  );
  const outcome = plan.outcome;
  const definition = input.definition ?? null;
  if (plan.outcomeDefinitionRevisionId !== null) {
    if (definition === null || definition.id !== plan.outcomeDefinitionRevisionId)
      throw new PlatformError("NOT_FOUND");
    assertOutcomeDefinitionRevision(definition);
    assertSameEnterpriseScope(plan, definition);
    await requireHash2(definition, hasher);
    if (boundary.target.type !== "service" || definition.serviceId !== boundary.target.serviceId || !sameEnterprisePeriod(definition.period, boundary.period))
      throw new PlatformError("VALIDATION_FAILED");
  } else if (definition !== null) throw new PlatformError("VALIDATION_FAILED");
  let unitCost = unknownCost("OUTCOME_NOT_MEASURED", ["outcome"]);
  if (outcome.status === "calculated") {
    if (definition === null || definition.status !== "complete" || definition.unit !== outcome.quantity.unit || definition.populationId !== outcome.quantity.populationId || definition.outcomeKind !== outcome.measurementKind || outcome.confidence !== "assumed" || outcome.definitionRevisionId !== plan.outcomeDefinitionRevisionId || !sameEnterprisePeriod(outcome.quantity.period, boundary.period))
      throw new PlatformError(
        "VALIDATION_FAILED",
        "결과 분모의 기간·고정 정의가 비용 경계와 다릅니다."
      );
    const quantity = Decimal.parse(outcome.quantity.value);
    if (!outcome.cohortComplete)
      unitCost = unknownCost("OUTCOME_COHORT_OPEN", ["outcome.cohortComplete"]);
    else if (quantity.isZero()) unitCost = notApplicableCost("ZERO_VALID_OUTCOMES");
    else if (evaluated.total.status === "calculated")
      unitCost = calculatedCost(
        Money.of(evaluated.total.value.amount.dividedBy(quantity), evaluated.total.value.currency)
      );
    else unitCost = unknownCost("TOTAL_COST_UNCONFIRMED", ["total"]);
  } else if (outcome.status === "not_applicable") unitCost = notApplicableCost(outcome.reasonCode);
  const inputManifest = {
    engineArtifactHash: TCA_ENGINE_ARTIFACT_HASH,
    scenarioHash: await hasher.sha256Hex(canonicalJson(normalizeTcaScenario(scenario))),
    boundaryRevisionId: boundary.id,
    boundaryHash: boundary.payloadHash,
    ledgerRevisionId: ledger.id,
    ledgerHash: ledger.payloadHash,
    costLineRevisions: ledger.lines.map((line) => ({ id: line.id, hash: line.payloadHash })),
    evidenceBindings,
    ...projections.length === 0 ? {} : { projectionBindings: projections },
    ...supports.length === 0 ? {} : { supportBindings: supports },
    ...publicTailLatency === null ? {} : { publicTailLatency: publicTailLatency.manifest },
    outcomeDefinition: definition === null ? null : { id: definition.id, hash: definition.payloadHash },
    policyVersion: TCA_POLICY_VERSION
  };
  const result = {
    ...evaluated,
    ...publicTailLatency === null ? {} : {
      publicTailLatency: publicTailLatency.result,
      syntheticDependency: evaluated.syntheticDependency || publicTailLatency.result.source.syntheticDependency
    },
    total: tcaCostDto(evaluated.total),
    unallocated: tcaCostDto(evaluated.unallocated),
    unitCost: tcaCostDto(unitCost),
    outcome,
    rows: evaluated.rows.map((row) => ({ ...row, cost: tcaCostDto(row.cost) }))
  };
  const inputHash = await hasher.sha256Hex(canonicalJson(inputManifest));
  const resultHash = await hasher.sha256Hex(canonicalJson(result));
  const fingerprint = await hasher.sha256Hex(
    canonicalJson({
      engineVersion: TCA_ENGINE_VERSION,
      engineArtifactHash: TCA_ENGINE_ARTIFACT_HASH,
      policyVersion: TCA_POLICY_VERSION,
      inputHash,
      resultHash
    })
  );
  return {
    format: "ai-cost-dashboard/result",
    version: 3,
    engineVersion: TCA_ENGINE_VERSION,
    engineArtifactHash: TCA_ENGINE_ARTIFACT_HASH,
    policyVersion: TCA_POLICY_VERSION,
    scenario,
    inputManifest,
    inputHash,
    resultHash,
    fingerprint,
    result
  };
}

// archive-entry.mjs
async function evaluateArchivedTca(input, hasher) {
  const snapshot = JSON.parse(JSON.stringify(input));
  const money = (value) => Money.of(Decimal.parse(value.amount), value.currency);
  const cost2 = (value) => {
    if (value.status === "calculated") value.value = money(value.value);
    else if (value.status === "unknown" && value.knownPartial !== void 0) value.knownPartial = money(value.knownPartial);
  };
  const line = (value) => {
    cost2(value.originalAmount);
    if (value.rate !== null) value.rate = money(value.rate);
  };
  for (const value of snapshot.ledger.lines) line(value);
  for (const fixed of snapshot.supportBindings ?? []) {
    for (const value of fixed.sourceLedger.lines) line(value);
    line(fixed.outputLine);
    cost2(fixed.calculation.result.cost);
    cost2(fixed.calculation.result.base);
  }
  return evaluateTca(snapshot, hasher);
}
var normalizeArchivedTcaScenario = normalizeTcaScenario;
export {
  evaluateArchivedTca,
  normalizeArchivedTcaScenario
};
