"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { SITE_ORIGIN } from "@/lib/site-config";
import { CHANNEL_LABELS } from "@/lib/stats/labels";

const CHANNELS = ["instagram", "facebook", "naver", "naver_cafe", "google", "youtube", "kakao", "daangn", "sms", "offline", "company"] as const;

/** 광고 링크 만들기: 경로와 이름을 고르면 꼬리표가 붙은 웹 링크 · 앱 설치 링크를 준다. */
export function LinkMaker() {
  const [channel, setChannel] = useState<string>(CHANNELS[0]);
  const [campaign, setCampaign] = useState("");

  const query = new URLSearchParams({ utm_source: channel });
  // 띄어쓰기는 주소에서 깨져 보여 - 로 바꾼다.
  const name = campaign.trim().replace(/\s+/g, "-");
  if (name) query.set("utm_campaign", name);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-3">
        <label className="flex flex-col gap-1.5 text-xs text-[#6B7684]">
          어디에 올리나요
          <select
            value={channel}
            onChange={(e) => setChannel(e.target.value)}
            className="h-10 rounded-lg border border-[#D9DEE3] bg-white px-3 text-sm text-[#191F28]"
          >
            {CHANNELS.map((c) => (
              <option key={c} value={c}>
                {CHANNEL_LABELS[c]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-[220px] flex-1 flex-col gap-1.5 text-xs text-[#6B7684]">
          광고 이름 (선택)
          <input
            value={campaign}
            onChange={(e) => setCampaign(e.target.value)}
            maxLength={30}
            placeholder="예: 12월-요양보호사"
            className="h-10 rounded-lg border border-[#D9DEE3] bg-white px-3 text-sm text-[#191F28] placeholder:text-[#B0B8C1]"
          />
        </label>
      </div>
      <LinkRow label="웹 링크" url={`${SITE_ORIGIN}/?${query}`} />
      <LinkRow label="앱 설치 링크" url={`${SITE_ORIGIN}/app?${query}`} />
    </div>
  );
}

function LinkRow({ label, url }: { label: string; url: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* 복사를 막은 브라우저에서는 주소를 직접 끌어 복사한다 */
    }
  }

  return (
    <div className="flex items-center gap-3 rounded-lg bg-[#F7F8FA] px-3 py-2.5">
      <span className="w-20 shrink-0 text-xs text-[#6B7684]">{label}</span>
      <span className="min-w-0 flex-1 text-[13px] break-all text-[#191F28] select-all">{url}</span>
      <button
        type="button"
        onClick={copy}
        className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-[#EEF4FF] px-3 text-xs font-semibold text-[#2563EB]"
      >
        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
        {copied ? "복사됨" : "복사"}
      </button>
    </div>
  );
}
