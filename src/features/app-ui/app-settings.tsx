import Link from "next/link";
import { Ban, FileText, KeyRound, ShieldCheck } from "lucide-react";
import { MyLinkRow } from "./app-my-row";
import { AppScreenHeader } from "./app-screen-header";
import { AppVersionRow, LocationSection } from "./app-settings-parts";
import { AppAiConsentRow } from "@/features/ai-consent/ai-consent-setting";

/*
  앱 설정(확정안 my.tsx Settings, 12/8 3차). (site)/mypage/settings/page.tsx 가 앱 요청일 때만 그린다. 앱 마이 머리 톱니에서 온다.
  확정안대로 마이와 겹치는 것(알림 · 글자 크기 · 내 정보 · 고객센터 · 로그아웃)은 두지 않는다:
  위치(기기 위치 권한 · 위치기반서비스 이용 동의) · 계정(로그인 방식 · 휴대폰 인증 · AI 기능 사용 동의) · 약관 · 정보(이용약관 · 개인정보처리방침 · 앱 버전) · 회원 탈퇴.
  AI 기능 사용 동의(12/10, 애플 심사 5.1.2(i))는 확정안에 없던 줄 — 동의 상태와 철회.
  차단한 사장님(12/10, 애플 심사 1.2)도 확정안에 없던 줄 — /mypage/blocked 로 간다.
*/

const HEAD = "px-5 pt-5 pb-1 text-title-3 font-semibold text-slate-900";

export function AppSettings({
  loginMethod,
  verified,
  verifyHref,
  aiConsentAt,
  locationConsentOn,
}: {
  /** "카카오" · "네이버" · "Apple" · "이메일" */
  loginMethod: string;
  /** 휴대폰 문자 인증(교육포인트 인증)을 마쳤는지. 못 읽었으면 undefined(값 없이 줄만) */
  verified: boolean | undefined;
  /** 인증 전일 때 가는 곳(인증 카드가 있는 내 교육포인트, 포인트를 꺼 두었으면 내 정보) */
  verifyHref: string;
  /** 외부 AI 전송 동의 시각(없으면 미동의) */
  aiConsentAt: string | null;
  /** 위치기반서비스 이용약관 동의(0121 location_consent_at). 첫 그림용 — 바뀌면 동의 호스트를 따라간다 */
  locationConsentOn: boolean;
}) {
  return (
    <div className="mx-auto min-h-dvh max-w-xl bg-baro-field">
      <AppScreenHeader label="마이" />
      <div className="space-y-4 px-5 pb-10">
        <h1 className="px-1 text-title-1 font-bold tracking-[-0.02em] text-slate-900">설정</h1>

        <LocationSection headClass={HEAD} consentOn={locationConsentOn} />

        <section className="rounded-card bg-white">
          <h2 className={HEAD}>계정</h2>
          <ul className="divide-y divide-slate-100 pb-1">
            <li className="flex min-h-16 items-center gap-4 px-5 py-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-baro-field text-slate-700">
                <KeyRound className="size-5" aria-hidden />
              </span>
              <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3">
                <span className="text-body-1 font-semibold whitespace-nowrap text-slate-900">로그인 방식</span>
                <span className="text-body-2 whitespace-nowrap text-slate-600">{loginMethod}</span>
              </span>
            </li>
            <MyLinkRow
              href={verified === false ? verifyHref : "/mypage/account"}
              icon={ShieldCheck}
              title="휴대폰 인증"
              value={verified === undefined ? undefined : verified ? "인증 완료" : "인증하기"}
            />
            <AppAiConsentRow initialConsentAt={aiConsentAt} />
            {/* 구직자의 사장님 차단 관리(설계 4-2 · 정책 14, 12/10) */}
            <MyLinkRow href="/mypage/blocked" icon={Ban} title="차단한 사장님" />
          </ul>
        </section>

        <section className="rounded-card bg-white">
          <h2 className={HEAD}>약관 · 정보</h2>
          <ul className="divide-y divide-slate-100 pb-1">
            <MyLinkRow href="/terms" icon={FileText} title="이용약관" />
            <MyLinkRow href="/privacy" icon={ShieldCheck} title="개인정보처리방침" />
            <MyLinkRow href="/location-terms" icon={FileText} title="위치기반서비스 이용약관" />
            <AppVersionRow />
          </ul>
        </section>

        <Link
          href="/mypage/account?withdraw=1"
          className="mx-auto flex h-11 w-fit items-center px-3 text-body-2 font-medium text-slate-500 underline underline-offset-4"
        >
          회원 탈퇴
        </Link>
      </div>
    </div>
  );
}
