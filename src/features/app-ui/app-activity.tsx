import { listRecentActivity } from "@/services/app-home.service";
import { AppScreenHeader } from "./app-screen-header";

/*
  앱 "최근 7일 구직활동" 목록(확정안 activity/page.tsx, 12/9). (site)/mypage/activity/page.tsx 가 앱 요청일 때만 그린다.
  홈 다음 할 일 카드 아래 "최근 7일 구직활동 N번" 칸에서 온다. 숫자 · 줄은 홈과 같은 읽기 · 같은 묶기(activity-view)라 서로 같다.
  확정안처럼 흰 바탕 · "← 홈으로" · 큰 숫자 · 한 일 목록(제목 / 언제). 공고 · 지원금은 대상 이름을 한 줄 더 적는다.
  포인트는 홈에서 잔액만 보여 주므로 여기 없다(확정안과 같다).
*/
export async function AppActivity({ userId }: { userId: string }) {
  const items = await listRecentActivity(userId).catch((e) => {
    console.error("[app-activity] 구직활동 조회 실패", e);
    return null;
  });
  return (
    <div className="mx-auto min-h-dvh max-w-xl bg-white">
      <AppScreenHeader label="홈으로" fallback="/" white />
      <div className="px-5 pt-7 pb-10">
        <p className="text-body-1 text-slate-700">최근 7일 구직활동</p>
        {items === null ? (
          <p className="mt-3 text-body-1 break-keep text-slate-700">구직활동 기록을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p>
        ) : (
          <>
            <h1 className="mt-1 text-[2rem] leading-[1.3] font-bold tracking-[-0.02em] text-slate-900">{items.length.toLocaleString("ko-KR")}번</h1>
            {items.length > 0 ? (
              <ul className="mt-6 divide-y divide-border border-y border-border">
                {items.map((r) => (
                  <li key={r.id} className="py-5">
                    <p className="text-body-1 font-semibold break-keep text-slate-900">{r.title}</p>
                    {r.detail && <p className="mt-1 line-clamp-2 text-body-2 break-keep text-slate-700">{r.detail}</p>}
                    <p className="mt-1 text-body-2 text-slate-600">{r.when}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-6 border-y border-border py-5 text-body-2 break-keep text-slate-600">
                지난 7일 동안 한 구직활동이 아직 없어요. 공고를 찜하거나 지원하면 여기에 쌓여요.
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
