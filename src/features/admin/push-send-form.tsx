"use client";

import { useState, useTransition } from "react";
import { Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { sendAdminPushAction, type PushTarget } from "./push-actions";

const TARGETS: { value: PushTarget; label: string; hint: string }[] = [
  { value: "me", label: "내 기기", hint: "지금 로그인한 관리자 계정으로 앱에 로그인해 둔 기기. 시험할 때." },
  { value: "member", label: "특정 회원", hint: "이메일 또는 휴대폰 번호로 찾은 회원의 기기." },
  { value: "all", label: "전체 기기", hint: "앱을 설치하고 알림을 허용한 모든 기기. 공지용." },
];

export function PushSendForm({ configured, totalDevices }: { configured: boolean; totalDevices: number }) {
  const [target, setTarget] = useState<PushTarget>("me");
  const [member, setMember] = useState("");
  const [title, setTitle] = useState("한평생 바로취업");
  const [body, setBody] = useState("");
  const [url, setUrl] = useState("/");
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, start] = useTransition();

  const send = () => {
    // 전체 발송은 되돌릴 수 없어 한 번 더 묻는다.
    if (target === "all" && !window.confirm(`앱 알림을 허용한 기기 ${totalDevices}대 전체에 보냅니다. 보낼까요?`)) return;
    setResult(null);
    start(async () => setResult(await sendAdminPushAction({ target, title, body, url, member })));
  };

  return (
    <div className="rounded-xl bg-white p-5 ring-1 ring-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-label-1 font-semibold text-slate-900">앱 푸시 보내기</p>
        <span
          className={cn(
            "rounded-full px-2 py-0.5 text-[11px] font-semibold",
            configured ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700",
          )}
        >
          {configured ? "Firebase 연결됨" : "FIREBASE_SERVICE_ACCOUNT 미설정"}
        </span>
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-3">
        {TARGETS.map((t) => (
          <button
            key={t.value}
            type="button"
            onClick={() => setTarget(t.value)}
            className={cn(
              "rounded-lg p-3 text-left ring-1 transition-colors",
              target === t.value ? "bg-brand-blue-50 ring-brand-blue-400" : "bg-white ring-slate-200 hover:bg-slate-50",
            )}
          >
            <p className="text-label-1 font-semibold text-slate-900">{t.label}</p>
            <p className="mt-0.5 text-label-2 text-slate-500">{t.hint}</p>
          </button>
        ))}
      </div>

      <div className="mt-4 space-y-3">
        {target === "member" && (
          <label className="block">
            <span className="text-label-2 font-semibold text-slate-600">회원 이메일 또는 휴대폰 번호</span>
            <Input className="mt-1 h-10 bg-white" value={member} onChange={(e) => setMember(e.target.value)} placeholder="hong@example.com 또는 010-1234-5678" />
          </label>
        )}
        <label className="block">
          <span className="text-label-2 font-semibold text-slate-600">제목 (60자)</span>
          <Input className="mt-1 h-10 bg-white" value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="block">
          <span className="text-label-2 font-semibold text-slate-600">내용 (200자)</span>
          <textarea
            className="mt-1 min-h-20 w-full rounded-md border border-input bg-white px-3 py-2 text-body-3"
            value={body}
            maxLength={200}
            onChange={(e) => setBody(e.target.value)}
            placeholder="예: 오늘 새로 올라온 서울 요양보호사 공고 12건을 확인해 보세요."
          />
        </label>
        <label className="block">
          <span className="text-label-2 font-semibold text-slate-600">누르면 열 화면 (사이트 안 경로)</span>
          <Input className="mt-1 h-10 bg-white" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="/jobs" />
          <span className="mt-1 block text-label-2 text-slate-400">예: / (홈), /jobs (일자리), /support (지원금), /jobs/공고번호</span>
        </label>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button
          className="h-10 bg-brand-blue-600 hover:bg-brand-blue-700"
          disabled={pending || !configured || !title.trim() || !body.trim() || (target === "member" && !member.trim())}
          onClick={send}
        >
          {pending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          보내기
        </Button>
        {result && (
          <span className={cn("text-label-1 font-semibold", result.ok ? "text-emerald-700" : "text-rose-600")}>{result.message}</span>
        )}
      </div>
    </div>
  );
}
