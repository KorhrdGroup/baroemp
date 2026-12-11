"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { joinBrokenLines, splitNumbers } from "@/lib/app-shell/support-format";

/**
 * 실 공공서비스 API의 본문은 안내문 전체(신청서류 목록까지)가 한 필드에 들어오는 경우가 많다.
 * 이 길이를 넘으면 접어두고 "더보기"로 펼치게 한다.
 */
const COLLAPSE_THRESHOLD = 400;

/** 숫자 조각("4~7회차", "1/2")만 굵게. 낱말은 그대로. */
function Emphasized({ text }: { text: string }) {
  return (
    <>
      {splitNumbers(text).map((part, i) =>
        i % 2 === 1 ? (
          <strong key={i} className="font-semibold text-slate-900">
            {part}
          </strong>
        ) : (
          part
        ),
      )}
    </>
  );
}

export function SupportLongText({
  text: rawText,
  className,
  tidy = false,
}: {
  text: string;
  className?: string;
  /**
   * 앱 상세(12/11): 쉼표에서 끊긴 줄을 잇고, 숫자를 굵게. 핵심(대상 · 내용 · 신청방법 · 서류)은 위 지원 요강 · 필요서류에 정리돼 있어
   * 사업 상세는 "더 알고 싶은 사람이 보는 원문"으로 내린다: 80자 넘으면 2줄만 보이고 [원문 전체 보기]로 펼친다.
   * 웹 상세는 그대로(400자 · 6줄).
   */
  tidy?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const text = tidy ? joinBrokenLines(rawText) : rawText;
  const collapsible = text.length > (tidy ? 80 : COLLAPSE_THRESHOLD);

  return (
    <div>
      {/*
        공공데이터 원문은 "○ 항목", "- 세부" 같은 기호를 글자로 담아 보낸다. 그대로 찍으면 원자료처럼 보여서
        줄마다 기호를 떼고 점 목록(세부는 한 단 들여쓰기)으로 그린다. 기호가 없는 줄은 그대로 문단이다.
      */}
      <div className={cn(className, collapsible && !expanded && (tidy ? "line-clamp-2" : "line-clamp-6"), tidy && "[&>span+span]:mt-2")}>
        {text.split("\n").map((raw, i) => {
          const line = raw.trim();
          if (!line) return <span key={i} className="block h-2" />;
          const top = line.match(/^[○●◦❍◯■□▶▷◆◇※*•·]\s*(.+)$/);
          const sub = top ? null : line.match(/^[-–‐]\s*(.+)$/);
          if (top || sub) {
            return (
              <span key={i} className={cn("block pl-[1em] -indent-[1em]", sub && "ml-[1em]")}>
                {sub ? "–" : "•"} {tidy ? <Emphasized text={(top || sub)![1]} /> : (top || sub)![1]}
              </span>
            );
          }
          return (
            <span key={i} className="block">
              {tidy ? <Emphasized text={line} /> : line}
            </span>
          );
        })}
      </div>
      {collapsible && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="relative tap-44 mt-2 cursor-pointer text-body-3 font-semibold text-atomic-blue-600"
        >
          {expanded ? "접기" : tidy ? "원문 전체 보기" : "더보기"}
        </button>
      )}
    </div>
  );
}
