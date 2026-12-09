import type { Metadata } from "next";
import { connection } from "next/server";
import { Clock } from "lucide-react";
import { StatusScreen } from "@/components/common/status-screen";
import { getCoverLetterRepository, getProfileRepository, getResumeRepository } from "@/lib/repositories";
import { getResumeDetail } from "@/services/resume.service";
import { getCoverLetterDetail } from "@/services/cover-letter.service";
import { ownsPrintTarget, verifyPrintToken } from "@/lib/print-link/print-token";
import { getPrintLinkKey } from "@/lib/print-link/print-link-key";
import { ResumePreview } from "@/features/resume/resume-preview";
import { CoverLetterPreview } from "@/features/cover-letter/cover-letter-preview";
import { PrintScreen } from "@/features/print-link/print-screen";

/*
  앱 "PDF로 저장"(옛 앱 빌드)이 휴대폰 기본 브라우저로 여는 인쇄 화면. 앱이 createPrintLinkAction 으로 받은 10분짜리 주소다.
  - 브라우저에는 앱의 로그인 쿠키가 없어 로그인을 묻지 않는다. 대신 주소의 토큰(서명 · 만료 · 그 회원의 문서인지)을 확인한 뒤에만 그린다.
  - (site) 레이아웃 밖이라 머리글 · 아래 탭 · 화면 기록(/api/track)이 없다. 문서는 웹 "PDF로 저장"의 인쇄 전용 사본과 같은
    ResumePreview · CoverLetterPreview 라 PDF 결과가 웹과 같다.
  - 검색에 잡히지 않게(noindex), 저장되지 않게(요청마다 새로 그림 — 동적 화면은 Cache-Control: no-store),
    토큰 주소가 다른 곳(글꼴 CDN 등)으로 새지 않게(referrer 없음) 둔다.
  - 내보내기 기록은 주소를 만들 때(앱에서 누른 때) 남긴다 — 여기서 남기면 새로고침마다 쌓인다.
*/

export const metadata: Metadata = {
  title: "PDF로 저장 | 한평생 바로취업",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  referrer: "no-referrer",
};

export default async function PrintPage({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  const doc = await loadPrintDocument(token);

  if (!doc) {
    return (
      <StatusScreen icon={Clock} title="링크가 지났어요" description={["앱에서 다시 눌러 주세요."]}>
        {null}
      </StatusScreen>
    );
  }

  return (
    <PrintScreen title={doc.title}>
      {doc.kind === "resume" ? <ResumePreview detail={doc.detail} /> : <CoverLetterPreview detail={doc.detail} applicantName={doc.applicantName} />}
    </PrintScreen>
  );
}

type PrintDocument =
  | { kind: "resume"; title: string; detail: NonNullable<Awaited<ReturnType<typeof getResumeDetail>>> }
  | { kind: "cover-letter"; title: string; detail: NonNullable<Awaited<ReturnType<typeof getCoverLetterDetail>>>; applicantName?: string };

/** 토큰 확인 → 서버 키로 문서 읽기 → 그 회원 것인지 확인. 하나라도 어긋나면 null(같은 "링크가 지났어요") */
async function loadPrintDocument(token: string): Promise<PrintDocument | null> {
  const key = getPrintLinkKey();
  if (!key) return null;
  const check = verifyPrintToken(token, key);
  if (!check.ok) return null;
  const p = check.payload;

  try {
    if (p.kind === "resume") {
      const resume = await getResumeRepository().findById(p.id);
      if (!ownsPrintTarget(p, resume)) return null;
      const detail = await getResumeDetail(p.id);
      if (!detail) return null;
      return { kind: "resume", title: detail.resume.title?.trim() || "이력서", detail };
    }

    const letter = await getCoverLetterRepository().findById(p.id);
    if (!ownsPrintTarget(p, letter)) return null;
    const [detail, linkedResume, profile] = await Promise.all([
      getCoverLetterDetail(p.id),
      letter!.resumeId ? getResumeRepository().findById(letter!.resumeId) : Promise.resolve(null),
      getProfileRepository().findById(p.userId),
    ]);
    if (!detail) return null;
    // 웹 자기소개서 편집(cover-letter/[id]/edit)과 같은 이름: 연결된 본인 이력서의 이름 → 회원 이름
    const ownResume = linkedResume?.userId === p.userId ? linkedResume : null;
    const applicantName = ownResume?.name?.trim() || profile?.name?.trim() || undefined;
    return { kind: "cover-letter", title: detail.coverLetter.title?.trim() || "자기소개서", detail, applicantName };
  } catch (err) {
    console.error("[print-link] 인쇄 화면 문서를 읽지 못함", err);
    return null;
  }
}
