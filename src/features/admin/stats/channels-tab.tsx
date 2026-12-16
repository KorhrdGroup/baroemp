import { ExternalLink } from "lucide-react";
import { getAcquisitionStats } from "@/services/stats/acquisition-stats.service";
import { PLAY_STORE_URL } from "@/lib/acquisition/store-links";
import { CHANNEL_CARDS, type CardKey } from "./tabs";
import { CardRows } from "./ui/card-rows";
import { RankTable } from "./ui/rank-table";
import { MetricBlock, StatSection } from "./ui/section";
import { LinkMaker } from "./link-maker";

const STORES = [
  {
    name: "앱스토어 (아이폰)",
    href: "https://appstoreconnect.apple.com/analytics",
    how: "App Store Connect > 분석 > 획득에서 소스별(앱스토어 검색 · 웹사이트 등) 다운로드 수를 봅니다. 5건이 넘어야 보이는 항목이 있어요.",
  },
  {
    name: "구글 플레이 (안드로이드)",
    href: "https://play.google.com/console",
    how: "Play Console > 사용자 늘리기 > 스토어 실적에서 유입 경로별 설치 수를 봅니다. 앱이 게시된 뒤부터 쌓입니다.",
  },
];

const NOTE = "mt-4 rounded-lg bg-[#F7F8FA] px-3 py-2.5 text-xs leading-relaxed text-[#8B95A1]";

/** 유입 경로: 가입 회원의 경로 → 방문자 흐름 → [앱 설치 링크 | 스토어 설치 수] → 링크 만들기. 카드 순서는 tabs.ts 의 CHANNEL_CARDS. */
export async function ChannelsTab({ days }: { days: number }) {
  const data = await getAcquisitionStats(days);

  const cards: Record<CardKey<typeof CHANNEL_CARDS>, React.ReactNode> = {
    signups: (
      <StatSection title="가입한 회원은 어떻게 알고 왔나" caption={`최근 ${days}일 가입한 회원 · 웹과 앱`}>
        <MetricBlock result={data.signups}>
          {(table) => (
            <>
              <RankTable data={table} empty="이 기간에 가입한 회원이 없어요." />
              {table.total > 0 && (
                <p className={NOTE}>
                  가입 {table.total}명 중 {table.known}명의 경로를 알아요
                  {table.answered > 0 && ` (그중 ${table.answered}명은 회원이 직접 고른 답)`}. 광고 링크나 앞에 보던 사이트로 알아낸 경로를 먼저 쓰고,
                  없으면 가입 직후 &ldquo;어떻게 알고 오셨어요?&rdquo;에 고른 답을 씁니다.
                </p>
              )}
            </>
          )}
        </MetricBlock>
      </StatSection>
    ),
    visits: (
      <StatSection title="방문자는 어디서 들어왔나" caption={`최근 ${days}일 화면을 한 번이라도 본 사람의 첫 경로별 흐름`}>
        <MetricBlock result={data.visits}>{(table) => <RankTable data={table} empty="이 기간 방문 기록이 없어요." />}</MetricBlock>
        <p className={NOTE}>
          &ldquo;직접 들어옴&rdquo;은 주소를 바로 쳤거나, 앱으로 열었거나, 앞 사이트를 알려 주지 않는 곳(카카오톡 대화 등)에서 온 경우예요.
          12월 16일 이전 방문은 경로를 적지 않아 모두 여기에 들어가고, 걸러지지 않은 검색 로봇이 섞여 있을 수 있어요.
        </p>
      </StatSection>
    ),
    installs: (
      <StatSection title="앱 설치 링크를 누른 수" caption={`최근 ${days}일 · 아래에서 만든 앱 설치 링크`}>
        <MetricBlock result={data.installs}>
          {(table) => <RankTable data={table} empty="아직 앱 설치 링크를 누른 기록이 없어요." />}
        </MetricBlock>
        <p className={NOTE}>
          누른 횟수예요. 아이폰 · 맥은 앱스토어로, {PLAY_STORE_URL ? "안드로이드는 플레이스토어로, 그 밖의 컴퓨터는" : "나머지는"} 웹 홈으로 가요
          {!PLAY_STORE_URL && "(안드로이드는 플레이스토어에 게시된 뒤 바뀌어요)"}. 실제로 설치했는지는 스토어 통계에서 확인해요.
        </p>
      </StatSection>
    ),
    stores: (
      <StatSection title="스토어 설치 수" caption="어디서 보고 설치했는지는 스토어가 합계로만 알려 줘요">
        <ul className="flex flex-col gap-3">
          {STORES.map((s) => (
            <li key={s.name} className="rounded-xl border border-[#ECEEF1] p-4">
              <a
                href={s.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#2563EB] hover:underline"
              >
                {s.name}
                <ExternalLink className="size-3.5" />
              </a>
              <p className="mt-1.5 text-[13px] leading-relaxed break-keep text-[#4E5968]">{s.how}</p>
            </li>
          ))}
        </ul>
      </StatSection>
    ),
    links: (
      <StatSection title="광고 링크 만들기" caption="광고 · 문자 · QR 에 이 링크를 쓰면 위 표에 경로별로 나뉘어 보여요">
        <LinkMaker />
      </StatSection>
    ),
  };

  return <CardRows order={CHANNEL_CARDS} cards={cards} />;
}
