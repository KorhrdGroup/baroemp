"use client";

import { useState, useTransition } from "react";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { submitConsultingRequestAction } from "@/features/consulting/consulting-actions";
import { getOrCreateAnonymousId } from "@/lib/anonymous/anonymous-id";

export function ConsultingRequestForm({
  defaultName = "",
  defaultPhone = "",
  inApp = false,
}: {
  defaultName?: string;
  defaultPhone?: string;
  /** 앱이면 "유료"는 알리되 결제 안내 문장은 빼고 상담사가 비용을 먼저 알려준다고 쓴다 */
  inApp?: boolean;
}) {
  const [submitted, setSubmitted] = useState(false);
  const [name, setName] = useState(defaultName);
  const [phone, setPhone] = useState(defaultPhone);
  const [topic, setTopic] = useState("");
  const [channel, setChannel] = useState("phone");
  // 사람에게는 보이지 않는 칸(자동 입력 프로그램 걸러내기).
  const [website, setWebsite] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError(null);

    // 저장이 끝난 뒤에만 "받았어요"를 보여 준다. 예전에는 저장 결과를 기다리지 않아 실패해도 접수된 것처럼 보였다.
    startTransition(async () => {
      try {
        const result = await submitConsultingRequestAction({
          name,
          phone,
          channel,
          topic,
          website,
          anonymousId: getOrCreateAnonymousId(),
        });
        if (result.ok) setSubmitted(true);
        else setError(result.error);
      } catch {
        setError("신청을 보내지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.");
      }
    });
  }

  if (submitted) {
    return (
      <div className="flex flex-col items-center rounded-card bg-white px-6 py-16 text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
          <CheckCircle2 className="size-7" />
        </span>
        <h3 className="mt-5 text-title-3 font-bold text-slate-900">상담 신청을 받았어요</h3>
        <p className="mt-2 max-w-md text-body-2-reading font-medium text-slate-600">
          담당 컨설턴트가 확인한 뒤 남겨주신 연락처로 연락드릴게요.
        </p>
        <Button
          className="mt-6 h-12 rounded-xl bg-atomic-blue-600 px-6 font-semibold text-white"
          onClick={() => {
            setSubmitted(false);
            setName("");
            setPhone("");
            setTopic("");
          }}
        >
          다시 신청하기
        </Button>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="relative space-y-5 rounded-card bg-white p-6 sm:p-8"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="name" className="text-body-3">이름</Label>
          <Input
            id="name"
            required
            maxLength={50}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="홍길동"
            className="h-12 rounded-xl border-slate-300 bg-white text-body-2 font-medium md:text-body-2"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="phone" className="text-body-3">연락처</Label>
          <Input
            id="phone"
            required
            maxLength={20}
            inputMode="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="010-0000-0000"
            className="h-12 rounded-xl border-slate-300 bg-white text-body-2 font-medium md:text-body-2"
          />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="channel" className="text-body-3">상담 채널</Label>
        <NativeSelect id="channel" className="h-12 rounded-xl border-slate-300 bg-white text-body-2 font-medium md:text-body-2" value={channel} onChange={(e) => setChannel(e.target.value)}>
          <option value="phone">전화 상담</option>
          <option value="video">화상 상담</option>
          <option value="in_person">방문 상담</option>
          <option value="chat">채팅 상담</option>
        </NativeSelect>
      </div>

      <div className="space-y-2">
        <Label htmlFor="topic" className="text-body-3">상담 희망 내용</Label>
        <Textarea
          id="topic"
          required
          maxLength={2000}
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder="관심 직종, 경력, 취업 희망 시기 등을 자유롭게 적어주세요."
          className="min-h-28 rounded-xl border-slate-300 bg-white text-body-2 font-medium md:text-body-2"
        />
      </div>

      {/* 폼 안의 다른 컨트롤과 같은 rounded-xl(12px). 입력칸을 rounded-xl 로 맞췄으니 이 안내도 따라간다. */}
      {/* 두 줄로 접힐 때 "결제 / 안내" 처럼 붙어야 할 말이 갈렸다. 낱말을 지키고 줄 길이를 고르게 나눈다. */}
        <div className="rounded-xl bg-baro-blue-50 px-4 py-3 text-center text-body-3 font-medium break-keep text-balance text-baro-navy">
        {inApp
          ? "1:1 취업컨설팅은 유료 상담이에요. 비용과 받을 수 있는 혜택은 상담 전에 상담사가 먼저 안내해 드려요."
          : "1:1 취업컨설팅은 유료 서비스예요. 상담을 시작하기 전에 결제를 안내해 드려요."}
      </div>

      {/* 사람에게는 보이지 않는 칸: 화면 밖에 두고 읽기 프로그램 · 탭 이동에서도 뺀다. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor="hp_field">비워 두세요</label>
        <input
          id="hp_field"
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

      {error ? (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-center text-body-3 font-medium break-keep text-red-700">
          {error}
        </p>
      ) : null}

      <Button
        type="submit"
        disabled={pending}
        aria-busy={pending}
        className="h-14 w-full rounded-xl bg-atomic-blue-600 text-body-1 font-semibold text-white"
      >
        {pending ? "신청을 보내는 중..." : "상담 신청하기"}
      </Button>
    </form>
  );
}
