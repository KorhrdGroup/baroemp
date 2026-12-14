import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { JobInsight } from "@/lib/jobs/job-insight";
import { MapCategoryIcon } from "./app-job-map-parts";

/*
  앱 공고 상세 "이 일자리 합격 준비" 카드(12/11 시안). 상세 설명 아래. 파란 테두리는 골라진 것처럼 보여(12/11 피드백) 머리 칸만 하늘색으로.
  - 이 공고가 적은 자격 · 면허(필수/우대) + 로그인 회원은 "있어요 / 아직 없어요"
  - 같은 직종 최근 공고에서 많이 요구한 자격(막대). 숫자는 공고를 센 값이고 "취업률"은 쓰지 않는다
  - 직종별 연결: 사회복지 · 돌봄은 상담(과정 알아보기), 나머지는 지원금 · 비슷한 공고 · 직업진단
  - 더 있으면 좋은 자격증(12/14, 필수 자격이 아니라는 뜻을 제목에 담는다): 한평생직업훈련 과정 상세로. 관련 과정이 없는 직종은 칸을 숨긴다
  AI 티 나는 장식 아이콘 칸은 쓰지 않는다(12/11 결정).
*/
export function AppJobInsight({
  insight,
  signedIn,
}: {
  insight: JobInsight;
  signedIn: boolean;
}) {
  const { qualifications, market, link, certs } = insight;
  return (
    <section
      aria-labelledby="job-insight-title"
      className="overflow-hidden rounded-card bg-white"
    >
      {/* 12/11 피드백: 머리 칸은 진한 파랑 + 흰 글자, 제목은 한 줄로 */}
      <div className="bg-baro-blue px-5 py-4">
        <h2
          id="job-insight-title"
          className="text-title-3 font-bold break-keep text-white"
        >
          바로취업 합격 분석
        </h2>
      </div>
      <div className="p-5 pt-4">
        <div>
          <h3 className="text-body-2 font-semibold text-slate-700">
            이 공고가 적은 자격 · 면허
          </h3>
          {qualifications.length ? (
            <ul className="mt-2 divide-y divide-slate-100">
              {qualifications.map((q) => (
                <li key={q.name} className="flex items-center gap-2 py-2.5">
                  <span
                    className={cn(
                      "shrink-0 rounded-md px-1.5 py-0.5 text-body-3 font-semibold",
                      q.level === "필수"
                        ? "bg-baro-blue text-white"
                        : "bg-slate-100 text-slate-700",
                    )}
                  >
                    {q.level}
                  </span>
                  <span className="min-w-0 flex-1 text-body-1 font-semibold break-keep text-slate-900">
                    {q.name}
                  </span>
                  {q.held === true && (
                    <span className="shrink-0 text-body-2 font-semibold text-baro-blue-600">
                      있어요
                    </span>
                  )}
                  {q.held === false && (
                    <span className="shrink-0 text-body-2 font-medium text-slate-500">
                      아직 없어요
                    </span>
                  )}
                  {q.held === null && signedIn && (
                    <span className="shrink-0 text-body-2 font-medium text-slate-500">
                      내 자격에 없어요
                    </span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-body-2 break-keep text-slate-700">
              이 공고는 따로 적은 자격이 없어요. 자격 없이도 지원해 볼 수
              있어요.
            </p>
          )}
          {!signedIn && qualifications.length > 0 && (
            <p className="mt-1 text-body-3 break-keep text-slate-500">
              로그인하면 내 자격과 비교해 드려요.
            </p>
          )}
        </div>

        {market && (
          <div className="mt-5 rounded-xl bg-baro-field p-4">
            <h3 className="text-body-2 font-semibold break-keep text-slate-800">
              같은 {market.categoryName} 공고에서는
              {market.isExample && (
                <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 align-middle text-caption-1 font-semibold text-amber-800">
                  예시 숫자
                </span>
              )}
            </h3>
            <p className="mt-0.5 text-body-3 break-keep text-slate-600">
              최근 {market.periodDays}일 공고{" "}
              {market.sampleSize.toLocaleString("ko-KR")}건 기준
            </p>
            <ul className="mt-3 space-y-3">
              {market.rows.map((r) => (
                <li key={r.name}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 text-body-2 font-semibold break-keep text-slate-900">
                      {r.name}
                    </span>
                    <span className="shrink-0 text-body-1 font-bold text-baro-blue-600">
                      {r.rate}%
                    </span>
                  </div>
                  <div
                    className="mt-1.5 h-2 overflow-hidden rounded-full bg-white"
                    aria-hidden
                  >
                    <div
                      className="h-full rounded-full bg-baro-blue"
                      style={{ width: `${r.rate}%` }}
                    />
                  </div>
                  {r.requiredRate > 0 && (
                    <p className="mt-1 text-body-3 text-slate-500">
                      필수로 적은 곳 {r.requiredRate}%
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        <Link
          href={link.href}
          className="mt-5 flex min-h-14 items-center gap-2.5 rounded-xl bg-baro-blue-50 px-3.5 py-3"
        >
          {/* 12/11 피드백: 헤드셋 대신 이 공고 직종 그림(일자리 목록 카드와 같은 3색) */}
          <MapCategoryIcon id={insight.category} className="size-8 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block text-body-1 font-bold break-keep text-baro-blue-600">
              {link.label}
            </span>
            <span className="mt-0.5 block text-body-3 break-keep text-slate-600">
              {link.sub}
            </span>
          </span>
          <ChevronRight
            className="size-5 shrink-0 text-baro-blue-600"
            aria-hidden
          />
        </Link>

        {certs.length > 0 && (
          <div className="mt-6">
            <h3 className="text-body-1 font-bold break-keep text-slate-900">
              더 있으면 좋은 자격증
            </h3>
            <p className="mt-0.5 text-body-3 break-keep text-slate-600">
              한평생직업훈련 과정이에요
            </p>
            <ul className="mt-2 divide-y divide-slate-100">
              {certs.map((c) => (
                <li key={c.href}>
                  {/* 다른 사이트라 새 창으로. 앱에서는 휴대폰 기본 브라우저로 열려 보던 공고가 그대로 남는다 */}
                  <a
                    href={c.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-13 items-center gap-2 py-2.5"
                  >
                    <span className="min-w-0 flex-1 text-body-1 font-semibold break-keep text-slate-900">
                      {c.name}
                    </span>
                    <span className="shrink-0 text-body-3 font-medium text-slate-600">
                      과정 보기
                    </span>
                    <ChevronRight
                      className="size-5 shrink-0 text-slate-400"
                      aria-hidden
                    />
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}

        <p className="mt-3 text-body-3 break-keep text-slate-500">
          공고 글로 분석했어요. 지원 전 원본 공고도 확인해 주세요.
        </p>
      </div>
    </section>
  );
}
