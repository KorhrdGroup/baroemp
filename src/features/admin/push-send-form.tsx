"use client";

import { useState, useTransition } from "react";
import { cn } from "@/lib/utils";
import { sendAdminPushAction, type PushKind, type PushTarget } from "./push-actions";
import { decorateAdPush } from "@/lib/push/ad-push-rules";

/*
  관리자 > 앱 푸시. 2026-12-03 디자인 시안(AppPush · 정석형) 기준.
  왼쪽: 누구에게 → 제목 → 내용 → 누르면 열 화면 → 보내기. 오른쪽: 잠금화면 미리보기.
  실제 발송 · 검사는 서버 액션(push-actions)이 한다. 화면은 보내기 전 확인과 결과 문구만.
*/

export interface PushDeviceStats {
  total: number;
  ios: number;
  android: number;
  members: number;
  /** 지금 로그인한 관리자 계정으로 등록된 기기 수 */
  mine: number;
  /** 기기 수 조회가 실패했는지(이때 숫자는 0 으로 보이지만 실제와 다를 수 있다) */
  failed: boolean;
}

const TARGETS: { id: PushTarget; label: string; sub: string }[] = [
  { id: "me", label: "내 기기", sub: "테스트할 때" },
  { id: "member", label: "특정 회원", sub: "이메일·번호로 찾기" },
  { id: "all", label: "전체 기기", sub: "공지할 때" },
];

const LINKS = [
  { label: "홈", path: "/" },
  { label: "일자리", path: "/jobs" },
  { label: "지원금", path: "/benefits" },
  { label: "상담", path: "/consulting" },
];

const inputBase =
  "w-full rounded-xl border-[1.5px] border-[#EDEEF0] bg-white px-4 outline-none transition focus:border-[#2563EB]";

export function PushSendForm({
  configured,
  stats,
  dateLabel,
}: {
  configured: boolean;
  stats: PushDeviceStats;
  /** 미리보기 잠금화면의 날짜(서버 기준, 예: "12월 3일 목요일") */
  dateLabel: string;
}) {
  const [target, setTarget] = useState<PushTarget>("me");
  const [kind, setKind] = useState<PushKind>("notice");
  const [member, setMember] = useState("");
  const [title, setTitle] = useState("한평생 바로취업");
  const [body, setBody] = useState("");
  const [link, setLink] = useState("/");
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, start] = useTransition();
  // 미리보기도 실제로 나가는 모양 그대로(광고면 "(광고)" · 수신 거부 줄까지)
  const shownTitle = title || "제목";
  const shownBody = body || "내용을 입력하면 여기에 보여요";
  const preview = kind === "ad" ? decorateAdPush(shownTitle, shownBody) : { title: shownTitle, body: shownBody };

  const countOf = (t: PushTarget) => (t === "me" ? `${stats.mine}대` : t === "all" ? `${stats.total.toLocaleString("ko-KR")}대` : "검색");
  const who = target === "me" ? "내 기기에" : target === "all" ? `전체 ${stats.total.toLocaleString("ko-KR")}대에` : "찾은 회원에게";
  // 전체 발송은 기기 수를 제대로 셌고 1대 이상일 때만 — 확인창 숫자와 실제 발송 대수가 어긋나지 않게.
  const allBlocked = target === "all" && (stats.failed || stats.total === 0);
  const ready =
    configured && !!title.trim() && !!body.trim() && (target !== "member" || !!member.trim()) && !allBlocked;
  const sendLabel = !configured
    ? "Firebase 가 연결돼야 보낼 수 있어요"
    : allBlocked
      ? stats.failed
        ? "기기 수를 불러오지 못해 전체 발송을 막았어요"
        : "알림을 허용한 기기가 아직 없어요"
      : !title.trim() || !body.trim()
        ? "제목과 내용을 채워주세요"
        : target === "member" && !member.trim()
          ? "받을 회원을 찾아주세요"
          : `${who} 보내기`;

  const send = () => {
    if (!ready || pending) return;
    // 전체 발송은 되돌릴 수 없어 한 번 더 묻는다.
    if (
      target === "all" &&
      !window.confirm(
        kind === "ad"
          ? `광고 알림은 마케팅 수신에 동의한 회원의 기기에만 갑니다(제목에 "(광고)"가 붙어요). 보낼까요?`
          : `앱 알림을 허용한 기기 ${stats.total.toLocaleString("ko-KR")}대 전체에 공지를 보냅니다. 광고 · 홍보 내용이면 "광고"를 골라 주세요. 보낼까요?`,
      )
    )
      return;
    setResult(null);
    start(async () => setResult(await sendAdminPushAction({ target, kind, title, body, url: link, member })));
  };

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <section className="flex flex-col gap-6 rounded-[20px] border border-[#ECEEF1] bg-white p-7">
        <div className="flex flex-col gap-2.5">
          <span className="text-[13px] font-semibold text-[#6B7684]">누구에게</span>
          <div className="grid grid-cols-1 gap-1 rounded-[14px] bg-[#F2F3F5] p-1 sm:grid-cols-3">
            {TARGETS.map((t) => {
              const on = target === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    setTarget(t.id);
                    setResult(null);
                  }}
                  className={cn(
                    "flex items-center justify-between gap-2 rounded-[10px] px-3.5 py-3 text-left transition focus-visible:outline-2 focus-visible:outline-[#2563EB]",
                    on && "bg-white shadow-sm",
                  )}
                >
                  <span className="flex flex-col gap-0.5">
                    <span className={cn("text-[15px] font-bold", on ? "text-[#191F28]" : "text-[#6B7684]")}>{t.label}</span>
                    <span className="text-xs text-[#8B95A1]">{t.sub}</span>
                  </span>
                  <span className={cn("text-[13px] font-bold tabular-nums", on ? "text-[#2563EB]" : "text-[#191F28]")}>{countOf(t.id)}</span>
                </button>
              );
            })}
          </div>
          {target === "me" && stats.mine === 0 && (
            <p className="text-xs text-[#C76A06]">
              이 관리자 계정으로 로그인한 앱 기기가 없어요. 휴대폰 앱에서 이 계정으로 로그인하고 알림을 허용해 주세요.
            </p>
          )}
          {target === "member" && (
            <input
              value={member}
              onChange={(e) => setMember(e.target.value)}
              placeholder="이메일 또는 휴대폰 번호로 회원 찾기 (예: hong@example.com · 010-1234-5678)"
              aria-label="받을 회원 이메일 또는 휴대폰 번호"
              className="h-12 rounded-xl bg-[#F5F6F8] px-4 text-[15px] outline-none focus:ring-2 focus:ring-[#93B4F5]"
            />
          )}
        </div>

        <div className="flex flex-col gap-2.5">
          <span className="text-[13px] font-semibold text-[#6B7684]">어떤 알림인가요</span>
          <div className="grid grid-cols-2 gap-1 rounded-[14px] bg-[#F2F3F5] p-1">
            {(
              [
                { id: "notice", label: "공지 · 안내", sub: "서비스 소식 · 점검 · 새 기능" },
                { id: "ad", label: "광고 · 홍보", sub: "마케팅 동의한 회원에게만" },
              ] as const
            ).map((k) => {
              const on = kind === k.id;
              return (
                <button
                  key={k.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    setKind(k.id);
                    setResult(null);
                  }}
                  className={cn(
                    "flex flex-col gap-0.5 rounded-[10px] px-3.5 py-3 text-left transition focus-visible:outline-2 focus-visible:outline-[#2563EB]",
                    on && "bg-white shadow-sm",
                  )}
                >
                  <span className={cn("text-[15px] font-bold", on ? "text-[#191F28]" : "text-[#6B7684]")}>{k.label}</span>
                  <span className="text-xs text-[#8B95A1]">{k.sub}</span>
                </button>
              );
            })}
          </div>
          <p className="text-xs leading-relaxed text-[#8B95A1]">
            {kind === "ad"
              ? `제목 앞에 "(광고)", 내용 끝에 수신 거부 방법이 붙어요. 밤 9시 ~ 아침 8시에는 보낼 수 없어요. 이벤트 · 강의 · 할인 홍보는 꼭 광고로 보내 주세요(애플 심사 · 정보통신망법).`
              : "새 공고 · 할인 · 이벤트를 알리는 내용은 공지가 아니라 광고예요. 광고를 공지로 보내면 앱 심사에서 반려될 수 있어요."}
          </p>
        </div>

        <label className="flex flex-col gap-2.5">
          <span className="flex justify-between text-[13px] font-semibold text-[#6B7684]">
            제목<span aria-hidden className="font-medium text-[#B0B8C1] tabular-nums">{title.length}/60</span>
          </span>
          <input
            value={title}
            maxLength={60}
            onChange={(e) => setTitle(e.target.value)}
            className={cn(inputBase, "h-[52px] text-base font-semibold")}
          />
        </label>

        <label className="flex flex-col gap-2.5">
          <span className="flex justify-between text-[13px] font-semibold text-[#6B7684]">
            내용<span aria-hidden className="font-medium text-[#B0B8C1] tabular-nums">{body.length}/200</span>
          </span>
          <textarea
            value={body}
            maxLength={200}
            onChange={(e) => setBody(e.target.value)}
            placeholder="예: 오늘 새로 올라온 서울 요양보호사 공고를 확인해 보세요."
            className={cn(inputBase, "h-[110px] resize-none py-3.5 text-[15px] leading-relaxed")}
          />
        </label>

        <div className="flex flex-col gap-2.5">
          <span className="text-[13px] font-semibold text-[#6B7684]">누르면 열 화면</span>
          <div className="flex flex-wrap items-center gap-2">
            {LINKS.map((l) => (
              <button
                key={l.path}
                type="button"
                aria-pressed={link === l.path}
                onClick={() => setLink(l.path)}
                className={cn(
                  "rounded-full px-3.5 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]",
                  link === l.path ? "bg-[#191F28] text-white" : "bg-[#F2F3F5] text-[#4E5968] hover:bg-[#E8EAED]",
                )}
              >
                {l.label}
              </button>
            ))}
            <input
              value={link}
              onChange={(e) => setLink(e.target.value)}
              aria-label="누르면 열 화면 경로"
              placeholder="/jobs/공고번호"
              className="h-[38px] min-w-[160px] flex-1 rounded-full border-[1.5px] border-[#EDEEF0] px-3.5 font-mono text-sm text-[#4E5968] outline-none focus:border-[#2563EB]"
            />
          </div>
          <span className="text-xs text-[#8B95A1]">/ 로 시작하는 사이트 안 경로만 돼요 (예: /jobs/공고번호)</span>
        </div>

        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={send}
            disabled={!ready || pending}
            className="h-14 rounded-[14px] bg-[#2563EB] text-[17px] font-bold text-white transition hover:bg-[#1D4ED8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] disabled:bg-[#B7C9FF]"
          >
            {pending ? "보내는 중…" : sendLabel}
          </button>
          {/* 알림 영역은 늘 두고 글자만 바꾼다(새로 생긴 영역은 화면낭독기가 못 읽는 경우가 있어서). */}
          <p
            role="status"
            className={cn(
              result && "rounded-xl px-4 py-3 text-sm font-semibold break-keep",
              result && (result.ok ? "bg-[#E7F8EF] text-[#0F7A45]" : "bg-[#FFF4F2] text-[#B42318]"),
            )}
          >
            {result?.message}
          </p>
        </div>
      </section>

      <aside className="flex flex-col items-center gap-3 lg:sticky lg:top-6">
        <div className="h-[580px] w-[290px] rounded-[46px] bg-[#16171A] p-[9px]">
          <div className="flex h-full flex-col items-center rounded-[38px] bg-gradient-to-b from-[#C8D5F0] to-[#E6E1F1] px-3 pt-14">
            <span className="text-sm font-semibold text-black/60">{dateLabel}</span>
            <span className="text-[68px] leading-none font-bold tracking-tight text-[#1E2230]">9:41</span>
            <div className="mt-7 flex w-full gap-2.5 rounded-[20px] bg-white/75 p-3 backdrop-blur-xl">
              {/* eslint-disable-next-line @next/next/no-img-element -- 미리보기용 작은 앱 아이콘 */}
              <img src="/apple-icon.png" alt="" className="size-9 flex-none rounded-[10px]" />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <div className="flex justify-between gap-2 text-[13px]">
                  <b className="truncate text-[#191A1C]">{preview.title}</b>
                  <span className="flex-none text-[#6B7079]">지금</span>
                </div>
                <p className="line-clamp-4 text-[13px] leading-snug break-keep whitespace-pre-line text-[#33363D]">{preview.body}</p>
              </div>
            </div>
          </div>
        </div>
        <span className="text-xs text-[#8B95A1]">
          잠금화면에서 이렇게 보여요 · 열면 <b className="font-mono text-[#4E5968]">{link || "/"}</b>
        </span>
      </aside>
    </div>
  );
}
