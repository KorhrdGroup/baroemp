"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addMemberNoteAction } from "@/app/admin/users/[id]/actions";
import type { MemberNote } from "@/services/member-extras.service";

/** 회원 상세 "관리자 메모"(이사님 요청 12번). 위: 새 메모 칸, 아래: 남긴 메모(최근 순 · 쓴 사람 · 날짜). */
export function MemberNotes({ userId, notes, loadError }: { userId: string; notes: MemberNote[]; loadError?: string }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const submit = () => {
    setError(null);
    start(async () => {
      try {
        const r = await addMemberNoteAction(userId, body);
        if (!r.ok) return setError(r.error);
        setBody("");
        router.refresh();
      } catch {
        setError("저장하지 못했습니다. 관리자 계정으로 다시 로그인해 주세요.");
      }
    });
  };

  return (
    <div className="flex flex-col gap-3">
      {loadError ? (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-label-2 text-rose-700">{loadError}</p>
      ) : (
        <>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={2000}
            rows={3}
            placeholder="통화 내용 · 다음에 할 일 등을 남겨 두세요. 다른 관리자도 볼 수 있어요."
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-body-2 outline-none focus:border-brand-blue-400"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-label-2 text-slate-400">{body.trim().length}/2000</span>
            <button
              type="button"
              onClick={submit}
              disabled={pending || !body.trim()}
              className="h-9 rounded-lg bg-brand-blue-400 px-4 text-label-1 font-semibold text-white hover:bg-brand-blue-600 disabled:opacity-50"
            >
              {pending ? "저장 중..." : "메모 남기기"}
            </button>
          </div>
          {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-label-2 text-rose-700">{error}</p>}
          {notes.length === 0 ? (
            <p className="text-label-2 text-slate-400">아직 남긴 메모가 없어요.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-slate-100">
              {notes.map((n) => (
                <li key={n.id} className="flex flex-col gap-1 py-2.5">
                  <span className="text-label-2 text-slate-500">
                    {n.authorName || "관리자"} ·{" "}
                    {new Date(n.createdAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "short", timeStyle: "short" })}
                  </span>
                  <p className="whitespace-pre-wrap text-body-2 text-slate-800">{n.body}</p>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
