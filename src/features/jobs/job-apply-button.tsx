"use client";

import { ExternalLink, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getOrCreateAnonymousId } from "@/lib/anonymous/anonymous-id";
import { trackJobApplyClickAction } from "@/features/jobs/job-actions";

/**
 * [지원하러 가기] 버튼. sourceUrl로 이동하기 전에 반드시 Activity Event를 기록한다.
 * sourceUrl이 없는(직접등록/Mock) 공고는 이동 없이 안내만 표시한다.
 */
/** "tel:0438380168" → "043-838-0168" (컴퓨터에서는 전화가 안 걸려 번호를 보여 준다). */
function formatTel(url: string): string {
  const d = url.replace(/\D/g, "");
  if (d.startsWith("02")) return d.replace(/^(02)(\d{3,4})(\d{4})$/, "$1-$2-$3");
  return d.replace(/^(\d{3})(\d{3,4})(\d{4})$/, "$1-$2-$3");
}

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
  const handleClick = async () => {
    await trackJobApplyClickAction({ jobId, anonymousId: getOrCreateAnonymousId() });
    if (sourceUrl?.startsWith("tel:")) {
      // 사회복지시설 공고처럼 원문 주소가 없는 공고는 담당 전화로 잇는다.
      window.location.href = sourceUrl;
    } else if (sourceUrl) {
      window.open(sourceUrl, "_blank", "noopener,noreferrer");
    }
  };

  return (
    <Button
      type="button"
      size="lg"
      className={className ?? "w-full bg-brand-blue-400 hover:bg-brand-blue-600"}
      onClick={() => void handleClick()}
    >
      {isPhone ? <Phone className="size-4" /> : <ExternalLink className="size-4" />}
      {isPhone ? `전화로 지원 문의 · ${formatTel(sourceUrl ?? "")}` : "지원하러 가기"}
    </Button>
  );
}
