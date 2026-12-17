import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildApplyProgress,
  buildAssessmentResult,
  buildConsultReceipt,
  buildJobDeadline,
  buildNewApplicant,
  buildPointExpiry,
  isMobilePhone,
  kstDateText,
  safeRecipientName,
  templateVar,
} from "./templates";

// 12-14 알리고 API 로 받은 승인 원문 그대로(변수 자리만 #{…})
const UP_0019 =
  "[한평생 바로취업] 상담 신청 접수 안내\n\n#{이름}님, 상담 신청이 접수되었습니다.\n\n▶ 신청 내용 : #{상담주제}\n▶ 접수일 : #{접수일}\n\n담당자가 확인 후 남겨주신 연락처로 연락드리겠습니다.\n\n※ 본 메시지는 회원님이 신청하신 상담의 접수 확인을 위해 발송되었습니다.";
const UP_0030 =
  "[한평생 바로취업] 직업진단 결과 안내\n\n#{이름}님의 직업진단 결과를 보내드립니다.\n\n▶ 잘 맞는 직업 : #{추천직업}\n▶ 적합도 : #{적합도}점\n\n아래 버튼에서 결과 전체와 맞는 공고를 확인하실 수 있습니다.\n\n※ 본 메시지는 회원님이 요청하신 직업진단 결과를 보내드리기 위해 발송되었습니다.";

test("상담 접수 본문은 승인 원문에 변수만 바꾼 것", () => {
  const m = buildConsultReceipt({ name: "홍길동", channel: "phone", receivedAt: new Date("2026-12-14T01:00:00Z") });
  const expected = UP_0019.replace("#{이름}", "홍길동").replace("#{상담주제}", "전화 상담").replace("#{접수일}", "2026년 12월 14일");
  assert.equal(m.message, expected);
  assert.equal(m.templateCode, "UP_0019");
  assert.deepEqual(
    m.buttons.map((b) => [b.name, b.linkType, b.linkIos ?? "", b.linkAnd ?? ""]),
    [
      ["채널 추가", "AC", "", ""],
      ["바로취업 바로가기", "AL", "barojob://home", "barojob://home"],
    ],
  );
});

test("진단 결과 본문 · 결과 보기 앱링크는 승인 원문 그대로", () => {
  const m = buildAssessmentResult({ name: "김바로", occupation: "요양보호사", score: 87.6, resultId: "abc-123" });
  const expected = UP_0030.replace("#{이름}", "김바로").replace("#{추천직업}", "요양보호사").replace("#{적합도}", "88");
  assert.equal(m.message, expected);
  assert.equal(m.buttons[1].linkAnd, "barojob://assessment/result/abc-123");
  assert.match(m.fallbackMessage, /https:\/\/www\.job24\.co\.kr\/assessment\/result\/abc-123/);
});

test("변수: 줄바꿈 · 긴 글 · 빈 값", () => {
  assert.equal(templateVar("가\n\n나   다", 10), "가 나 다");
  assert.equal(templateVar("가나다라마바사", 5), "가나다라…");
  assert.equal(templateVar("  ", 5, "회원"), "회원");
  assert.equal(kstDateText(new Date("2026-12-31T16:00:00Z")), "2027년 1월 1일");
});

test("이름 칸에 주소 · 번호 같은 글은 '회원'으로, 휴대폰 번호만 보낸다", () => {
  assert.equal(safeRecipientName("김 바로"), "김 바로");
  assert.equal(safeRecipientName("OO은행 대출승인 bit.ly/x"), "회원");
  assert.equal(safeRecipientName("010-1234-5678"), "회원");
  assert.equal(isMobilePhone("01012345678"), true);
  assert.equal(isMobilePhone("0212345678"), false);
  assert.equal(templateVar("가😀😀😀", 3), "가😀…");
});

// 12-17 알리고 API 로 받은 승인 원문(줄바꿈이 \r\n)
const crlf = (text: string) => text.replace(/\n/g, "\r\n");
const UP_0085 = crlf(
  "[한평생 바로취업] 새 지원자 안내\n\n#{이름}님, 등록하신 채용공고에 새 지원자가 있어 안내드립니다.\n\n▶ 공고명 : #{공고명}\n▶ 지원일시 : #{지원일시}\n▶ 현재 지원자 : #{지원자수}명\n\n아래 버튼을 눌러 지원자의 이력서를 확인하실 수 있습니다.\n\n※ 이 메시지는 사장님께서 공고 등록 시 신청하신 새 지원자 알림에 따라, 등록하신 공고에 지원자가 있을 때마다 발송됩니다.",
);
const UP_0022 = crlf(
  "[한평생 바로취업] 공고 마감 알림\n\n#{이름}님이 마감 알림을 신청하신 채용공고의 마감일이 다가와 안내드립니다.\n\n▶ 공고명 : #{공고명}\n▶ 기관명 : #{기관명}\n▶ 마감일 : #{마감일}\n\n아래 버튼을 눌러 공고 내용을 확인하실 수 있습니다.\n\n※ 이 메시지는 회원님이 공고에 마감 알림을 신청하신 경우에만 발송됩니다.",
);
const UP_0032 = crlf(
  "[한평생 바로취업] 지원 현황 확인 안내\n\n#{이름}님, 지원 진행 상황 알림을 신청하신 공고의 현황을 안내드립니다.\n\n▶ 공고명 : #{공고명}\n▶ 기관명 : #{기관명}\n▶ 지원일 : #{지원일}\n\n면접이나 합격 소식이 있으면 아래 버튼에서 진행 상황을 기록해 주세요.\n\n※ 이 메시지는 회원님이 공고에 지원하신 뒤 진행 상황 알림을 신청하신 경우에만 발송됩니다.",
);
const UP_0017 = crlf(
  "[한평생 바로취업] 교육포인트 소멸 예정 안내\n\n#{이름}님, 보유하신 교육포인트 중 일부의 사용 기한이 다가와 안내드립니다.\n\n▶ 소멸 예정 포인트 : #{소멸포인트}P\n▶ 소멸 예정일 : #{소멸일}\n▶ 현재 보유 포인트 : #{보유포인트}P\n\n아래 버튼을 눌러 포인트 내역을 확인하실 수 있습니다.\n\n※ 이 메시지는 고객님이 참여한 바로취업 회원 활동 이벤트(가입·희망조건 입력·직업진단 등)로 지급된 교육포인트 안내 메시지입니다.",
);
const fill = (text: string, vars: Record<string, string>) => Object.entries(vars).reduce((t, [k, v]) => t.replace(`#{${k}}`, v), text);
const at = new Date("2026-12-17T05:05:00Z");

test("새 지원자: 원문 · 앱링크, 이름을 쓸 수 없으면 사장님", () => {
  const m = buildNewApplicant({ name: "김바로", jobId: "J1", jobTitle: "홀 서빙", appliedAt: at, applicants: 3 });
  assert.equal(m.message, fill(UP_0085, { 이름: "김바로", 공고명: "홀 서빙", 지원일시: "2026년 12월 17일 14:05", 지원자수: "3" }));
  assert.deepEqual([m.templateCode, m.buttons[1].name, m.buttons[1].linkAnd], ["UP_0085", "지원자 보기", "barojob://employer/jobs/J1/applicants"]);
  assert.match(buildNewApplicant({ name: "", jobId: "J1", jobTitle: "홀", appliedAt: at, applicants: 0 }).message, /\n사장님, [\s\S]*현재 지원자 : 1명/);
});

test("공고 마감 · 지원 현황: 원문 · 앱링크", () => {
  const d = buildJobDeadline({ name: "김바로", jobId: "J1", jobTitle: "요양보호사", companyName: "바로요양원", deadline: at });
  assert.equal(d.message, fill(UP_0022, { 이름: "김바로", 공고명: "요양보호사", 기관명: "바로요양원", 마감일: "2026년 12월 17일" }));
  assert.deepEqual([d.templateCode, d.buttons[1].name, d.buttons[1].linkIos], ["UP_0022", "공고 바로가기", "barojob://jobs/J1"]);
  const p = buildApplyProgress({ name: "김바로", jobTitle: "요양보호사", companyName: "", appliedAt: at });
  assert.equal(p.message, fill(UP_0032, { 이름: "김바로", 공고명: "요양보호사", 기관명: "-", 지원일: "2026년 12월 17일" }));
  assert.deepEqual([p.templateCode, p.buttons[1].name, p.buttons[1].linkIos], ["UP_0032", "지원 현황 보기", "barojob://mypage"]);
});

test("포인트 소멸: 원문 · 하루면 날짜 하나, 여러 날이면 사이로", () => {
  const one = buildPointExpiry({ name: "김바로", expiring: 10000, firstAt: at, lastAt: at, balance: 13500 });
  assert.equal(one.message, fill(UP_0017, { 이름: "김바로", 소멸포인트: "10,000", 소멸일: "2026년 12월 17일", 보유포인트: "13,500" }));
  assert.deepEqual([one.templateCode, one.buttons[1].name, one.buttons[1].linkAnd], ["UP_0017", "포인트 확인하기", "barojob://mypage/points"]);
  const two = buildPointExpiry({ name: "김바로", expiring: 1, firstAt: at, lastAt: new Date("2026-12-20T05:00:00Z"), balance: 1 });
  assert.match(two.message, /소멸 예정일 : 2026년 12월 17일 ~ 2026년 12월 20일/);
});
