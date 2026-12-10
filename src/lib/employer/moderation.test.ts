import { test } from "node:test";
import assert from "node:assert/strict";
import { MODERATION_BLOCK_MESSAGES, isCoveredByApproval, moderateJobPost, moderationFlagsDigest } from "./moderation";

const blockedKinds = (text: string) => moderateJobPost({ description: text }).blocked.map((h) => h.kind);
const reviewKinds = (text: string) => moderateJobPost({ description: text }).review.map((h) => h.kind);

/* ── 정상 문장은 걸리지 않는다(헛걸림 방지) ─────────────────────────── */

const CLEAN = [
  "주 5일 근무",
  "경력 무관",
  "식대 지원",
  "교육 제공",
  "중장년 우대",
  "50대 우대, 60세 이상 환영",
  "남녀 무관 · 나이 무관",
  "만 18세 이상(청소년 불가)",
  "18세 미만 지원 불가",
  "4대보험 가입, 퇴직금 있음",
  "시급 10,320원, 1일 8시간",
  "월~금 09:00~18:00 (휴게 1시간)",
  "근무 시간 09:00-13:00, 2026-12-31 마감",
  "주 40시간, 월 2,156,880원",
  "교육비 전액 지원",
  "교육비 별도 없음",
  "기숙사 보증금 없음",
  "급여 통장 사본 제출",
  "주방 도우미, 가사 도우미",
  "생산라인 추가 인원 모집",
  "스터디룸 알바(청소 · 안내)",
  "전원이 꺼져 있는지 확인해 주세요",
  "고졸 라인 정리, 보존 나중에",
  "시발점 정리 업무",
  "텔레마케팅 상담원",
  "카톡 상담 응대 업무",
  "우선 납품 업체 관리, 우선 결제 처리",
  "대출 상담 업무 보조",
  "현금 출납 관리(경리)",
  "물품 구매 · 재고 관리 담당",
  "동건마트 계산원",
  "2019 금요일 휴무",
  "어르신 식사 · 목욕 · 산책 도움\n하루 2~3분 담당, 차량 이동 없음",
  "----------\n하는 일\n----------",
  "요양보호사 자격증 우대, 인근 거주자 우대",
  "운전 가능자 우대 (1종 보통)",
  // 12-10 리뷰: 띄어쓰기를 지우면 헛걸리던 문장들
  "배달 1건마다 수당 지급",
  "택배 분류 1건 마다 500원",
  "물건 마감 정리",
  "사건 마무리 보조",
  "조건 마련 시 정규직 전환",
  "19 금 휴무",
  "조건 만남의광장 앞 매장",
  "보도 방역 작업",
  "성인 알바생 모집(19세 이상)",
  "ASP.NET 유지보수",
  "교육 기간에도 교육비 지급",
  "교육비, 경조사비, 명절선물, 중식 지원",
  "수일 교육비 30,000원(4일 지급)",
  "장비 구매 비용 회사 부담",
  "해외 제품 구매 후 검수",
  "====\n1.\n====\n1.\n====\n1.",
  "전달 책임자 보조",
  "스터디룸 도우미",
  "교육비 지원(급여와 함께 입금)",
  "보증금 없는 기숙사 제공",
  // 12-10 2차 리뷰: 헛걸리던 문장들
  "나이 제한 없음",
  "나이제한 없음",
  "나이 제한 없이 누구나",
  "나이 제한 X",
  "성별 무관",
  "온라인 아이디어 기획",
  "온라인 ID 관리",
  "생산라인 아이디어 제안",
  "학원 데스크: 수강료·교재비 수납",
  "등록비 수납 업무",
  "교육비 납부 안내 업무(학원 행정)",
  "교육비 결제 안내(상담실장)",
  "교육비 수납 안내",
  "부동산 중개 보조, 보증금·월세 계약 서류 정리",
  "보증금 반환 소송 사무(법률사무소)",
  "구매 조건 상담(자동차 영업)",
  "커피 원두 구매 조건 협상(구매팀)",
  "유흥 없는 건전한 매장",
  "교육비는 회사에서 냅니다",
  "카톡 아이디어 공모전 운영",
];

for (const text of CLEAN) {
  test(`정상 문장 통과: ${text.replace(/\n/g, " / ")}`, () => {
    const r = moderateJobPost({ title: text, description: text, preferred: text, workDays: text, workHours: text });
    assert.deepEqual(r.blocked, [], `막힘: ${JSON.stringify(r.blocked)}`);
    assert.deepEqual(r.review, [], `확인 대기: ${JSON.stringify(r.review)}`);
  });
}

test("빈 칸 · 없는 칸은 그냥 통과", () => {
  const r = moderateJobPost({ title: "", description: undefined, preferred: null });
  assert.deepEqual(r, { blocked: [], review: [], errors: {}, flags: [] });
});

/* ── 막기: 연락처 ─────────────────────────────────────────────── */

for (const text of [
  "문의 010-1234-5678",
  "연락 01012345678",
  "카톡 아이디: boss_1234",
  "010 1234 5678 로 전화",
  "010.1234.5678",
  "(010)1234-5678",
  "사무실 02-123-4567",
  "031-1234-5678",
  "070-1234-5678",
  "대표번호 1588-1234",
  "메일 boss@example.com 으로 이력서",
  "https://open.kakao.com/o/abcd",
  "www.example.co.kr 참고",
  "baro-shop.com 에서 지원",
  "오픈채팅으로 연락",
  "오 픈 채 팅 방",
  "텔레그램 @boss",
  "텔.레.그.램",
  "카톡 아이디 boss123",
  "카톡으로 연락 주세요",
  "카카오톡 친구추가 해 주세요",
  "ID: barojob",
  "공일공 일이삼사",
  "t.me/bossjob",
  "회사 홈페이지 baro.co.kr",
  "라인 아이디: boss",
  "라인 ID boss12",
  "라 인 아 이 디 boss",
  "오픈채팅 상담 가능",
  "텔레그램 @boss, 텔레그램 봇 개발자",
]) {
  test(`연락처 막기: ${text}`, () => {
    assert.ok(blockedKinds(text).includes("contact"), text);
  });
}

/* ── 막기: 돈 요구 ────────────────────────────────────────────── */

for (const text of [
  "교육비 30만원 본인 부담",
  "교 육 비 내셔야 합니다",
  "보증금 50만원 필요",
  "등록비 2만원",
  "등록비 선입금",
  "교육비 30만원 본인 부담, 식대 지원",
  "교육비 30,000원",
  "보증금 50만원 필요, 숙소 제공",
  "교육비 5만원 입금 후 출근, 식대 지원",
  "가입비 있음",
  "선입금 후 출근",
  "수수료 먼저 입금",
  "물품 구매 필수",
  "제품을 직접 구매해야 합니다",
  "통장 대여 시 일당 지급",
  "체크카드 빌려주시면 됩니다",
  "대출 받아서 시작",
  "작업대출 가능",
  "명의 대여",
  "구매 조건으로 채용",
  "구매 필수",
  "교육비 30만원은 첫 월급에서 공제",
  "보증금 계약 후 출근",
  "보증금 반환 불가, 50만원",
  "교육비 관리비 납부",
]) {
  test(`돈 요구 막기: ${text}`, () => {
    assert.ok(blockedKinds(text).includes("money"), text);
  });
}

/* ── 막기: 불법 · 사기 ────────────────────────────────────────── */

for (const text of [
  "현금 수거 알바",
  "수거책 모집",
  "현금 수거책 구함",
  "전달책 구함",
  "대리 입금 업무",
  "상품권 환전 업무",
  "환전 알바",
  "고액 알바 보장",
  "고수익 보장",
  "사설 토토 운영",
]) {
  test(`불법 막기: ${text}`, () => {
    assert.ok(blockedKinds(text).includes("illegal"), text);
  });
}

/* ── 막기: 성인 · 유흥 ────────────────────────────────────────── */

for (const text of [
  "유흥업소 서빙",
  "룸살롱 실장",
  "노래방 도우미",
  "룸 도우미 구함",
  "보도방",
  "보도 방 실장",
  "키스방 매니저",
  "조건만남",
  "조건 만남 알바",
  "건마 관리사",
  "성인 알바 모집",
  "19금 방송",
]) {
  test(`성인 · 유흥 막기: ${text}`, () => {
    assert.ok(blockedKinds(text).includes("adult"), text);
  });
}

test("막힌 칸에 쉬운 말 오류가 붙는다(첫 사유 하나)", () => {
  const r = moderateJobPost({ title: "주방 보조", description: "문의 010-1234-5678", preferred: "보증금 50만원" });
  assert.equal(r.errors.title, undefined);
  assert.equal(r.errors.description, MODERATION_BLOCK_MESSAGES.contact);
  assert.equal(r.errors.preferred, MODERATION_BLOCK_MESSAGES.money);
});

test("담당자 칸도 막는다", () => {
  assert.equal(moderateJobPost({ contactName: "김사장 010-1111-2222" }).blocked[0]?.field, "contactName");
});

test("상호는 막지 않고 확인 대기만(폼에서 못 고치므로)", () => {
  const r = moderateJobPost({ businessName: "강남 유흥주점" });
  assert.deepEqual(r.blocked, []);
  assert.deepEqual(r.flags, ["suspicious:businessName:유흥"]);
});

test("상호 (주)대건마케팅 은 아무것도 안 걸린다", () => {
  assert.deepEqual(moderateJobPost({ businessName: "(주)대건마케팅" }), { blocked: [], review: [], errors: {}, flags: [] });
});

test("주소 칸은 연락처만 본다", () => {
  const r = moderateJobPost({ address: "서울 강남구 테헤란로 123 (문의 010-1234-5678)" });
  assert.equal(r.errors.address, MODERATION_BLOCK_MESSAGES.contact);
  assert.deepEqual(moderateJobPost({ address: "경기 성남시 분당구 판교로 256번길 10-1, 3층" }).blocked, []);
  // 주소에는 돈 · 성인 규칙을 쓰지 않는다
  assert.deepEqual(moderateJobPost({ address: "서울 중구 보증금로 1" }).blocked, []);
});

test("현금 수거 및 정산(매장 마감)은 막지 않고 확인 대기", () => {
  const r = moderateJobPost({ description: "현금 수거 및 정산(매장 마감)" });
  assert.deepEqual(r.blocked, []);
  assert.deepEqual(r.review.map((h) => h.kind), ["suspicious"]);
});

test("현금 수거 알바는 막기만 하고 불법 의심으로 겹쳐 올리지 않는다", () => {
  const r = moderateJobPost({ description: "현금 수거 알바" });
  assert.deepEqual(r.blocked.map((h) => h.kind), ["illegal"]);
  assert.deepEqual(r.review, []);
});

test("승인된 걸린 말 안이면 덮인다", () => {
  const approved = ["discrimination:preferred:여성 우대"];
  assert.equal(isCoveredByApproval(["discrimination:preferred:여성 우대"], approved), true);
  assert.equal(isCoveredByApproval([], null), true);
  assert.equal(isCoveredByApproval(["discrimination:preferred:여성 우대", "profanity:title:지랄"], approved), false);
  assert.equal(isCoveredByApproval(["discrimination:preferred:여성 우대"], null), false);
});

test("걸린 말 요약값은 순서와 상관없고 내용이 바뀌면 달라진다", () => {
  assert.equal(moderationFlagsDigest(["a", "b"]), moderationFlagsDigest(["b", "a"]));
  assert.notEqual(moderationFlagsDigest(["a"]), moderationFlagsDigest(["a", "b"]));
});

/* ── 확인 대기: 성별 · 나이 · 욕설 · 반복 ─────────────────────── */

for (const text of [
  "남자만 지원 가능",
  "여성 우대",
  "여직원 구함",
  "남 2명 여 1명",
  "45세 이하",
  "39세 미만만",
  "25~40세",
  "85년생 이후",
  "20대 우대",
  "30대만",
  "젊은 분 구해요",
  "아가씨 구함",
]) {
  test(`성별 · 나이 제한 확인 대기: ${text}`, () => {
    const kinds = reviewKinds(text);
    assert.ok(kinds.includes("discrimination"), text);
    assert.deepEqual(blockedKinds(text), [], "확인 대기는 막지 않는다");
  });
}

for (const text of ["씨발 진짜", "병신 같은", "지랄하지 마세요", "개새끼"]) {
  test(`욕설 확인 대기: ${text}`, () => {
    assert.ok(reviewKinds(text).includes("profanity"), text);
  });
}

for (const text of [
  "급구 급구 급구 급구 급구",
  "ㅋㅋㅋㅋㅋㅋㅋㅋㅋㅋㅋ",
  "모집합니다!!\n모집합니다!!\n모집합니다!!",
]) {
  test(`같은 내용 반복 확인 대기: ${text.replace(/\n/g, " / ")}`, () => {
    assert.ok(reviewKinds(text).includes("repetition"), text);
  });
}

for (const text of ["오픈 채팅 상담원(쇼핑몰 CS)", "인스타 오픈채팅 운영 대행", "텔레그램 봇 개발자"]) {
  test(`메신저 직무는 막지 않고 확인 대기: ${text}`, () => {
    assert.deepEqual(blockedKinds(text), [], "막지 않는다");
    assert.ok(reviewKinds(text).includes("suspicious"), text);
  });
}

test("사업자 다시 확인(blockBusinessName)에서는 상호 · 대표자의 막기 말을 막는다(상호의 성인 · 유흥 말은 확인 대기)", () => {
  const r = moderateJobPost({ businessName: "강남 유흥주점", representativeName: "김사장 010-1234-5678" }, { blockBusinessName: true });
  assert.deepEqual(
    r.blocked.map((h) => `${h.field}:${h.kind}`),
    ["representativeName:contact"],
  );
  assert.deepEqual(r.flags, ["suspicious:businessName:유흥"]);
  // 상호의 연락처 · 돈 요구는 그대로 막는다
  assert.deepEqual(
    moderateJobPost({ businessName: "바로상사 010-1234-5678" }, { blockBusinessName: true }).blocked.map((h) => `${h.field}:${h.kind}`),
    ["businessName:contact"],
  );
  // 확인 대기 규칙(성별 · 나이 등)은 그대로 확인 대기
  assert.deepEqual(moderateJobPost({ businessName: "여성 우대 카페" }, { blockBusinessName: true }).flags, [
    "discrimination:businessName:여성 우대",
  ]);
  assert.deepEqual(moderateJobPost({ businessName: "(주)바로상사", representativeName: "홍길동" }, { blockBusinessName: true }).flags, []);
});

test("확인 대기 사유는 종류:칸:걸린 말로 남는다", () => {
  const r = moderateJobPost({ title: "주방 보조", preferred: "여성 우대" });
  assert.deepEqual(r.blocked, []);
  assert.deepEqual(r.flags, ["discrimination:preferred:여성 우대"]);
});

/* ── 12-10 3차 리뷰 ───────────────────────────────────────────── */

const CLEAN_3 = [
  // 1. 비용 낱말 뒤 업무 말
  "교육비 문의 응대",
  "학부모 교육비 문의 전화 응대",
  "학원 등록비 상담",
  "등록비 안내 및 상담(학원)",
  "등록비 상담 및 수납",
  "교재비 안내",
  "입회비 결제 처리",
  "교육비 결제 처리",
  "교육비 입금 확인",
  "등록비 입금 확인 업무",
  "헬스장 데스크: 회원 등록 및 가입비 안내",
  "보증금 안내(원룸 중개)",
  "선결제 주문 처리",
  "배민 선결제 주문 포장",
  "카페 선결제 쿠폰 관리",
  // 2. 성별 · 나이 · 메신저 · 성인 헛걸림
  "젊은 분위기의 매장",
  "30대 초반 매니저와 함께 근무",
  "텔레그램 사용 가능자 우대",
  "라인 ID 카드 발급",
  "유흥가 인근 매장",
  // "노래방 도우미 아님"은 4차부터 확인 대기(아래 4차 리뷰 참고)
  // 6. 연락처 쪼개기 규칙이 정상 문장에 헛걸리지 않는지
  "주 5일 근무",
  "시급 10,320원",
  "2024년 12월 31일",
  "010 없는 사업자번호 123-45-67890",
  "경력 1~3년",
  "카톡 chatbot 개발",
  "카카오 API 연동",
  "카카오톡 채널 관리",
  "카톡 응대 경험 2년",
  "Java/Spring .NET 개발",
  "C# . NET 유지보수",
  "월 · 화 · 수 근무",
  "2010 1234 5678",
  "할 수 있는 분 환영",
  "1 건 마다 수당",
];

for (const text of CLEAN_3) {
  test(`정상 문장 통과(3차): ${text}`, () => {
    const r = moderateJobPost({ title: text, description: text, preferred: text, workDays: text, workHours: text });
    assert.deepEqual(r.blocked, [], `막힘: ${JSON.stringify(r.blocked)}`);
    assert.deepEqual(r.review, [], `확인 대기: ${JSON.stringify(r.review)}`);
  });
}

for (const text of [
  "선결제 후 출근",
  "선결제 후 채용",
  "선결제 해야 근무 가능",
  "교육비 안내 30만원 본인 부담",
  "교육비 안내, 30만원 본인 부담",
  "교육비 상담 후 입금",
  "등록비 안내 필수",
]) {
  test(`돈 요구 막기(3차): ${text}`, () => {
    assert.ok(blockedKinds(text).includes("money"), text);
  });
}

for (const text of ["30대 초반 우대", "30대 초반만", "젊은 분 우대"]) {
  test(`성별 · 나이 제한 확인 대기(3차): ${text}`, () => {
    assert.ok(reviewKinds(text).includes("discrimination"), text);
    assert.deepEqual(blockedKinds(text), []);
  });
}

for (const text of [
  "0 1 0 - 1 2 3 4 - 5 6 7 8",
  "010_1234_5678",
  "010/1234/5678",
  "010ㅡ1234ㅡ5678",
  "010—1234—5678",
  "０１０－１２３４－５６７８",
  "카톡: boss1234",
  "카톡 문의 boss123",
  "ㅋㅌ boss1234",
  "카톡 문의 bossjob",
  "boss@naver . com",
  "baro . co . kr",
  "baro. com",
]) {
  test(`연락처 쪼개기 막기: ${text}`, () => {
    assert.ok(blockedKinds(text).includes("contact"), text);
  });
}

for (const [text, kind] of [
  ["유 흥 업소 서빙", "adult"],
  ["텐 프 로 실장", "adult"],
  ["수 거 책 모집", "illegal"],
  ["노래방 도우미 구함", "adult"],
] as const) {
  test(`띄어 써도 막기: ${text}`, () => {
    assert.ok(blockedKinds(text).includes(kind), text);
  });
}

test("대표자 칸은 연락처 규칙만 본다(유흥수 통과)", () => {
  assert.deepEqual(moderateJobPost({ businessName: "바로상사", representativeName: "유흥수" }, { blockBusinessName: true }), {
    blocked: [],
    review: [],
    errors: {},
    flags: [],
  });
  assert.deepEqual(
    moderateJobPost({ representativeName: "홍길동 010-1234-5678" }, { blockBusinessName: true }).blocked.map((h) => h.kind),
    ["contact"],
  );
});

test("사업자 다시 확인에서 상호 유흥식품은 막지 않고 확인 대기", () => {
  const r = moderateJobPost({ businessName: "유흥식품", representativeName: "김바로" }, { blockBusinessName: true });
  assert.deepEqual(r.blocked, []);
  assert.deepEqual(r.flags, ["suspicious:businessName:유흥"]);
});

test("ㅋㅋ · ㅅㅂ 같은 자모는 전각 정리(NFKC) 뒤에도 그대로 잡힌다", () => {
  assert.ok(reviewKinds("ㅋㅋㅋㅋㅋㅋㅋㅋㅋㅋㅋ").includes("repetition"));
  assert.ok(reviewKinds("ㅅㅂ 진짜").includes("profanity"));
});

/* ── 12-10 4차 리뷰: 예외를 악용한 우회 — 예외는 "막기 → 통과"가 아니라 위험한 말이 같이 있으면 최소 확인 대기 ── */

const CLEAN_4 = [
  // 1. 비용 낱말 + 업무 말(요구 말 · 금액 없음)
  "교육비 문의 응대",
  "학부모 교육비 문의 전화 응대",
  "학원 등록비 상담",
  "등록비 상담 및 수납",
  "입회비 결제 처리",
  "교육비 입금 확인",
  "등록비 입금 확인 업무",
  "헬스장 데스크: 회원 등록 및 가입비 안내",
  "보증금 안내(원룸 중개)",
  "학원 데스크: 수강료·교재비 수납",
  "부동산 중개 보조, 보증금·월세 계약 서류 정리",
  "보증금 반환 소송 사무(법률사무소)",
  "교육비는 회사에서 냅니다",
  "시급 10,320원",
  "월급 250만원",
  "학원 데스크: 수강료·교재비 수납, 시급 10,320원",
  // 2. 선결제 업무
  "선결제 주문 처리",
  "배민 선결제 주문 포장",
  "카페 선결제 쿠폰 관리",
  // 3. 유흥 위치 · 아니라는 말(같은 문장에 위험한 말 없음)
  "유흥 없는 건전한 매장",
  "유흥가 인근 매장",
  // 4. 메신저 · 라인 헛걸림
  "텔레그램 사용 가능자 우대",
  "라인 ID 카드 발급",
  "엑셀 2016 사용 가능자",
];

for (const text of CLEAN_4) {
  test(`정상 문장 통과(4차): ${text}`, () => {
    const r = moderateJobPost({ title: text, description: text, preferred: text, workDays: text, workHours: text });
    assert.deepEqual(r.blocked, [], `막힘: ${JSON.stringify(r.blocked)}`);
    assert.deepEqual(r.review, [], `확인 대기: ${JSON.stringify(r.review)}`);
  });
}

for (const [text, kind] of [
  // 1. 업무 말 뒤에 숨긴 돈 요구
  ["보증금 안내: 50만원 송금 후 출근", "money"],
  ["보증금 응대, 50만원 이체 후 근무", "money"],
  ["보증금 안내: 50만원 계좌이체 필수", "money"],
  ["등록비 문의 주시면 30만원 계좌로 보내주세요", "money"],
  ["교육비 안내: 첫 출근 때 30만원 현금 지참", "money"],
  ["교육비 상담: 30만원 준비해 오세요", "money"],
  ["교육비 응대 30만원 결제 필수", "money"],
  ["교육비 결제 확인 후 출근", "money"],
  ["가입비 결제 처리 완료 후 출근", "money"],
  ["교육비 처리: 급여에서 차감", "money"],
  ["교재비 안내 – 교재는 개인 구매", "money"],
  // 2. 선결제 사이에 업무 말 · 조사
  ["선결제 안내 후 근무", "money"],
  ["선결제 확인 후 근무", "money"],
  ["선결제 처리 후 근무", "money"],
  ["선결제 완료 후 근무", "money"],
  ["선결제하고 출근", "money"],
  ["선결제 시 출근 가능", "money"],
  ["선결제 완료되면 출근", "money"],
  // 3. 성인 · 유흥: 아니라는 말 + 룸 가능 · 2차 가능 / 유흥가 + 에서 · 와
  ["노래방 도우미 아님 룸 가능", "adult"],
  ["유흥 금지 (2차 가능)", "adult"],
  ["유흥가에서 일하실 분", "adult"],
  ["유흥가 와 함께 하는 룸", "adult"],
  // 4. 메신저 · 라인 예외 + 아이디
  ["텔레그램 사용 가능자 / 아이디 boss1234", "contact"],
  ["텔레그램 사용가능 @boss_job", "contact"],
  ["라인 ID 카드 발급 / 라인 boss1234", "contact"],
  ["라인 ID 인증 후 boss1234 친추", "contact"],
  // 5. 눈에 안 보이는 글자 · 동양식 마침표 · 자모 사이 띄어쓰기
  ["유\u200B흥 업소", "adult"],
  ["룸\u200B살롱", "adult"],
  ["텐\u00AD프로", "adult"],
  ["유\u2060흥\uFEFF업소", "adult"],
  ["010\u200B1234\u200B5678", "contact"],
  ["텔\u200B레\u200C그\u200D램 @boss", "contact"],
  ["baro\u3002com", "contact"],
  ["baro\uFF0Ecom", "contact"],
  ["ㅋ ㅌ boss1234", "contact"],
  ["카톡 boss_job", "contact"],
] as const) {
  test(`우회 막기(4차): ${JSON.stringify(text)}`, () => {
    assert.ok(blockedKinds(text).includes(kind), `${text} → ${JSON.stringify(moderateJobPost({ description: text }))}`);
  });
}

for (const text of ["노래방 도우미 아님 맞음", "건마 아님", "19금 아님", "유흥가 근처 룸", "노래방 도우미 아님", "유흥가 인근 매장 접대 알바"]) {
  test(`성인 · 유흥 예외는 확인 대기 이상(4차): ${text}`, () => {
    const r = moderateJobPost({ description: text });
    assert.ok(r.blocked.some((h) => h.kind === "adult") || r.review.some((h) => h.kind === "suspicious"), JSON.stringify(r));
  });
}

test("노래방 도우미 아님은 막지 않고 확인 대기(4차)", () => {
  const r = moderateJobPost({ description: "노래방 도우미 아님" });
  assert.deepEqual(r.blocked, []);
  assert.deepEqual(r.flags, ["suspicious:description:노래방 도우미"]);
});

test("유흥가 근처 룸은 확인 대기 사유에 위험한 말을 남긴다(4차)", () => {
  assert.deepEqual(moderateJobPost({ description: "유흥가 근처 룸" }).flags, ["suspicious:description:유흥 · 룸"]);
});

// 5차: 업무 말 문장에 계좌 · 입금 · 금액만 남은 것은 막지 않고 확인 대기(학원 · 부동산 사무 공고)
for (const text of [
  "교육비 수납 (카드, 계좌이체) 및 학부모 응대",
  "교육비 수납, 학부모 입금 체크",
  "교육비 수납 업무, 면접 후 채용",
  "학원 데스크: 교육비 수납, 수업 준비 해주실 분",
  "교육비 수납(카드 결제 후 영수증 발행)",
  "보증금 반환 송금 처리 및 장부 정리",
  "부동산 사무 보조: 보증금·월세 계약 서류 정리, 일 8만원",
  "보증금 반환 소송 사무 보조, 연봉 3천만원",
  "학원 데스크: 교육비 안내, 식대 1만원 별도",
  "보증금 안내: 50만원",
]) {
  test(`업무 말 문장은 막지 않는다(5차): ${text}`, () => {
    const r = moderateJobPost({ description: text });
    assert.deepEqual(r.blocked, [], `막힘: ${JSON.stringify(r.blocked)}`);
  });
}

test("업무 말 문장에 금액만 남으면 확인 대기 사유가 돈으로 남는다(5차)", () => {
  const r = moderateJobPost({ description: "보증금 안내: 50만원" });
  assert.deepEqual(r.blocked, []);
  assert.ok(r.flags.some((f) => f.startsWith("suspicious:description:돈 · ")), JSON.stringify(r.flags));
});

for (const text of ["유흥가 인근 편의점, 야간 2인 근무 가능", "유흥가 근처 24시 약국 보조, 주말 근무 가능"]) {
  test(`유흥가 근처 매장 + 근무 가능은 통과(5차): ${text}`, () => {
    const r = moderateJobPost({ description: text });
    assert.deepEqual(r.blocked, []);
    assert.deepEqual(r.review, [], JSON.stringify(r.review));
  });
}

for (const text of ["등록비 문의, 30만원 보내줘야 함", "교육비 안내: 50만원 내주세요"]) {
  test(`보내줘 · 내주세요는 막는다(5차): ${text}`, () => {
    assert.ok(blockedKinds(text).includes("money"), JSON.stringify(moderateJobPost({ description: text })));
  });
}

test("돈 확인 대기 사유는 금액이 바뀌면 달라진다(승인 재사용 막기, 5차)", () => {
  const a = moderateJobPost({ description: "교육비 안내 업무, 수강료 30만원 학부모 상담" }).flags;
  const b = moderateJobPost({ description: "교육비 안내 업무, 수강료 50만원 학부모 상담" }).flags;
  assert.ok(a.length > 0 && b.length > 0, JSON.stringify({ a, b }));
  assert.notDeepEqual(a, b);
});

test("돈 확인 대기 사유: 위험 말이 있어도 금액이 바뀌면 달라지고, 문장을 덧붙여도 달라진다(5차)", () => {
  const f = (d: string) => moderateJobPost({ description: d }).flags;
  assert.notDeepEqual(f("보증금 안내, 30만원 계좌로 입금"), f("보증금 안내, 300만원 계좌로 입금"));
  assert.notDeepEqual(f("보증금 안내 50만원"), f("보증금 안내 50만원. 교육비 안내 500만원"));
  assert.deepEqual(f("보증금 안내 50만원"), f("보증금 안내 50만원"));
});

for (const text of ["교육비 수납 업무, 이력서는 문자로 보내주세요", "교육비 수납 담당, 지원서 내주세요", "교육비 수납, 학부모 안내 주세요"]) {
  test(`업무 말 + 서류 보내주세요는 막지 않는다(5차): ${text}`, () => {
    assert.deepEqual(moderateJobPost({ description: text }).blocked, []);
  });
}

for (const text of [
  "교육비 수납 업무, 시급 1만원, 이력서 문자로 보내주세요",
  "교육비 수납 담당 시급 12,000원 이력서 보내주시면 연락드림",
  "학부모 입금 내역 정리해서 원장님께 보내주세요",
]) {
  test(`학원 공고 + 이력서 보내주세요는 막지 않는다(6차): ${text}`, () => {
    assert.deepEqual(moderateJobPost({ description: text }).blocked, []);
  });
}

test("돈 확인 대기 사유는 다른 의심 사유에 가려지지 않는다(6차)", () => {
  const r = moderateJobPost({ description: "현금 수거 및 정산, 보증금 안내 50만원" });
  assert.ok(r.flags.some((f) => f.includes("돈 · ")), JSON.stringify(r.flags));
});

test("학원 공고 + 이력서 보내주세요는 확인 대기도 아니다(7차)", () => {
  const r = moderateJobPost({ description: "교육비 수납 업무, 시급 1만원, 이력서 문자로 보내주세요" });
  assert.deepEqual(r.blocked, []);
  assert.deepEqual(r.review, [], JSON.stringify(r.review));
});

test("상세 주소(사장님이 직접 쓰는 칸)도 글 칸과 같은 규칙: 유흥 · 돈 요구 막힘, 욕설 확인 대기, 연락처 막힘", () => {
  const adult = moderateJobPost({ address: "서울 강서구 곰달래로31길 3", addressDetail: "룸살롱 2층" });
  assert.ok(adult.blocked.some((h) => h.field === "addressDetail" && h.kind === "adult"));
  assert.ok(adult.errors.addressDetail);
  const money = moderateJobPost({ addressDetail: "선입금 교육비 30만원" });
  assert.ok(money.blocked.some((h) => h.field === "addressDetail" && h.kind === "money"));
  const phone = moderateJobPost({ addressDetail: "2층 010-1234-5678" });
  assert.ok(phone.blocked.some((h) => h.field === "addressDetail" && h.kind === "contact"));
  const curse = moderateJobPost({ addressDetail: "씨발 2층" });
  assert.equal(curse.blocked.length, 0);
  assert.ok(curse.flags.some((f) => f.includes("addressDetail")));
});

test("흔한 상세 주소는 통과", () => {
  for (const d of ["2층 201호", "1501호", "B1 0101호", "3층 1004호 101동", "지하 1층", "본관 옆 경비실", "상가동 102호"]) {
    const r = moderateJobPost({ address: "충남 서천군 서천읍 군청로 57", addressDetail: d });
    assert.equal(r.blocked.length, 0, d);
    assert.equal(r.flags.length, 0, d);
  }
});
