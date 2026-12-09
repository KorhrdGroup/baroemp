import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/*
  앱 일자리 목록(app-jobs-screen.tsx)을 불러오는 동안의 자리 잡기. (site)/jobs/loading.tsx 가 웹 자리 잡기와 함께 그리고,
  앱 바탕(.ah-app, 레이아웃이 앱 요청일 때만 붙임) 안에서만 보인다 — loading 은 미리 만들어 두는 화면이라 요청 머리(앱인지)를 읽지 않고 CSS 로 가른다.
  같은 틀(머리 · 큰 카드 · 정렬 칸 · 공고 카드)이라 다 불러온 뒤 화면이 들썩이지 않는다.
*/
export function AppJobsLoading({ className }: { className?: string }) {
  return (
    // 바깥도 앱 바탕색(숨긴 웹 자리 잡기의 .page-gray 때문에 넓은 화면 양옆이 회색으로 보이지 않게, 12/9 리뷰)
    <div className={cn("min-h-dvh bg-baro-field", className)} aria-busy="true" aria-label="채용공고를 불러오는 중">
      <div className="mx-auto min-h-dvh max-w-xl bg-baro-field">
        <div className="-mt-[env(safe-area-inset-top)] pt-[env(safe-area-inset-top)]">
          <div className="flex h-16 items-center pl-5">
            <p className="text-title-2 font-bold tracking-[-0.02em] text-slate-900">일자리</p>
          </div>
        </div>
        <div className="px-5">
          <div className="rounded-card bg-white p-6">
            <Skeleton className="h-5 w-32 bg-slate-100" />
            <Skeleton className="mt-2 h-16 w-40 bg-slate-100" />
            <div className="mt-4 grid grid-cols-2 gap-2">
              <Skeleton className="h-12 rounded-xl bg-baro-field" />
              <Skeleton className="h-12 rounded-xl bg-baro-field" />
            </div>
          </div>
          <Skeleton className="mt-3 h-12 rounded-xl bg-slate-200/70" />
          <div className="space-y-4 pt-4 pb-8">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-72 rounded-card bg-white" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
