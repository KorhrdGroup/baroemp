import { test } from "node:test";
import assert from "node:assert/strict";
import { buildAssessmentResult, buildConsultReceipt, isMobilePhone, kstDateText, safeRecipientName, templateVar } from "./templates";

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
