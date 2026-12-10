import { test } from "node:test";
import assert from "node:assert/strict";
import {
  approvalStillCovers,
  canApply,
  editNeedsReview,
  newBusinessNameFor,
  openDeadlineOrFilter,
  pendingApprovalPatch,
  shouldAutoHide,
  shouldHoldAfterReverify,
  shouldNotifyEmployer,
  snapshotPurgeAfter,
  unreviewedBusinessNameFlags,
} from "./rules";
import { EMPLOYER_SOURCE } from "./constants";

const NOW = new Date("2026-12-08T03:00:00Z");

test("같은 공고 문자는 10분에 한 번", () => {
  assert.equal(shouldNotifyEmployer(null, NOW), true);
  assert.equal(shouldNotifyEmployer("2026-12-08T02:55:00Z", NOW), false);
  assert.equal(shouldNotifyEmployer("2026-12-08T02:50:00Z", NOW), true);
});

test("신고 3건부터 숨김", () => {
  assert.equal(shouldAutoHide(2), false);
  assert.equal(shouldAutoHide(3), true);
});

test("사본 삭제일 = 마감일 + 183일, 마감일 없으면 오늘 + 183일", () => {
  assert.equal(snapshotPurgeAfter("2026-12-31T00:00:00.000Z", NOW), "2027-07-02T00:00:00.000Z");
  assert.equal(snapshotPurgeAfter(null, NOW), "2027-06-09T03:00:00.000Z");
});

test("지원 가능: 사장님 글 · 게시 중 · 숨김 아님 · 마감 전(마감일 당일 포함)", () => {
  const ok = { isActive: true, hiddenReason: null, applyDeadline: "2026-12-08T00:00:00.000Z", externalSource: "employer_board" };
  assert.equal(canApply(ok, NOW), true);
  assert.equal(canApply({ ...ok, isActive: false }, NOW), false);
  assert.equal(canApply({ ...ok, hiddenReason: "reports" }, NOW), false);
  assert.equal(canApply({ ...ok, applyDeadline: "2026-12-07T00:00:00.000Z" }, NOW), false);
  assert.equal(canApply({ ...ok, externalSource: "work24" }, NOW), false);
});

test("한국 날짜가 바뀌면 전날 마감 공고는 지원 불가", () => {
  const job = { isActive: true, hiddenReason: null, applyDeadline: "2026-12-08T00:00:00.000Z", externalSource: "employer_board" };
  assert.equal(canApply(job, new Date("2026-12-08T14:59:00Z")), true);
  assert.equal(canApply(job, new Date("2026-12-08T15:30:00Z")), false);
});

test("지원 상태: 합격 · 불합격 뒤에는 못 바꾸고, 연락함 → 열람만 되돌린다", async () => {
  const { canChangeApplicantStatus } = await import("./rules");
  assert.equal(canChangeApplicantStatus("submitted", "contacted"), true);
  assert.equal(canChangeApplicantStatus("viewed", "hired"), true);
  assert.equal(canChangeApplicantStatus("contacted", "rejected"), true);
  assert.equal(canChangeApplicantStatus("contacted", "viewed"), true);
  assert.equal(canChangeApplicantStatus("viewed", "viewed"), false);
  assert.equal(canChangeApplicantStatus("submitted", "viewed"), false);
  assert.equal(canChangeApplicantStatus("hired", "rejected"), false);
  assert.equal(canChangeApplicantStatus("rejected", "contacted"), false);
  assert.equal(canChangeApplicantStatus("hired", "viewed"), false);
  assert.equal(canChangeApplicantStatus("cancelled", "contacted"), false);
  assert.equal(canChangeApplicantStatus("viewed", "submitted"), false);
});

test("이용 규칙 동의는 지금 판으로 한 것만 인정", async () => {
  const { hasAgreedEmployerRules } = await import("./rules");
  assert.equal(hasAgreedEmployerRules({ rulesAgreedAt: "2026-12-10T00:00:00Z", rulesVersion: "v2" }, "v2"), true);
  assert.equal(hasAgreedEmployerRules({ rulesAgreedAt: "2026-12-10T00:00:00Z", rulesVersion: "v1" }, "v2"), false);
  assert.equal(hasAgreedEmployerRules({ rulesAgreedAt: null, rulesVersion: null }, "v2"), false);
  assert.equal(hasAgreedEmployerRules({}, "v2"), false);
});

test("다시 확인 뒤 숨길 공고: 마감일 없음 또는 오늘(KST) 이후만", () => {
  // KST 12-09 23:30 → 오늘은 12-09
  assert.equal(openDeadlineOrFilter(new Date("2026-12-09T14:30:00Z")), "apply_deadline.is.null,apply_deadline.gte.2026-12-09T00:00:00.000Z");
  // KST 12-10 00:30 → 오늘은 12-10(어제 마감 공고는 빠진다)
  assert.equal(openDeadlineOrFilter(new Date("2026-12-09T15:30:00Z")), "apply_deadline.is.null,apply_deadline.gte.2026-12-10T00:00:00.000Z");
  // canApply 와 같은 기준: 마감일 당일 공고는 남고(gte), 어제 마감은 빠진다
  const now = new Date("2026-12-09T15:30:00Z");
  assert.equal(canApply({ isActive: true, applyDeadline: "2026-12-10T00:00:00.000Z", externalSource: EMPLOYER_SOURCE }, now), true);
  assert.equal(canApply({ isActive: true, applyDeadline: "2026-12-09T00:00:00.000Z", externalSource: EMPLOYER_SOURCE }, now), false);
});

test("확인 대기 승인: 걸린 말을 승인된 말로 옮기고 공고 상호를 지금 상호로 맞춘다", () => {
  assert.deepEqual(
    pendingApprovalPatch({ moderationFlags: ["suspicious:businessName:유흥"], moderationApprovedFlags: ["discrimination:preferred:여성 우대"] }, " 유흥식품 "),
    {
      moderation_approved_flags: ["discrimination:preferred:여성 우대", "suspicious:businessName:유흥"],
      moderation_flags: null,
      company_name: "유흥식품",
    },
  );
  // 사업자 상호를 모르면 공고 상호는 건드리지 않는다
  assert.deepEqual(pendingApprovalPatch({ moderationFlags: null, moderationApprovedFlags: null }, null), {
    moderation_approved_flags: [],
    moderation_flags: null,
  });
});

test("관리자 목록 새 상호: 공고 상호와 다를 때만", () => {
  assert.equal(newBusinessNameFor("바로상사", "바로식품"), "바로식품");
  assert.equal(newBusinessNameFor("바로상사", "바로상사"), null);
  assert.equal(newBusinessNameFor("바로상사", null), null);
  assert.equal(newBusinessNameFor("바로상사", "  "), null);
});

test("사업자 다시 확인 뒤 숨길 공고: 상호 그대로 · 이미 승인된 걸린 말이면 숨기지 않는다", () => {
  const flags = ["suspicious:businessName:유흥"];
  assert.equal(shouldHoldAfterReverify(flags, false, ["suspicious:businessName:유흥", "discrimination:preferred:여성 우대"]), false);
  // 승인된 적 없으면 숨긴다
  assert.equal(shouldHoldAfterReverify(flags, false, null), true);
  assert.equal(shouldHoldAfterReverify(flags, false, ["discrimination:preferred:여성 우대"]), true);
  // 상호가 바뀌면 걸린 말이 같아도 다시 본다
  assert.equal(shouldHoldAfterReverify(flags, true, ["suspicious:businessName:유흥"]), true);
  // 걸린 말이 없으면 숨기지 않는다
  assert.equal(shouldHoldAfterReverify([], true, null), false);
});

test("승인 때 새 상호의 걸린 말이 확인 대기 사유에 없으면 돌려준다(검토 없이 새 상호가 들어가지 않게)", () => {
  // 다른 사유(여성 우대)로 확인 대기였던 공고 + 새 상호에 걸린 말 → 아직 안 본 사유
  assert.deepEqual(
    unreviewedBusinessNameFlags({ companyName: "바로상사", moderationFlags: ["discrimination:preferred:여성 우대"] }, "강남 유흥주점"),
    ["suspicious:businessName:유흥"],
  );
  // 이미 사유에 있으면(다시 확인으로 확인 대기가 된 공고) 그대로 승인
  assert.deepEqual(
    unreviewedBusinessNameFlags({ companyName: "바로상사", moderationFlags: ["suspicious:businessName:유흥"] }, "강남 유흥주점"),
    [],
  );
  // 상호가 그대로이거나 새 상호가 깨끗하면 없음
  assert.deepEqual(unreviewedBusinessNameFlags({ companyName: "강남 유흥주점", moderationFlags: null }, "강남 유흥주점"), []);
  assert.deepEqual(unreviewedBusinessNameFlags({ companyName: "바로상사", moderationFlags: null }, "바로식품"), []);
  assert.deepEqual(unreviewedBusinessNameFlags({ companyName: "바로상사", moderationFlags: null }, null), []);
});

test("승인 이어 쓰기: 걸린 칸 글이 그대로면 이어 쓰고, 걸린 칸을 고치면 다시 확인 대기", () => {
  const flags = ["suspicious:description:현금수거"];
  const before = { title: "매장 마감", description: "현금 수거 및 정산" };
  assert.equal(approvalStillCovers(flags, flags, before, { ...before, title: "매장 마감 직원" }), true);
  assert.equal(approvalStillCovers(flags, flags, before, { ...before, description: "현금 수거 및 정산, 보증금 안내 50만원 계좌로 입금" }), false);
  assert.equal(approvalStillCovers(flags, flags, before, { ...before, description: " 현금 수거  및 정산 " }), true);
  assert.equal(approvalStillCovers(flags, [], before, before), false);
  assert.equal(approvalStillCovers([], [], before, { description: "아무거나" }), true);
  assert.equal(approvalStillCovers(["suspicious:businessName:유흥"], ["suspicious:businessName:유흥"], before, before), true);
});

test("수정 저장: 확인 대기였던 글은 옛 승인으로 풀리지 않는다", () => {
  const flags = ["suspicious:description:현금수거"];
  const before = { description: "현금 수거 및 정산, 보증금 안내 50만원" };
  assert.equal(editNeedsReview({ flags, approved: flags, wasPending: true, before, after: before }), true);
  assert.equal(editNeedsReview({ flags: [], approved: flags, wasPending: true, before, after: { description: "매장 정리" } }), false);
  assert.equal(editNeedsReview({ flags, approved: flags, wasPending: false, before, after: before }), false);
  assert.equal(editNeedsReview({ flags, approved: flags, wasPending: false, before, after: { description: "현금 수거" } }), true);
});
