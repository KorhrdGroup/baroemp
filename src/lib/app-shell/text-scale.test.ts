import { test } from "node:test";
import assert from "node:assert/strict";
import { APP_TEXT_SCALE_SCRIPT, appTextBindOn, appTextScaleOn, bindTextPhrases } from "./text-scale";

const NB = " ";

test("큰 글씨: '크게'일 때만 켜고, 일자리 지도는 키우지 않는다", () => {
  assert.equal(appTextScaleOn("1.2", "/"), true);
  assert.equal(appTextScaleOn("1.2", "/mypage"), true);
  assert.equal(appTextScaleOn("1.2", "/jobs/123"), true);
  assert.equal(appTextScaleOn("1.2", "/jobs/map"), false);
  assert.equal(appTextScaleOn("1", "/"), false);
  assert.equal(appTextScaleOn(null, "/"), false);
  assert.equal(appTextScaleOn("1.1", "/"), false);
});

test("낱말 묶음: 이력서 · 자기소개서 화면은 하지 않는다", () => {
  assert.equal(appTextBindOn("1.2", "/jobs"), true);
  assert.equal(appTextBindOn("1.2", "/resume"), false);
  assert.equal(appTextBindOn("1.2", "/resume/abc/edit"), false);
  assert.equal(appTextBindOn("1.2", "/cover-letter/new"), false);
  assert.equal(appTextBindOn("1.2", "/resumes-guide"), true);
  assert.equal(appTextBindOn("1", "/jobs"), false);
});

test("낱말 묶음: 확정안 여섯 규칙", () => {
  assert.equal(bindTextPhrases("고칠 수 있어요"), `고칠${NB}수${NB}있어요`);
  assert.equal(bindTextPhrases("약 3~5분"), `약${NB}3~5분`);
  assert.equal(bindTextPhrases("발급비 · 학점은행제"), `발급비${NB}· 학점은행제`);
  assert.equal(bindTextPhrases("쓸 때 좋아요"), `쓸${NB}때 좋아요`);
  assert.equal(bindTextPhrases("교육포인트 300P"), `교육포인트${NB}300P`);
  assert.equal(bindTextPhrases("요양보호사 공고만 보기"), `요양보호사 공고만${NB}보기`);
  // 바꾼 글은 다시 바뀌지 않는다
  const once = bindTextPhrases("직업진단 받기 · 약 3~5분");
  assert.equal(bindTextPhrases(once), once);
});

test("첫 그림 스크립트: 지도 주소를 거르는 식이 그대로 들어간다", () => {
  assert.match(APP_TEXT_SCALE_SCRIPT, /localStorage\.getItem\("ah-text-scale"\)==="1\.2"/);
  assert.ok(APP_TEXT_SCALE_SCRIPT.includes(String.raw`/^\/jobs\/map\/?$/.test(location.pathname)`));
  assert.ok(APP_TEXT_SCALE_SCRIPT.includes(`setAttribute("data-ah-big","")`));
  // 문법이 맞는지(실행은 하지 않는다)
  assert.doesNotThrow(() => new Function(APP_TEXT_SCALE_SCRIPT));
});
