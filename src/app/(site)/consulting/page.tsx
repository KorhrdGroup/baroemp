import type { Metadata } from "next";
import { BadgeCheck } from "lucide-react";
import { PageHead } from "@/components/layout/page-head";
import { ConsultingRequestForm } from "@/features/consulting/consulting-request-form";
import { getCurrentUser } from "@/lib/auth/session";
import { getProfileRepository } from "@/lib/repositories/profile-repository";
import { formatPhoneInput } from "@/lib/utils/phone";
import { isAppRequest } from "@/lib/app-shell/is-app";
import { AppConsulting } from "@/features/app-ui/app-consulting";

export const metadata: Metadata = {
  title: "1:1 취업컨설팅 | 한평생 바로취업",
  // 메뉴에서 숨긴 공개 전 화면이라 검색에 넣지 않는다. 메뉴에 열 때 이 줄을 지우고 사이트맵(src/app/sitemap.ts)에 넣는다.
  robots: { index: false },
};

export default async function ConsultingPage({ searchParams }: { searchParams: Promise<{ about?: string | string[] }> }) {
  // 로그인한 회원은 이름 · 연락처를 미리 채워 둔다. 비회원은 빈 칸 그대로.
  const user = await getCurrentUser();
  const profile = user ? await getProfileRepository().findById(user.id) : null;

  // 앱(웹뷰)은 확정안 상담 신청(features/app-ui/app-consulting.tsx). 신청은 아래 웹 폼과 같은 서버 액션. 웹 · 모바일웹은 아래 그대로
  if (await isAppRequest()) {
    // ?about=자격이름: 직업진단 결과 "준비하러 가기"에서 온 것. 칩 · 내용을 미리 채운다
    const about = (await searchParams).about;
    return (
      <AppConsulting
        defaultName={profile?.name ?? ""}
        defaultPhone={profile?.phone ?? ""}
        about={typeof about === "string" ? about : undefined}
        signedIn={Boolean(user)}
      />
    );
  }

  return (
    // /draft3 색 구성 (globals.css .draft3-theme): 흰 머리 아래 회색 바탕에 흰 신청 카드.
    // page-fill: 내용이 짧아도 회색 바탕이 푸터까지 이어지게 남은 높이를 채운다(찜한 목록 · 희망 조건 화면과 같은 틀).
    <div className="draft3-theme page-fill flex flex-1 flex-col">
      {/*
       * 다른 세부 화면과 같은 흰 바탕 화면 머리를 쓴다.
       * 무료라는 점은 진한 띠 대신 제목 옆 "무료 상담" 표시와 폼 안 안내문으로 알린다(12/8 유료 → 무료, 웹 · 앱 같게).
       */}
      <PageHead icon="consulting"
        crumbs={[{ label: "취업 상담" }]}
        title="1:1 취업컨설팅"
        description="전문가와 함께 직업·자격·채용·지원금을 연결하는 맞춤 상담을 받아보세요."
      >
        <p className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full bg-baro-blue-50 px-3 py-1.5 text-body-3 font-semibold text-baro-navy sm:self-auto">
          <BadgeCheck className="size-4" />
          무료 상담
        </p>
      </PageHead>

      {/* 폼은 한 줄이 너무 길어지지 않게 3xl 로 좁혀 둔다. */}
      <div className="flex-1 bg-baro-page">
        <div className="mx-auto max-w-7xl px-4.5 pt-10 pb-16 sm:pb-20 lg:px-8">
          <div className="mx-auto max-w-3xl">
            <ConsultingRequestForm defaultName={profile?.name ?? ""} defaultPhone={formatPhoneInput(profile?.phone ?? "")} />
          </div>
        </div>
      </div>
    </div>
  );
}
