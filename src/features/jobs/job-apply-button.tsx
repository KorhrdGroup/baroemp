"use client";

import { ExternalLink, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { getOrCreateAnonymousId } from "@/lib/anonymous/anonymous-id";
import { trackJobApplyClickAction } from "@/features/jobs/job-actions";
import { formatTelUrl } from "@/lib/utils/phone";
import { openExternalUrl } from "@/lib/app-shell/open-external";

/**
 * [지원하러 가기] 버튼. sourceUrl로 이동하기 전에 반드시 Activity Event를 기록한다.
 * sourceUrl이 없는(직접등록/Mock) 공고는 이동 없이 안내만 표시한다.
 */
export function JobApplyButton({
  jobId,
  sourceUrl,
  className,
}: {
  jobId: string;
  sourceUrl?: string;
  className?: string;
}) {
  const isPhone = Boolean(sourceUrl?.startsWith("tel:"));
  const tel = isPhone ? formatTelUrl(sourceUrl ?? "") : "";
  const handleClick = () => {
    // 기록은 기다리지 않고 보내 두고, 이동은 누른 그 순간에 바로 한다.
    // 기록을 기다린 뒤에 열면 아이폰 앱(WKWebView)·모바일 사파리가 "누른 동작"이 끝났다고 보고 새 창을 조용히 막는다
    // (앱에서 지원하러 가기가 무반응이던 원인).
    void trackJobApplyClickAction({ jobId, anonymousId: getOrCreateAnonymousId() }).catch(() => {});
    if (sourceUrl?.startsWith("tel:")) {
      // 사회복지시설 공고처럼 원문 주소가 없는 공고는 담당 전화로 잇는다.
      window.location.href = sourceUrl;
    } else if (sourceUrl) {
      openExternalUrl(sourceUrl);
    }
  };

  return (
    <Button
      type="button"
      size="lg"
      // 글이 길어도(전화번호) 버튼이 옆 찜하기 버튼을 화면 밖으로 밀지 않게 줄어들 수 있게 한다.
      className={cn("min-w-0", className ?? "w-full bg-brand-blue-400 hover:bg-brand-blue-600")}
      onClick={handleClick}
    >
      {isPhone ? <Phone className="size-4 shrink-0" /> : <ExternalLink className="size-4 shrink-0" />}
      {isPhone ? (
        // 좁은 화면(휴대폰)은 누르면 바로 전화가 걸리고 번호는 본문 안내에 있어 번호를 뺀다.
        // 넓은 화면(컴퓨터)은 전화가 안 걸리니 버튼에 번호를 같이 보여 준다.
        <span className="min-w-0 truncate">
          전화로 지원
          {tel && <span className="hidden sm:inline"> · {tel}</span>}
        </span>
      ) : (
        <span className="min-w-0 truncate">지원하러 가기</span>
      )}
    </Button>
  );
}
