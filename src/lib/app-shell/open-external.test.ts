import { test } from "node:test";
import assert from "node:assert/strict";
import { withScheme } from "./open-external";

test("앞부분 없는 바깥 주소에만 https:// 를 붙인다", () => {
  assert.equal(withScheme("job.kosmes.or.kr"), "https://job.kosmes.or.kr");
  assert.equal(withScheme(" www.nosa.or.kr/a?b=1 "), "https://www.nosa.or.kr/a?b=1");
  assert.equal(withScheme("www.x.or.kr:8080/a"), "https://www.x.or.kr:8080/a");
  for (const same of ["https://www.gov.kr/", "HTTP://a.kr", "tel:021234", "/login"]) assert.equal(withScheme(same), same);
});
