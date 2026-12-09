import { notFound } from "next/navigation";
import { loadJob, loadNearby } from "../../../data";
import { DetailA, DetailB, DetailC } from "../../../detail-views";
import { DirectJob } from "../../../direct";

/** 시안 전용 공고 상세. 실제 상세(/jobs/ID)는 로그인이 필요하고 시안이 건드리지 않으므로, 테스트용으로 따로 둔다. 생김새는 시안마다. */
// 확정안(final, 12/4)은 B 상세.
const VIEWS: Record<string, typeof DetailA> = { a: DetailA, b: DetailB, c: DetailC, final: DetailB };

export default async function Page({ params }: { params: Promise<{ v: string; id: string }> }) {
  const { v, id } = await params;
  const View = VIEWS[v];
  if (!View) notFound();
  // 사장님 직접 공고(12/9): 사장님 모드에서 올린 공고를 바로 지원하기로. direct-demo 는 예시 공고
  if (id.startsWith("direct-")) return <DirectJob v={v} id={id.slice("direct-".length)} />;
  const found = await loadJob(id);
  if (!found) notFound();
  // C 는 당근 글처럼 아래에 "근처 다른 공고"와 이 회사 공고 수를 보인다.
  if (v === "c") return <DetailC v={v} job={found.job} row={found.row} {...await loadNearby(found.row)} />;
  return <View v={v} job={found.job} row={found.row} />;
}
