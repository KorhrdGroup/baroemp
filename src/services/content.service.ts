import { attachRecommendationRulesToAll } from "@/lib/content/with-rules";
import { getContentRepository } from "@/lib/repositories";
import type { CareerContent } from "@/types";

/** 학습 콘텐츠 목록. 직업진단 결과 · 추천 · CRM 이 읽는다. (관리 화면은 12-03 정리 때 뺐다 - 고칠 땐 DB 에서 직접) */
export async function listContents(filter?: {
  type?: string;
  status?: string;
  keyword?: string;
}): Promise<CareerContent[]> {
  const repo = getContentRepository();
  const items = await repo.findAll({
    type: filter?.type as CareerContent["type"] | undefined,
    status: filter?.status as CareerContent["status"] | undefined,
    keyword: filter?.keyword,
  });
  return attachRecommendationRulesToAll(items);
}
