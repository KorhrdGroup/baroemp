"use client";

import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getOrCreateAnonymousId } from "@/lib/anonymous/anonymous-id";
import { trackSupportApplyClickAction } from "@/features/support/support-actions";
import { openExternalUrl } from "@/lib/app-shell/open-external";

/** [공식 신청페이지 보기] 버튼. sourceUrl로 이동하기 전에 반드시 Activity Event를 기록한다. */
export function SupportApplyButton({
  supportProgramId,
  sourceUrl,
  className,
}: {
  supportProgramId: string;
  sourceUrl?: string;
  className?: string;
}) {
  const handleClick = () => {
    // 기록은 기다리지 않고 보내 두고, 이동은 누른 그 순간에 바로 한다.
    // 기록을 기다린 뒤에 열면 아이폰 앱(WKWebView)·모바일 사파리가 새 창을 조용히 막는다.
    void trackSupportApplyClickAction({ supportProgramId, anonymousId: getOrCreateAnonymousId() }).catch(() => {});
    if (sourceUrl) {
      openExternalUrl(sourceUrl);
    }
  };

  return (
    <Button
      type="button"
      size="lg"
      className={className ?? "h-12 w-full bg-atomic-blue-600 font-semibold"}
      onClick={handleClick}
    >
      <ExternalLink className="size-4" />
      공식 신청페이지 보기
    </Button>
  );
}
