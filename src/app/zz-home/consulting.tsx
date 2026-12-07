"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { BadgeCheck, Check, MapPin, MessageCircle, Phone, Video } from "lucide-react";
import { ServiceIcon } from "@/features/home-draft/service-icons";
import { cn } from "@/lib/utils";
import { BackButton } from "./detail";
import { read, subscribe, write } from "./toast";

/*
  확정안 1:1 취업컨설팅 신청(12/7). 웹사이트 /consulting(consulting-request-form)을 앱 모양으로 옮겼다.
  웹사이트와 같은 칸(이름 · 연락처 · 상담 채널 넷 · 상담 희망 내용)과 같은 말("상담 신청을 받았어요").
  웹사이트는 유료 서비스지만 앱 시안은 무료로 둔다(12/7 사용자 결정) - "유료 서비스" 표시 · 결제 안내를 뺐다.
  신청은 sessionStorage(zz-consults)에 쌓아 마이 "상담 신청 내역"이 읽는다.
  앱에서 더한 것: "무엇이 궁금하세요?" 칩(여러 개, 신청과 함께 보낸다 - 손으로 쓰기 어려운 분도 고르기만 하면 되게). 직업진단 결과의 "준비하러 가기"는 about=자격 이름으로 와서 미리 채운다.
  로그인 전에도 신청할 수 있다(웹사이트와 같게). 회원은 이름 · 연락처를 미리 채운다(예시 값). 시안이라 실제로 보내지 않는다.
*/
const CHANNELS = [
  { id: "phone", label: "전화 상담", icon: Phone },
  { id: "video", label: "화상 상담", icon: Video },
  { id: "visit", label: "방문 상담", icon: MapPin },
  { id: "chat", label: "채팅 상담", icon: MessageCircle },
];
const TOPICS = ["나에게 맞는 직업", "자격증 · 교육", "이력서 · 면접", "받을 수 있는 지원금"];
export type Consult = { id: string; date: string; channel: string; topics: string[]; status: "접수" | "완료" };
const CONSULT_KEY = "zz-consults";
/** 시안 회원 김영희가 전에 받은 상담(예시). */
const PAST: Consult[] = [{ id: "c0", date: "11.28", channel: "전화 상담", topics: ["이력서 · 면접"], status: "완료" }];
/** 상담 신청 내역(새것이 위). 이 시안에서 신청한 것 + 예시. */
export function useConsults(): Consult[] {
  const raw = useSyncExternalStore(subscribe, () => read(CONSULT_KEY), () => null);
  return useMemo(() => [...(raw ? (JSON.parse(raw) as Consult[]) : []), ...PAST], [raw]);
}
const today = () => {
  const d = new Date();
  return `${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
};

export const phoneOk = (p: string) => /^01\d-?\d{3,4}-?\d{4}$/.test(p.trim());
/** 010-1234-5678 꼴로(숫자만 받아 하이픈을 넣는다). */
export const formatPhone = (v: string) => {
  const d = v.replace(/\D/g, "").slice(0, 11);
  return d.length < 4 ? d : d.length < 8 ? `${d.slice(0, 3)}-${d.slice(3)}` : `${d.slice(0, 3)}-${d.slice(3, d.length - 4)}-${d.slice(-4)}`;
};

export function Consulting({ isNew, about }: { isNew: boolean; about?: string }) {
  const [name, setName] = useState(isNew ? "" : "김영희");
  const [phone, setPhone] = useState(isNew ? "" : "010-0000-0000");
  const [channel, setChannel] = useState("phone");
  const [topics, setTopics] = useState<string[]>(about ? ["자격증 · 교육"] : []);
  const [memo, setMemo] = useState(about ? `${about} 준비를 상담받고 싶어요. ` : "");
  const [sent, setSent] = useState(false);
  const home = isNew ? "/zz-home/final?who=new" : "/zz-home/final";
  const ready = name.trim() && phoneOk(phone);

  if (sent)
    return (
      <div className="zz-swap mx-auto flex min-h-dvh max-w-xl flex-col bg-white px-5 pt-[calc(4rem+env(safe-area-inset-top))]">
        <span className="flex size-14 items-center justify-center rounded-full bg-slate-800 text-white">
          <Check className="size-7" strokeWidth={2.6} aria-hidden />
        </span>
        <h1 className="mt-6 text-title-1 font-bold tracking-[-0.02em] text-slate-900">상담 신청을 받았어요</h1>
        <p className="mt-3 text-body-1 break-keep text-slate-700">담당 컨설턴트가 확인한 뒤 남겨주신 연락처로 연락드릴게요.</p>
        <dl className="mt-6 space-y-2 rounded-xl bg-baro-field px-4 py-4 text-body-2">
          <div className="flex justify-between gap-3">
            <dt className="text-slate-600">상담 방법</dt>
            <dd className="font-semibold text-slate-900">{CHANNELS.find((c) => c.id === channel)?.label}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-slate-600">연락처</dt>
            <dd className="font-semibold text-slate-900">{phone}</dd>
          </div>
          {topics.length > 0 && (
            <div className="flex justify-between gap-3">
              <dt className="shrink-0 text-slate-600">궁금한 것</dt>
              <dd className="text-right font-semibold break-keep text-slate-900">{topics.join(", ")}</dd>
            </div>
          )}
        </dl>
        <div className="sticky bottom-0 mt-auto space-y-2 bg-white pt-8 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
          <Link href={home} className="flex h-14 items-center justify-center rounded-xl bg-baro-blue text-body-1 font-semibold text-white">
            홈으로
          </Link>
          {isNew ? (
            <Link href="/signup" className="flex h-14 items-center justify-center rounded-xl border border-slate-800 text-body-1 font-semibold text-slate-900">
              회원가입하고 상담 내역 보기
            </Link>
          ) : (
            <Link href="/zz-home/final/my" className="flex h-14 items-center justify-center rounded-xl border border-slate-800 text-body-1 font-semibold text-slate-900">
              마이에서 신청 내역 보기
            </Link>
          )}
        </div>
      </div>
    );

  const field = "h-14 w-full rounded-xl border border-slate-300 bg-white px-4 text-body-1 font-medium text-slate-900 placeholder:text-slate-400 focus:border-slate-800 focus:outline-none";
  const label = "block text-body-1 font-semibold text-slate-900";
  return (
    <div className="mx-auto min-h-dvh max-w-xl bg-baro-field">
      <header className="sticky top-0 z-30 bg-baro-field pt-[env(safe-area-inset-top)]">
        <div className="flex h-14 items-center">
          <BackButton fallback={home} />
        </div>
      </header>

      <div className="space-y-4 px-5 pb-6">
        <section className="rounded-card bg-white p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="inline-flex items-center gap-1 rounded-full bg-baro-field px-2.5 py-1 text-body-3 font-semibold text-slate-700">
                <BadgeCheck className="size-4" aria-hidden />
                무료 상담
              </p>
              <h1 className="mt-3 text-title-1 font-bold tracking-[-0.02em] text-slate-900">1:1 취업컨설팅</h1>
            </div>
            <span className="flex size-16 shrink-0 items-center justify-center rounded-full bg-baro-field [&>svg]:size-10">
              <ServiceIcon id="consulting" />
            </span>
          </div>
          <p className="mt-2 text-body-1 break-keep text-slate-700">전문가와 함께 직업·자격·채용·지원금을 연결하는 맞춤 상담을 받아보세요.</p>
        </section>

        <section className="space-y-6 rounded-card bg-white p-6">
          <div>
            <p className={label}>무엇이 궁금하세요?</p>
            <p className="mt-0.5 text-body-2 text-slate-600">여러 개 골라도 돼요.</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {TOPICS.map((t) => {
                const on = topics.includes(t);
                return (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setTopics(on ? topics.filter((x) => x !== t) : [...topics, t])}
                    className={cn("flex min-h-14 items-center justify-center rounded-xl border px-2 text-center text-body-1 break-keep", on ? "border-slate-800 font-semibold text-slate-900" : "border-slate-300 font-medium text-slate-800")}
                  >
                    {t}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className={label}>상담 채널</p>
            <div role="radiogroup" aria-label="상담 채널" className="mt-3 grid grid-cols-2 gap-2">
              {CHANNELS.map(({ id, label: l, icon: Icon }) => {
                const on = channel === id;
                return (
                  <button key={id} type="button" role="radio" aria-checked={on} onClick={() => setChannel(id)} className={cn("flex h-14 items-center justify-center gap-2 rounded-xl border text-body-1", on ? "border-slate-800 font-semibold text-slate-900" : "border-slate-300 font-medium text-slate-800")}>
                    <Icon className="size-5" aria-hidden />
                    {l}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="block">
            <span className={label}>이름</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="홍길동" autoComplete="name" className={cn(field, "mt-2")} />
          </label>
          <label className="block">
            <span className={label}>연락처</span>
            <input value={phone} onChange={(e) => setPhone(formatPhone(e.target.value))} placeholder="010-1234-5678" inputMode="tel" autoComplete="tel" className={cn(field, "mt-2")} />
            {phone && !phoneOk(phone) && <span className="mt-1.5 block text-body-2 text-baro-danger">휴대폰 번호를 끝까지 적어 주세요.</span>}
          </label>
          <label className="block">
            <span className={label}>
              상담 희망 내용 <span className="font-medium text-slate-500">(선택)</span>
            </span>
            <textarea value={memo} onChange={(e) => setMemo(e.target.value)} rows={5} placeholder="관심 직종, 경력, 취업 희망 시기 등을 자유롭게 적어주세요." className={cn(field, "mt-2 h-auto py-3")} />
          </label>

          <p className="rounded-xl bg-baro-field px-4 py-3 text-body-2 break-keep text-slate-700">상담은 무료예요.{isNew ? "" : " 신청 내역은 마이에서 볼 수 있어요."}</p>
        </section>
      </div>

      <div className="sticky bottom-0 z-30 bg-baro-field px-5 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <button
          type="button"
          disabled={!ready}
          onClick={() => {
            const next: Consult = { id: `c${Date.now()}`, date: today(), channel: CHANNELS.find((c) => c.id === channel)?.label ?? "", topics, status: "접수" };
            write(CONSULT_KEY, JSON.stringify([next, ...JSON.parse(read(CONSULT_KEY) ?? "[]")]));
            setSent(true);
            window.scrollTo({ top: 0 });
          }}
          className="h-14 w-full rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500"
        >
          상담 신청하기
        </button>
      </div>
    </div>
  );
}
