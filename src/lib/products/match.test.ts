import { test } from "node:test";
import assert from "node:assert/strict";
import { matchProducts, productLine, type SalesProduct } from "./match";

const product = (over: Partial<SalesProduct> = {}): SalesProduct => ({
  id: "p1",
  name: "사회복지사 2급",
  summary: "",
  linkedOccupations: ["사회복지사", "요양원 사회복지사"],
  minEducation: "high_school",
  requiredQualifications: [],
  excludedQualifications: ["사회복지사 2급", "사회복지사 1급"],
  requiresExistingStudent: false,
  durationNote: "",
  priceNote: "",
  funding: "unknown",
  fundingNote: "",
  sortOrder: 10,
  active: true,
  ...over,
});
const practicum = product({ id: "p2", name: "사회복지현장실습", requiresExistingStudent: true, sortOrder: 20 });

test("1순위 직업이 연결 직업이면 권하고, 이유 한 줄에 보유 자격 · 추천 직업 · 학력이 들어간다", () => {
  const [m] = matchProducts(
    { topOccupation: "요양원 사회복지사", topScore: 82, heldQualifications: ["요양보호사"], educationLevel: "college_2y", trainingIntent: "high" },
    [product()],
  );
  assert.equal(productLine(m), "사회복지사 2급 · 요양보호사 보유, 요양원 사회복지사 추천 82점, 전문대졸");
  assert.deepEqual(m.cautions, []);
});

test("이미 그 자격이 있으면 권하지 않는다", () => {
  assert.equal(matchProducts({ topOccupation: "사회복지사", heldQualifications: ["사회복지사 2급"], trainingIntent: "high" }, [product()]).length, 0);
});

test("학력이 모자라면 빼고, 학력 정보가 없으면 권하되 확인 필요로 남긴다", () => {
  assert.equal(
    matchProducts({ topOccupation: "사회복지사", heldQualifications: [], educationLevel: "below_high_school", trainingIntent: "high" }, [product()]).length,
    0,
  );
  const [m] = matchProducts({ topOccupation: "사회복지사", heldQualifications: [], trainingIntent: "short" }, [product()]);
  assert.deepEqual(m.cautions, ["학력 확인 필요(고졸 이상)"]);
});

test("실습은 기존 수강생만(오피스 연동 전에는 아무도 해당 안 됨)", () => {
  const base = { topOccupation: "사회복지사", heldQualifications: [], trainingIntent: "high" };
  assert.deepEqual(matchProducts(base, [product(), practicum]).map((m) => m.product.name), ["사회복지사 2급"]);
  assert.deepEqual(
    matchProducts({ ...base, isExistingStudent: true }, [practicum, product()]).map((m) => m.product.name),
    ["사회복지사 2급", "사회복지현장실습"],
  );
});

test("교육 의향 '없음'이면 교육 상품을 권하지 않고, 꺼 둔 상품 · 연결 안 된 직업도 빠진다", () => {
  assert.equal(matchProducts({ topOccupation: "사회복지사", heldQualifications: [], trainingIntent: "none" }, [product()]).length, 0);
  assert.equal(matchProducts({ topOccupation: "사회복지사", heldQualifications: [], trainingIntent: "high" }, [product({ active: false })]).length, 0);
  assert.equal(matchProducts({ topOccupation: "요양보호사", heldQualifications: [], trainingIntent: "high" }, [product()]).length, 0);
});

test("필요 자격 조건: 모두 있어야 대상", () => {
  const p = product({ requiredQualifications: ["요양보호사"], excludedQualifications: [] });
  assert.equal(matchProducts({ topOccupation: "사회복지사", heldQualifications: [], trainingIntent: "high" }, [p]).length, 0);
  assert.equal(matchProducts({ topOccupation: "사회복지사", heldQualifications: ["요양보호사 1급"], trainingIntent: "high" }, [p]).length, 1);
});

test("교육 의향을 답하지 않았으면 권하지 않는다(먼저 의향 확인, 업셀링 '분류 전'과 같은 기준)", () => {
  assert.equal(matchProducts({ topOccupation: "사회복지사", heldQualifications: [] }, [product()]).length, 0);
  assert.equal(matchProducts({ topOccupation: "사회복지사", heldQualifications: [], trainingIntent: null }, [product()]).length, 0);
});

test("자격 이름 비교: 등급 없는 이름은 등급 있는 것과 같고, 등급이 다르거나 덧붙인 글은 다르다", () => {
  const go = (held: string[]) => matchProducts({ topOccupation: "사회복지사", heldQualifications: held, trainingIntent: "high" }, [product()]).length;
  assert.equal(go(["사회복지사"]), 0); // 등급 없이 "사회복지사" 보유 → 2급 · 1급과 같다고 보고 제외
  assert.equal(go(["사회복지사2급"]), 0); // 띄어쓰기 무시
  assert.equal(go(["사회복지사 2급 준비 중"]), 1); // 직접 적은 "준비 중"은 보유가 아니다
  assert.equal(go(["2급"]), 1);
  assert.equal(go(["사회복지사 3급"]), 1);
});
