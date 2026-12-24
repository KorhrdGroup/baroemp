"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Smartphone } from "lucide-react";
import { Dialog } from "radix-ui";
import { Button } from "@/components/ui/button";
import { APP_STORE_URL, PLAY_STORE_URL } from "@/lib/acquisition/store-links";
import { cn } from "@/lib/utils";

/**
 * 머리글 "앱 다운로드"(넓은 화면). 마우스를 올리거나 누르면 QR 과 스토어 단추가 든 작은 창이 단추 아래 가운데에 열린다.
 * 마우스로 연 창은 벗어나면 닫히고, 커서(포커스)를 가져가지 않는다 — 검색어를 치다가 스쳐도 입력이 끊기지 않게.
 * 터치 · 키보드는 눌러서 여닫는다.
 * QR(public/images/app-download-qr.svg)은 www.job24.co.kr/app?utm_source=homepage&utm_medium=qr 이다 —
 * 찍은 휴대폰에 맞는 스토어로 보내고 관리자 통계(유입 경로)에 센다(app/app/route.ts). 스토어 주소가 바뀌어도 QR 은 그대로 쓴다.
 * 머리글 자리가 좁은 1280px 미만에서는 휴대폰 그림만 두고, 단추가 하나 더 많은 회원에게는 숨긴다.
 * 창은 좌표를 계산하는 Popover 대신 단추 옆에 absolute 로 붙인다 — 큰 글씨(zoom)에서 계산한 좌표가 한 번 더 커져 창이 오른쪽으로 밀렸다.
 * 스토어 단추는 스토어 주소로 바로 연다. /app 은 기기를 보고 보내서 컴퓨터에서는 고른 스토어로 가지 않는다.
 */
export function AppDownloadPopover({ signedIn }: { signedIn: boolean }) {
  const [open, setOpen] = useState(false);
  const byHover = useRef(false);
  const closeTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  const enter = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    window.clearTimeout(closeTimer.current);
    if (open) return;
    byHover.current = true;
    setOpen(true);
  };
  const leave = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse" || !byHover.current) return;
    // 단추에서 창으로 비스듬히 옮기는 사이 닫히지 않게 조금 기다린다.
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setOpen(false), 200);
  };

  return (
    <Dialog.Root
      modal={false}
      open={open}
      onOpenChange={(next) => {
        window.clearTimeout(closeTimer.current);
        if (next) byHover.current = false;
        setOpen(next);
      }}
    >
      <div className={cn("relative hidden xl:block", !signedIn && "lg:block")} onPointerEnter={enter} onPointerLeave={leave}>
        <Dialog.Trigger
          asChild
          onPointerDown={(e) => {
            // 마우스로 열린 창도 손가락으로 누르면 닫히게(터치 겸용 노트북).
            if (e.pointerType !== "mouse") byHover.current = false;
          }}
          onClick={(e) => {
            // 올려서 이미 열린 창이 이어서 누르는 바람에 닫히지 않게. 키보드(detail 0)로는 닫을 수 있다.
            if (open && byHover.current && e.detail > 0) e.preventDefault();
          }}
        >
          <Button
            size="sm"
            variant="ghost"
            aria-label="앱 다운로드"
            className="h-11 rounded-full bg-baro-blue-100 text-body-2 font-semibold text-baro-blue-600 hover:bg-baro-blue-100 hover:text-baro-blue-600 active:bg-baro-blue-100 aria-expanded:bg-baro-blue-100 aria-expanded:text-baro-blue-600 max-xl:w-11 max-xl:px-0 xl:px-5"
          >
            <Smartphone aria-hidden className="size-5 xl:hidden" />
            <span className="max-xl:hidden">앱 다운로드</span>
          </Button>
        </Dialog.Trigger>
        <Dialog.Content
          aria-describedby={undefined}
          data-track-zone="앱 다운로드"
          onOpenAutoFocus={(e) => byHover.current && e.preventDefault()}
          onCloseAutoFocus={(e) => byHover.current && e.preventDefault()}
          /* 단추와의 틈은 margin 이 아니라 pt 로 둔다 — 틈을 지나는 동안에도 올려 둔 상태가 이어진다. */
          className="absolute top-full left-1/2 z-10 w-80 -translate-x-1/2 pt-3 text-center outline-none data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:pointer-events-none data-closed:animate-out data-closed:fade-out-0 motion-reduce:animate-none"
        >
          <Dialog.Title className="sr-only">앱 다운로드</Dialog.Title>
          <div className="rounded-3xl bg-white p-5 shadow-[0_12px_40px_rgba(15,23,42,0.18)] ring-1 ring-slate-900/5">
            {/* eslint-disable-next-line @next/next/no-img-element -- 4KB 그림 한 장이라 최적화가 필요 없다 */}
            <img src="/images/app-download-qr.svg" alt="바로취업 앱 설치 QR 코드" width={208} height={208} className="mx-auto size-52" />
            <p className="mt-2 text-body-2 font-medium break-keep text-slate-800">
              휴대폰 카메라로 QR 코드를 찍으면
              <br />앱을 설치할 수 있어요.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <StoreLink href={APP_STORE_URL} label="앱스토어" icon={<AppleGlyph />} />
              {PLAY_STORE_URL && <StoreLink href={PLAY_STORE_URL} label="구글 플레이" icon={<PlayGlyph />} />}
            </div>
          </div>
        </Dialog.Content>
      </div>
    </Dialog.Root>
  );
}

/**
 * 휴대폰 메뉴 판의 "앱 다운로드". /app 이 기기에 맞는 스토어로 보낸다.
 * 유입 꼬리표를 붙이지 않는다 — 광고로 온 사람의 유입 경로를 "우리 사이트"로 덮어쓰지 않게.
 * 미리 불러오지 않게 next/link 대신 a 를 쓴다.
 */
export function AppDownloadMenuLink({ onClick }: { onClick?: () => void }) {
  return (
    <a
      href="/app"
      onClick={onClick}
      className="mt-3 flex h-14 items-center justify-center gap-2 rounded-xl bg-baro-blue-100 text-body-1 font-semibold text-baro-blue-600"
    >
      <Smartphone aria-hidden className="size-5" />앱 다운로드
    </a>
  );
}

function StoreLink({ href, label, icon }: { href: string; label: string; icon: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${label}에서 받기 (새 창)`}
      className="flex h-12 items-center justify-center gap-1.5 rounded-full bg-slate-100 text-body-3 font-semibold whitespace-nowrap text-slate-900"
    >
      {icon}
      {label}
      <ArrowUpRight aria-hidden className="size-3.5 text-slate-500" />
    </a>
  );
}

function AppleGlyph() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-4 fill-current">
      <path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701" />
    </svg>
  );
}

function PlayGlyph() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-4 fill-current">
      <path d="M4 2.3v19.4L13.7 12zM14.8 13.1l-9.2 9.2 11.7-6.7zM18.6 14.9l3.6-2c.8-.4.8-1.4 0-1.8l-3.6-2-2.9 2.9zM17.3 8.4 5.6 1.7l9.2 9.2z" />
    </svg>
  );
}
