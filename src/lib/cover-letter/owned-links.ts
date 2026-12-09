/*
  자기소개서에 붙이는 연결(이력서 · 재료 경험)이 본인 것인지 가리는 순수 함수.
  createCoverLetterAction · saveCoverLetterAction 이 화면에서 받은 id 를 그대로 믿지 않게 한다
  (액션을 직접 부르면 남의 이력서 id 를 붙여 편집 화면이 그 이력서의 이름을 읽던 빈틈, 12/9 리뷰).
  테스트: owned-links.test.ts (node --import tsx --test)
*/

/** 연결하려는 이력서가 본인 것인지. 이력서를 못 찾았거나 주인이 다르면 false */
export function isOwnResume(resume: { userId: string } | null | undefined, userId: string): boolean {
  return Boolean(resume && resume.userId === userId);
}

/** 고른 경험 id 가운데 본인 경험뱅크에 있는 것만(차례 유지 · 겹침 제거). 고른 게 없으면 그대로 undefined */
export function keepOwnIds(ids: readonly string[] | undefined, own: Iterable<string>): string[] | undefined {
  if (!ids) return undefined;
  const mine = new Set(own);
  return [...new Set(ids)].filter((id) => mine.has(id));
}
