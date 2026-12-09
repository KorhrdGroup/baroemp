import { SiteFooter } from "@/components/layout/site-footer";
import { SiteBottomTabs } from "@/components/layout/site-bottom-tabs";
import { SessionSync } from "@/features/auth/session-sync";
import { AppTopBar } from "@/features/app-ui/app-top-bar";
import { UiEventTracker } from "@/features/activity/ui-event-tracker";
import { EmployerHeader } from "@/features/employer/employer-header";
import { getCurrentUser } from "@/lib/auth/session";
import { isAppRequest } from "@/lib/app-shell/is-app";
import { cn } from "@/lib/utils";

/**
 * 사장님 전용 공간(/employer 아래). 주소가 곧 모드다 - 이 안에 있으면 사장님 화면, 나가면 구직자 화면.
 * 웹은 구직자 머리글 · 아래 탭 대신 사장님 머리글(내 공고 · 새 공고 · 구직자 화면으로)을 둔다.
 * 앱은 아직 사장님 모드가 없어 지금처럼 앱 위쪽 줄 · 아래 탭을 그대로 둔다(앱 마이의 사장님 배너로 들어온다).
 */
export default async function EmployerLayout({ children }: { children: React.ReactNode }) {
  const [user, inApp] = await Promise.all([getCurrentUser(), isAppRequest()]);
  return (
    <div className={cn("draft-cool-grey flex min-h-screen flex-col bg-white", inApp && "ah-app")}>
      {inApp ? <AppTopBar signedIn={Boolean(user)} /> : <EmployerHeader signedIn={Boolean(user)} />}
      <SessionSync serverHasUser={Boolean(user)} />
      <main className="flex-1 has-[.page-gray]:bg-baro-page has-[>.page-fill]:flex has-[>.page-fill]:flex-col">{children}</main>
      {inApp ? <SiteBottomTabs app /> : <SiteFooter />}
      <UiEventTracker />
    </div>
  );
}
