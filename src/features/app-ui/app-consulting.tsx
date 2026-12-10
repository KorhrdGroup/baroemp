"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { BadgeCheck, Check, MapPin, MessageCircle, Phone, Video } from "lucide-react";
import { cn } from "@/lib/utils";
import { submitConsultingRequestAction } from "@/features/consulting/consulting-actions";
import { getOrCreateAnonymousId } from "@/lib/anonymous/anonymous-id";
import {
  CONSULT_CHANNELS,
  CONSULT_TOPICS,
  CONSULT_TOPIC_MAX,
  buildConsultTopic,
  consultChannelLabel,
  consultPrefill,
  consultReady,
  formatPhoneTyping,
  isMobilePhoneTyped,
  toggleConsultTopic,
  type ConsultChannelId,
} from "@/lib/app-shell/consult-view";
import { AppArt } from "./app-art";
import { AppScreenHeader } from "./app-screen-header";

/*
  앱 1:1 취업컨설팅 신청(확정안 consulting.tsx Consulting, 12/9 10차 7dbd86c). (site)/consulting/page.tsx 가 앱 요청일 때만 그린다. 웹 폼은 그대로.
  - 머리 "← 뒤로"(위로 밀어도 남음) · 소개 카드(무료 상담 · 1:1 취업컨설팅 · 헤드셋 그림) · 신청 카드 · 아래 붙은 "상담 신청하기"
  - 칸은 웹과 같다: 이름 · 연락처 · 상담 채널 넷 · 상담 희망 내용. 확정안이 더한 "무엇이 궁금하세요?" 칩은 희망 내용 앞에 붙여 보낸다(consult-view)
  - 고른 칩 · 채널은 연한 파랑 + 파란 테두리(12/9 7dbd86c). "유료 서비스" 표시 · 결제 안내는 확정안처럼 없다(12/7 결정)
  - 신청은 웹과 같은 서버 액션(submitConsultingRequestAction → submit_consultation_request): 횟수 제한 · 중복 · 자동 입력 걸러내기(보이지 않는 칸)도 같다.
    저장이 끝난 뒤에만 "상담 신청을 받았어요"를 보인다(웹과 같다). 개인정보 동의 칸은 웹 폼에도 없어 더하지 않았다
  - 회원은 이름 · 연락처를 계정 값으로 미리 채운다. ?about=자격이름(직업진단 결과 "준비하러 가기")이면 칩 · 내용을 미리 채운다
  - 받은 뒤: 확정안 완료 화면(체크 그림 · 상담 방법 · 연락처 · 궁금한 것). 회원은 "마이에서 신청 내역 보기"(앱 마이 상담 신청 내역), 손님은 "회원가입하고 상담 내역 보기"
*/

const CHANNEL_ICON: Record<ConsultChannelId, typeof Phone> = { phone: Phone, video: Video, in_person: MapPin, chat: MessageCircle };

export function AppConsulting({
  defaultName,
  defaultPhone,
  about,
  signedIn,
}: {
  defaultName: string;
  defaultPhone: string;
  about?: string;
  signedIn: boolean;
}) {
  const [prefill] = useState(() => consultPrefill(about));
  const [name, setName] = useState(defaultName);
  const [phone, setPhone] = useState(() => formatPhoneTyping(defaultPhone));
  const [channel, setChannel] = useState<ConsultChannelId>("phone");
  const [topics, setTopics] = useState<string[]>(prefill.topics);
  const [memo, setMemo] = useState(prefill.memo);
  // 사람에게는 보이지 않는 칸(자동 입력 프로그램 걸러내기, 웹 폼과 같다)
  const [website, setWebsite] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [pending, startTransition] = useTransition();
  const ready = consultReady({ name, phone, topics, memo });

  const submit = () => {
    if (pending || !ready) return;
    setError(null);
    startTransition(async () => {
      try {
        const result = await submitConsultingRequestAction({
          name,
          phone,
          channel,
          topic: buildConsultTopic(topics, memo),
          website,
          anonymousId: getOrCreateAnonymousId(),
        });
        if (result.ok) {
          setSent(true);
          window.scrollTo({ top: 0 });
        } else setError(result.error);
      } catch {
        setError("신청을 보내지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.");
      }
    });
  };

  if (sent)
    return (
      <div className="ah-swap mx-auto flex min-h-dvh max-w-xl flex-col bg-white px-5 pt-16">
        <AppArt name="check" priority className="size-24" />
        <h1 className="mt-6 text-title-1 font-bold tracking-[-0.02em] text-slate-900">상담 신청을 받았어요</h1>
        <p className="mt-3 text-body-1 break-keep text-slate-700">담당 컨설턴트가 확인한 뒤 남겨주신 연락처로 연락드릴게요.</p>
        <dl className="mt-6 space-y-2 rounded-xl bg-baro-field px-4 py-4 text-body-2">
          <div className="flex justify-between gap-3">
            <dt className="text-slate-600">상담 방법</dt>
            <dd className="font-semibold text-slate-900">{consultChannelLabel(channel)}</dd>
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
          <Link href="/" className="flex h-14 items-center justify-center rounded-xl bg-baro-blue text-body-1 font-semibold text-white">
            홈으로
          </Link>
          <Link
            href={signedIn ? "/mypage" : "/signup"}
            className="flex h-14 items-center justify-center rounded-xl border border-slate-800 text-body-1 font-semibold text-slate-900"
          >
            {signedIn ? "마이에서 신청 내역 보기" : "회원가입하고 상담 내역 보기"}
          </Link>
        </div>
      </div>
    );

  const field =
    "h-14 w-full rounded-xl border border-slate-300 bg-white px-4 text-body-1 font-medium text-slate-900 placeholder:text-slate-400 focus:border-slate-800 focus:outline-none";
  const label = "block text-body-1 font-semibold text-slate-900";
  const picked = "border-baro-blue bg-blue-50 font-semibold text-baro-blue";
  const idle = "border-slate-300 font-medium text-slate-800";
  return (
    <div className="ah-tight mx-auto min-h-dvh max-w-xl bg-baro-field">
      <AppScreenHeader fallback="/" />

      <form
        id="app-consult-form"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="relative space-y-4 px-5 pb-6"
      >
        <section className="rounded-card bg-white p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="inline-flex items-center gap-1 rounded-full bg-baro-field px-2.5 py-1 text-body-3 font-semibold text-slate-700">
                <BadgeCheck className="size-4" aria-hidden />
                무료 상담
              </p>
              <h1 className="mt-3 text-title-1 font-bold tracking-[-0.02em] text-slate-900">1:1 취업컨설팅</h1>
            </div>
            <AppArt name="headset" priority className="size-16 shrink-0" />
          </div>
          <p className="mt-2 text-body-1 break-keep text-slate-700">전문가와 함께 직업 · 자격 · 채용 · 지원금을 연결하는 맞춤 상담을 받아보세요.</p>
        </section>

        <section className="space-y-6 rounded-card bg-white p-6">
          <div>
            <p className={label}>무엇이 궁금하세요?</p>
            <p className="mt-0.5 text-body-2 text-slate-600">여러 개 골라도 돼요.</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {CONSULT_TOPICS.map((t) => {
                const on = topics.includes(t);
                return (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setTopics((list) => toggleConsultTopic(list, t))}
                    className={cn("flex min-h-14 items-center justify-center rounded-xl border px-2 text-center text-body-1 break-keep", on ? picked : idle)}
                  >
                    {on && <Check className="mr-1 size-4 shrink-0" strokeWidth={2.8} aria-hidden />}
                    {t}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className={label}>상담 채널</p>
            <div role="radiogroup" aria-label="상담 채널" className="mt-3 grid grid-cols-2 gap-2">
              {CONSULT_CHANNELS.map(({ id, label: l }) => {
                const on = channel === id;
                const Icon = CHANNEL_ICON[id];
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setChannel(id)}
                    className={cn("flex h-14 items-center justify-center gap-2 rounded-xl border text-body-1", on ? picked : idle)}
                  >
                    <Icon className="size-5" aria-hidden />
                    {l}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="block">
            <span className={label}>이름</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={50} placeholder="홍길동" autoComplete="name" className={cn(field, "mt-2")} />
          </label>
          <label className="block">
            <span className={label}>연락처</span>
            <input
              value={phone}
              onChange={(e) => setPhone(formatPhoneTyping(e.target.value))}
              placeholder="010-1234-5678"
              inputMode="tel"
              autoComplete="tel"
              className={cn(field, "mt-2")}
            />
            {phone && !isMobilePhoneTyped(phone) && <span className="mt-1.5 block text-body-2 text-baro-danger">휴대폰 번호를 끝까지 적어 주세요.</span>}
          </label>
          <label className="block">
            <span className={label}>
              상담 희망 내용 <span className="font-medium text-slate-500">(선택)</span>
            </span>
            <textarea
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              rows={5}
              maxLength={CONSULT_TOPIC_MAX - 100}
              placeholder="관심 직종, 경력, 취업 희망 시기 등을 자유롭게 적어주세요."
              className={cn(field, "mt-2 h-auto py-3")}
            />
          </label>

          <p className="rounded-xl bg-baro-field px-4 py-3 text-body-2 break-keep text-slate-700">
            상담은 무료예요.{signedIn ? " 신청 내역은 마이에서 볼 수 있어요." : ""}
          </p>

          {/* 사람에게는 보이지 않는 칸: 화면 밖에 두고 읽기 프로그램 · 탭 이동에서도 뺀다(웹 폼과 같다) */}
          <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
            <label htmlFor="app_hp_field">비워 두세요</label>
            <input
              id="app_hp_field"
              name="hp_field"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              data-1p-ignore
              data-lpignore="true"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
            />
          </div>
        </section>
      </form>

      <div className="sticky bottom-0 z-30 bg-baro-field px-5 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        {error && (
          <p role="alert" className="mb-2 rounded-xl bg-red-50 px-4 py-3 text-center text-body-2 font-medium break-keep text-red-700">
            {error}
          </p>
        )}
        {!ready && name.trim() && isMobilePhoneTyped(phone) && (
          <p className="mb-2 text-center text-body-2 break-keep text-slate-600">궁금한 것을 고르거나 상담 희망 내용을 적어 주세요.</p>
        )}
        <button
          type="submit"
          form="app-consult-form"
          disabled={!ready || pending}
          aria-busy={pending}
          className="h-14 w-full rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500"
        >
          {pending ? "신청을 보내는 중..." : "상담 신청하기"}
        </button>
      </div>
    </div>
  );
}
