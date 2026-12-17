"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { DEADLINE_DAYS_BEFORE, PROGRESS_DAYS_AFTER, type JobNoticeKind } from "@/lib/notices/kakao-notice-rules";
import type { JobNoticeState } from "@/services/kakao-notice.service";
import { setJobNoticeAction } from "./job-notice-actions";

/*
  공고 상세 "카카오톡으로 받기"(알림톡 UP_0022 · UP_0032, 12-17). 웹 · 앱 공통.
  카카오 승인 조건이 "회원이 신청한 경우에만, 신청 1건에 1번"이라 기본은 꺼짐이고, 한 번 보낸 알림은 다시 켤 수 없다.
*/
const ROWS: Record<JobNoticeKind, { title: string; desc: string; sent: string }> = {
  deadline: { title: "마감 전에 알려 받기", desc: `마감 ${DEADLINE_DAYS_BEFORE}일 전부터 한 번 보내 드려요.`, sent: "마감 알림을 보내 드렸어요." },
  progress: { title: "지원 진행 상황 알림 받기", desc: `${PROGRESS_DAYS_AFTER}일 뒤에 면접 · 합격 소식이 있는지 한 번 여쭤봐요.`, sent: "진행 상황 알림을 보내 드렸어요." },
};

export function JobNoticeCard({
  jobId,
  state,
  applied,
  verifyHref,
  className,
}: {
  jobId: string;
  state: JobNoticeState | null;
  /** 이 공고에 지원을 표시했는지(표시한 공고만 진행 상황 알림을 신청할 수 있다) */
  applied: boolean;
  /** 인증한 번호가 없을 때 보낼 인증 화면. 없으면(웹은 인증 화면이 없다) 카드를 그리지 않는다 */
  verifyHref: string | null;
  className?: string;
}) {
  if (!state || (!state.phoneTail && !verifyHref)) return null;
  const rows: { kind: JobNoticeKind; value: "on" | "sent" | "off" }[] = [];
  if (state.deadline) rows.push({ kind: "deadline", value: state.deadline });
  if (applied) rows.push({ kind: "progress", value: state.progress });
  if (rows.length === 0) return null;
  return (
    <section className={cn("rounded-card bg-white p-6", className)}>
      <h2 className="text-title-3 font-semibold text-slate-900">카카오톡으로 받기</h2>
      {state.phoneTail ? (
        <>
          <p className="mt-1 text-body-3 break-keep text-slate-600">끝자리 {state.phoneTail} 번호로 보내요. 카카오톡이 안 되면 문자로 가요. 받은 알림의 버튼은 바로취업 앱에서 열려요.</p>
          <ul className="mt-2 divide-y divide-slate-100">
            {rows.map((r) => (
              <NoticeRow key={r.kind} jobId={jobId} kind={r.kind} value={r.value} />
            ))}
          </ul>
        </>
      ) : (
        <>
          <p className="mt-1 text-body-2 break-keep text-slate-700">휴대폰을 인증하면 이 공고 소식을 카카오톡으로 받을 수 있어요.</p>
          <Link href={verifyHref ?? "/mypage"} className="mt-3 flex h-12 items-center justify-center rounded-xl border border-slate-300 text-body-2 font-semibold text-slate-800">
            휴대폰 인증하러 가기
          </Link>
        </>
      )}
    </section>
  );
}

function NoticeRow({ jobId, kind, value }: { jobId: string; kind: JobNoticeKind; value: "on" | "sent" | "off" }) {
  const [on, setOn] = useState(value === "on");
  // 서버 값이 바뀌면 맞춘다(줄을 새로 그리지 않아 누른 자리를 잃지 않는다)
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setOn(value === "on");
  }
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const text = ROWS[kind];

  if (value === "sent") return <li className="py-3.5 text-body-2 break-keep text-slate-600">{text.sent}</li>;

  const toggle = () => {
    if (pending) return;
    const next = !on;
    setOn(next);
    setError(null);
    start(async () => {
      try {
        const r = await setJobNoticeAction({ jobId, kind, on: next });
        if (r.ok) return;
        setOn(!next);
        setError(r.error);
      } catch {
        setOn(!next);
        setError("저장하지 못했어요. 잠시 뒤 다시 눌러 주세요.");
      }
    });
  };

  return (
    <li className="py-2">
      <button type="button" role="switch" aria-checked={on} aria-busy={pending} onClick={toggle} className="flex min-h-13 w-full items-center gap-3 text-left">
        <span className="min-w-0 flex-1">
          <span className="block text-body-1 font-medium break-keep text-slate-900">{text.title}</span>
          <span className="block text-body-3 break-keep text-slate-600">{text.desc}</span>
        </span>
        <span aria-hidden className={cn("relative inline-flex h-7 w-12 shrink-0 rounded-full transition-colors", on ? "bg-baro-blue" : "bg-slate-300")}>
          <span className={cn("absolute top-0.5 size-6 rounded-full bg-white shadow transition-transform", on ? "translate-x-5.5" : "translate-x-0.5")} />
        </span>
      </button>
      {error && (
        <p role="alert" className="pb-1 text-body-3 break-keep text-rose-700">
          {error}
        </p>
      )}
    </li>
  );
}
