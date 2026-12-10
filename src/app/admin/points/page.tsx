import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Coins } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AdminPageShell } from "@/features/admin/admin-page-shell";
import { PointAdjustForm } from "@/features/admin/point-adjust-form";
import { PointUseDecideButtons, PointUseOfficeStatus } from "@/features/admin/point-use-decide-buttons";
import { assertAdminPage } from "@/lib/auth/admin-page-guard";
import { POINT_NAME, formatPoints } from "@/lib/points/labels";
import { formatPhone } from "@/lib/utils/phone";
import { kstDate, kstDateTime } from "@/lib/utils/kst-time";
import { cn } from "@/lib/utils";
import { ADMIN_POINT_USE_STATUS_LABELS, POINT_USE_REASONS, findUsePlace } from "@/lib/points/use-places";
import { ADMIN_OPEN_USE_REQUEST_LIMIT, listAdminPointUseRequests, type AdminPointUseRequestRow } from "@/services/point-use.service";
import { staleUseRequestSentence, type StaleUseRequestAlert } from "@/lib/points/admin-use-alerts";
import {
  getAdminPointMember,
  getAdminPointTotals,
  listAdminPointMembers,
  type AdminPointLedgerRow,
  type AdminPointMember,
  type AdminPointTotals,
} from "@/services/admin-points.service";

/**
 * 관리자 > 포인트 관리 (이사님 요청 19 · 20 · 21번).
 * - 맨 위: 전체 쌓인 총액 · 쓰인 총액 · 소멸 · 지금 잔액 합계(테스트 · 직원 계정 제외, DB 에서 합계).
 * - 왼쪽: 회원별 잔액 목록. 검색(이름 · 전화번호)하면 포인트가 없는 회원도 찾아 지급할 수 있다.
 * - 오른쪽: 고른 회원(?user=)의 잔액 · 직접 지급/차감 · 쌓인 내역 · 쓴 내역.
 * - 사용 신청(12/9, DB 0115): 앱 "교육포인트 쓰기"로 들어온 신청. 상담 뒤 사용 처리 · 취소(되돌림). 처리 전은 먼저 온 순.
 * - 오래 묵은 사용 신청 경고(12/9 점검): 처리 전 신청은 포인트를 잠그므로 7일 · 30일 넘은 건수를 위에 띄운다.
 * - 취업 컨설팅 목록의 포인트 줄에서 ?req=사용신청id 로 들어오면 그 줄을 짚어 준다.
 * 주소: /admin/points?q=검색어&page=2&user=회원id&req=사용신청id
 */

const PAGE_SIZE = 30;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface PointsSearchParams {
  q?: string;
  page?: string;
  user?: string;
  /** 짚어 줄 사용 신청 id(취업 컨설팅 목록에서 넘어옴) */
  req?: string;
}

function buildHref(sp: PointsSearchParams, patch: Partial<PointsSearchParams>): string {
  const params = new URLSearchParams();
  // 짚은 사용 신청(?req=)은 다른 곳으로 옮겨 가면 뗀다
  for (const [key, value] of Object.entries({ ...sp, req: undefined, ...patch })) {
    if (value) params.set(key, value);
  }
  const qs = params.toString();
  return qs ? `/admin/points?${qs}` : "/admin/points";
}

export default async function AdminPointsPage({ searchParams }: { searchParams: Promise<PointsSearchParams> }) {
  await assertAdminPage("/admin/points");
  const raw = await searchParams;
  const sp: PointsSearchParams = {
    q: typeof raw.q === "string" ? raw.q.trim().slice(0, 50) || undefined : undefined,
    page: typeof raw.page === "string" ? raw.page : undefined,
    user: typeof raw.user === "string" && UUID.test(raw.user) ? raw.user : undefined,
    req: typeof raw.req === "string" && UUID.test(raw.req) ? raw.req.toLowerCase() : undefined,
  };
  const page = Math.max(1, Number(sp.page ?? "1") || 1);

  let totals: AdminPointTotals | null = null;
  let list: { items: AdminPointMember[]; total: number } = { items: [], total: 0 };
  let detail: Awaited<ReturnType<typeof getAdminPointMember>> = null;
  let useRequests: UseRequestData | null = null;
  let useError: string | null = null;
  let loadError: string | null = null;
  try {
    [totals, list, detail] = await Promise.all([
      getAdminPointTotals(),
      listAdminPointMembers({ query: sp.q, page, pageSize: PAGE_SIZE }),
      sp.user ? getAdminPointMember(sp.user) : Promise.resolve(null),
    ]);
  } catch (error) {
    unstable_rethrow(error);
    loadError = error instanceof Error ? error.message : "불러오지 못했습니다.";
  }
  // 사용 신청은 따로 읽는다 — 표(0115)가 아직 없을 때도 위 합계 · 회원 목록은 보이게.
  try {
    useRequests = await listAdminPointUseRequests();
  } catch (error) {
    unstable_rethrow(error);
    useError = error instanceof Error ? error.message : "사용 신청을 불러오지 못했습니다.";
  }
  const totalPages = Math.max(1, Math.ceil(list.total / PAGE_SIZE));

  return (
    <AdminPageShell
      title="포인트 관리"
      description={`회원별 ${POINT_NAME} 잔액과 쌓인 · 쓴 내역을 보고, 직접 지급 · 차감합니다. 1P = 1원 · 테스트 계정과 직원 계정은 빠집니다.`}
      icon={Coins}
    >
      {loadError ? (
        <p className="rounded-xl bg-rose-50 px-4 py-3 text-body-3 text-rose-700">{loadError}</p>
      ) : (
        <>
          {totals && <TotalsCards totals={totals} />}

          <UseRequests sp={sp} data={useRequests} error={useError} />

          <form className="flex flex-wrap items-center gap-2" action="/admin/points" method="get">
            <input
              type="text"
              name="q"
              defaultValue={sp.q ?? ""}
              placeholder="이름 / 전화번호 검색"
              className="h-9 w-56 rounded-md border border-slate-200 bg-white px-3 text-label-1"
            />
            <button type="submit" className="h-9 rounded-md bg-brand-blue-400 px-4 text-label-1 font-semibold text-white">
              검색
            </button>
            {sp.q && (
              <Link href="/admin/points" className="text-label-2 text-slate-400">
                초기화
              </Link>
            )}
            <span className="text-label-2 text-slate-400">
              {sp.q
                ? `검색 결과 ${list.total.toLocaleString("ko-KR")}명 (포인트가 없는 회원도 나옵니다)`
                : `포인트 기록이 있거나 휴대폰 인증을 마친 회원 ${list.total.toLocaleString("ko-KR")}명 · 잔액 많은 순`}
            </span>
          </form>

          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <MemberList sp={sp} items={list.items} page={page} totalPages={totalPages} />
            <div>
              {sp.user && !detail ? (
                <p className="rounded-xl bg-white px-4 py-10 text-center text-label-1 text-slate-400 ring-1 ring-slate-200">
                  회원을 찾지 못했습니다. (일반 회원만 볼 수 있습니다)
                </p>
              ) : detail ? (
                <MemberDetail member={detail.member} ledger={detail.ledger} truncated={detail.truncated} />
              ) : (
                <p className="rounded-xl bg-white px-4 py-10 text-center text-label-1 text-slate-400 ring-1 ring-slate-200">
                  왼쪽 목록에서 회원을 고르면 쌓인 내역 · 쓴 내역과 지급 · 차감 칸이 나옵니다.
                </p>
              )}
            </div>
          </div>
        </>
      )}
    </AdminPageShell>
  );
}

type UseRequestData = { open: AdminPointUseRequestRow[]; recent: AdminPointUseRequestRow[]; openTotal: number; stale: StaleUseRequestAlert[] };

function UseRequests({
  sp,
  data,
  error,
}: {
  sp: PointsSearchParams;
  data: UseRequestData | null;
  error: string | null;
}) {
  const row = (r: AdminPointUseRequestRow, open: boolean) => {
    const place = findUsePlace(r.place);
    const targeted = sp.req === r.id.toLowerCase();
    return (
      <TableRow
        key={r.id}
        id={`use-${r.id}`}
        aria-current={targeted ? "true" : undefined}
        className={cn("text-label-1 align-top", targeted && "bg-amber-50/70 ring-2 ring-inset ring-amber-300")}
      >
        <TableCell className="font-semibold whitespace-nowrap">
          <Link href={buildHref(sp, { user: r.userId })} scroll={false} className="text-brand-blue-600 hover:underline">
            {r.memberName}
          </Link>
        </TableCell>
        <TableCell className="whitespace-nowrap">
          {place?.label ?? r.place}
          {r.certNames.length > 0 && (
            <span className="block max-w-60 font-semibold break-keep whitespace-normal text-slate-800">
              {r.certNames.join(", ")}
              {r.certNames.length > 1 && <span className="ml-1 font-normal text-slate-500">({r.certNames.length}개)</span>}
            </span>
          )}
          <span className="block text-label-2 text-slate-400">{place?.org}</span>
        </TableCell>
        <TableCell className="text-right font-semibold whitespace-nowrap tabular-nums">{formatPoints(r.amount)}</TableCell>
        <TableCell className="whitespace-nowrap text-slate-500 tabular-nums">{kstDateTime(r.createdAt)}</TableCell>
        <TableCell className="whitespace-nowrap">
          <span
            className={cn(
              "rounded-md px-1.5 py-0.5 text-label-2 font-semibold",
              r.status === "requested" ? "bg-amber-50 text-amber-700" : r.status === "used" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600",
            )}
          >
            {ADMIN_POINT_USE_STATUS_LABELS[r.status]}
          </span>
          {/* 자격증은 고른 자격증이 있는 신청만 오피스로 간다(12/10 전 신청은 이름이 없어 관리자 상담 줄로만 처리) */}
          {(r.place === "credit" || (r.place === "cert" && r.certNames.length > 0)) && (
            <PointUseOfficeStatus requestId={r.id} status={r.status} sentAt={r.officeSentAt} cancelSentAt={r.officeCancelSentAt} error={r.officeError} />
          )}
          {!open && r.decidedAt && (
            <span className="mt-0.5 block text-label-2 text-slate-400">
              {kstDateTime(r.decidedAt)}
              {r.decidedByName ? ` · ${r.decidedByName}` : ""}
            </span>
          )}
        </TableCell>
        <TableCell className="text-right">
          {open ? <PointUseDecideButtons requestId={r.id} amount={r.amount} memberName={r.memberName} /> : null}
        </TableCell>
      </TableRow>
    );
  };
  const head = (
    <TableHeader>
      <TableRow className="bg-slate-50/80 hover:bg-slate-50/80">
        <TableHead className="text-label-2">회원</TableHead>
        <TableHead className="text-label-2">쓰는 곳</TableHead>
        <TableHead className="text-right text-label-2">금액</TableHead>
        <TableHead className="text-label-2">신청일</TableHead>
        <TableHead className="text-label-2">상태</TableHead>
        <TableHead className="text-right text-label-2">처리</TableHead>
      </TableRow>
    </TableHeader>
  );
  const truncated = data ? data.openTotal > data.open.length : false;
  // 처리 전 목록은 오래된 순으로 싣기 때문에, 잘려도 오래된 신청은 모두 들어 있다(잘렸으면 "넘게"로 적는다).
  const staleSentence = data ? staleUseRequestSentence(data.stale) : null;
  const targetedFound = sp.req && data ? [...data.open, ...data.recent].some((r) => r.id.toLowerCase() === sp.req) : true;
  const targetedInRecent = sp.req && data ? data.recent.some((r) => r.id.toLowerCase() === sp.req) : false;
  return (
    <section className="space-y-2 scroll-mt-4" id="point-use-requests" aria-labelledby="point-use-requests-title">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 id="point-use-requests-title" className="text-body-1 font-bold text-slate-900">
          사용 신청{data ? ` · 처리 전 ${data.openTotal.toLocaleString("ko-KR")}건` : ""}
        </h2>
        <p className="text-label-2 text-slate-500">
          앱 &quot;{POINT_NAME} 쓰기&quot;로 들어온 신청입니다. 신청한 만큼 포인트가 잠겨 있고, 같은 내용이 취업 컨설팅 목록에도 &quot;바로취업_포인트&quot;로 올라갑니다.
          상담 뒤 사용 처리하거나, 취소해 포인트를 되돌려 주세요.
        </p>
      </div>
      {staleSentence && (
        <p role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-body-3 font-semibold text-amber-800 ring-1 ring-amber-200">
          {staleSentence}
          {truncated ? " 넘게" : ""} — 처리 전 신청은 회원 포인트를 잠가 둡니다. 상담 결과에 따라 사용 처리하거나 취소해 되돌려 주세요.
        </p>
      )}
      {sp.req && !targetedFound && !error && (
        <p className="rounded-xl bg-slate-50 px-4 py-3 text-label-1 text-slate-600 ring-1 ring-slate-200">
          취업 컨설팅에서 짚은 사용 신청이 아래 목록(처리 전 · 최근 처리 30건)에 없습니다. 이미 오래전에 처리된 신청일 수 있습니다.
        </p>
      )}
      {error ? (
        <p className="rounded-xl bg-rose-50 px-4 py-3 text-body-3 text-rose-700">{error}</p>
      ) : data ? (
        <>
          <div className="overflow-hidden rounded-xl bg-white ring-1 ring-slate-200">
            <div className="overflow-x-auto">
              <Table>
                {head}
                <TableBody>
                  {data.open.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="py-6 text-center text-slate-400">
                        처리 전 사용 신청이 없습니다.
                      </TableCell>
                    </TableRow>
                  ) : (
                    data.open.map((r) => row(r, true))
                  )}
                  {truncated && (
                    <TableRow>
                      <TableCell colSpan={6} className="py-3 text-center text-label-2 text-slate-500">
                        오래된 순으로 {ADMIN_OPEN_USE_REQUEST_LIMIT.toLocaleString("ko-KR")}건만 보입니다. 처리하면 다음 신청이 올라옵니다.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
          {data.recent.length > 0 && (
            <details className="rounded-xl bg-white ring-1 ring-slate-200" open={targetedInRecent || undefined}>
              <summary className="cursor-pointer px-4 py-3 text-label-1 font-semibold text-slate-700">
                최근 처리한 신청 {data.recent.length.toLocaleString("ko-KR")}건
              </summary>
              <div className="overflow-x-auto border-t border-slate-100">
                <Table>
                  {head}
                  <TableBody>{data.recent.map((r) => row(r, false))}</TableBody>
                </Table>
              </div>
            </details>
          )}
        </>
      ) : null}
    </section>
  );
}

function TotalsCards({ totals }: { totals: AdminPointTotals }) {
  const cards = [
    {
      label: "쌓인 총액",
      value: formatPoints(totals.earned),
      sub: `회원 ${totals.membersWithPoints.toLocaleString("ko-KR")}명 · 관리자 지급 ${formatPoints(totals.adminGranted)} 포함`,
    },
    {
      label: "쓰인 총액",
      value: formatPoints(totals.used + totals.adminDeducted),
      // totals.used 는 장부 기준이라 "사용 처리" 된 것과 처리 전 신청으로 잠긴 것을 함께 센다(DB 0115 admin_point_totals, 취소분은 빠짐)
      sub: `사용 · 신청 잠금 ${formatPoints(totals.used)} · 관리자 차감 ${formatPoints(totals.adminDeducted)}`,
    },
    { label: "기한 지나 사라짐", value: formatPoints(totals.expired), sub: "쓰지 않고 소멸된 양" },
    {
      label: "지금 잔액 합계",
      value: formatPoints(totals.balance),
      sub: `잔액이 있는 회원 ${totals.membersWithBalance.toLocaleString("ko-KR")}명`,
    },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {cards.map((c) => (
        <div key={c.label} className="rounded-xl bg-white px-4 py-4 ring-1 ring-slate-200">
          <p className="text-label-2 font-medium text-slate-500">{c.label}</p>
          <p className="mt-1.5 text-title-2 font-bold tracking-tight text-slate-900 tabular-nums">{c.value}</p>
          <p className="mt-1 text-label-2 text-slate-400">{c.sub}</p>
        </div>
      ))}
    </div>
  );
}

function MemberList({
  sp,
  items,
  page,
  totalPages,
}: {
  sp: PointsSearchParams;
  items: AdminPointMember[];
  page: number;
  totalPages: number;
}) {
  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-xl bg-white ring-1 ring-slate-200">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50/80 hover:bg-slate-50/80">
                <TableHead className="text-label-2">이름</TableHead>
                <TableHead className="text-label-2">전화번호</TableHead>
                <TableHead className="text-right text-label-2">잔액</TableHead>
                <TableHead className="text-right text-label-2">쌓인</TableHead>
                <TableHead className="text-right text-label-2">쓴</TableHead>
                <TableHead className="text-label-2">마지막 기록</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-10 text-center text-slate-400">
                    {sp.q ? "찾는 회원이 없습니다." : `아직 ${POINT_NAME} 기록이 있는 회원이 없습니다.`}
                  </TableCell>
                </TableRow>
              ) : (
                items.map((m) => {
                  const selected = sp.user === m.userId;
                  return (
                    <TableRow key={m.userId} className={cn("text-label-1", selected && "bg-brand-blue-50/60")}>
                      <TableCell className="font-semibold whitespace-nowrap">
                        <Link
                          href={buildHref(sp, { user: m.userId })}
                          scroll={false}
                          aria-current={selected ? "true" : undefined}
                          className="text-brand-blue-600 hover:underline"
                        >
                          {m.name}
                        </Link>
                        {!m.verified && <span className="ml-1.5 text-label-2 font-normal text-slate-400">인증 전</span>}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-slate-600 tabular-nums">{m.phone ? formatPhone(m.phone) : "-"}</TableCell>
                      <TableCell className="text-right font-semibold whitespace-nowrap tabular-nums">{formatPoints(m.balance)}</TableCell>
                      <TableCell className="text-right whitespace-nowrap text-slate-600 tabular-nums">{formatPoints(m.earned)}</TableCell>
                      <TableCell className="text-right whitespace-nowrap text-slate-600 tabular-nums">{formatPoints(m.spent)}</TableCell>
                      <TableCell className="whitespace-nowrap text-slate-500">{m.lastAt ? kstDate(m.lastAt) : "-"}</TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </div>
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-3 text-label-1">
          {page > 1 ? (
            <Link href={buildHref(sp, { page: String(page - 1) })} className="text-brand-blue-600 hover:underline">
              이전
            </Link>
          ) : (
            <span className="text-slate-300">이전</span>
          )}
          <span className="text-slate-500">
            {page} / {totalPages}
          </span>
          {page < totalPages ? (
            <Link href={buildHref(sp, { page: String(page + 1) })} className="text-brand-blue-600 hover:underline">
              다음
            </Link>
          ) : (
            <span className="text-slate-300">다음</span>
          )}
        </div>
      )}
    </div>
  );
}

function MemberDetail({
  member,
  ledger,
  truncated,
}: {
  member: AdminPointMember;
  ledger: AdminPointLedgerRow[];
  truncated: boolean;
}) {
  const earnedRows = ledger.filter((r) => r.amount > 0);
  const spentRows = ledger.filter((r) => r.amount < 0);
  return (
    <section className="space-y-4 rounded-xl bg-white p-4 ring-1 ring-slate-200" aria-labelledby="point-member-name">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="point-member-name" className="text-body-1 font-bold text-slate-900">
            {member.name}
            {member.isTest && (
              <span className="ml-2 rounded-md bg-rose-50 px-1.5 py-0.5 text-label-2 font-semibold text-rose-600">테스트</span>
            )}
          </h2>
          <p className="mt-0.5 text-label-2 text-slate-500">
            {member.phone ? formatPhone(member.phone) : "전화번호 없음"} · {member.verified ? "휴대폰 인증 완료" : "휴대폰 인증 전"} ·{" "}
            <Link href={`/admin/users/${member.userId}`} className="text-brand-blue-600 hover:underline">
              회원 상세
            </Link>
          </p>
        </div>
        <div className="text-right">
          <p className="text-label-2 text-slate-500">지금 쓸 수 있는 잔액</p>
          <p className="text-title-2 font-bold text-slate-900 tabular-nums">{formatPoints(member.balance)}</p>
          <p className="text-label-2 text-slate-400">
            쌓인 {formatPoints(member.earned)} · 쓴 {formatPoints(member.spent)} · 사라진 {formatPoints(member.expired)}
          </p>
        </div>
      </div>

      <PointAdjustForm key={member.userId} userId={member.userId} balance={member.balance} verified={member.verified} />

      {truncated && (
        <p className="text-label-2 text-amber-700">기록이 많아 최근 줄만 보입니다. 위 합계는 전체 기록 기준입니다.</p>
      )}

      <LedgerTable title={`쌓인 내역 (${earnedRows.length.toLocaleString("ko-KR")}건)`} rows={earnedRows} kind="earned" />
      <LedgerTable title={`쓴 내역 (${spentRows.length.toLocaleString("ko-KR")}건)`} rows={spentRows} kind="spent" />
    </section>
  );
}

function LedgerTable({ title, rows, kind }: { title: string; rows: AdminPointLedgerRow[]; kind: "earned" | "spent" }) {
  return (
    <div>
      <h3 className="mb-2 text-body-2 font-bold text-slate-900">{title}</h3>
      <div className="max-h-[420px] overflow-auto rounded-lg ring-1 ring-slate-200">
        <Table>
          <TableHeader>
            <TableRow className="bg-slate-50/80 hover:bg-slate-50/80">
              <TableHead className="text-label-2">날짜</TableHead>
              <TableHead className="text-label-2">사유</TableHead>
              <TableHead className="text-right text-label-2">금액</TableHead>
              <TableHead className="text-label-2">{kind === "earned" ? "남은 양 · 기한" : "처리"}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} className="py-6 text-center text-slate-400">
                  {kind === "earned" ? "쌓인 내역이 없습니다." : "쓴 내역이 없습니다."}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((r) => {
                return (
                  <TableRow key={r.id} className="text-label-1 align-top">
                    <TableCell className="whitespace-nowrap text-slate-500 tabular-nums">{kstDateTime(r.createdAt)}</TableCell>
                    <TableCell className="min-w-40 break-keep">
                      <span className="font-medium text-slate-800">{r.label}</span>
                      {r.memo && <span className="block text-label-2 text-slate-500">사유: {r.memo}</span>}
                      {kind === "earned" && r.createdByName && (
                        <span className="block text-label-2 text-slate-400">처리: {r.createdByName}</span>
                      )}
                    </TableCell>
                    <TableCell
                      className={cn(
                        "text-right font-semibold whitespace-nowrap tabular-nums",
                        kind === "earned" ? "text-brand-blue-600" : "text-rose-600",
                      )}
                    >
                      {kind === "earned" ? "+" : ""}
                      {formatPoints(r.amount)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-label-2 text-slate-500">
                      {kind === "earned" ? (
                        r.reason === POINT_USE_REASONS.cancel && r.remaining === 0 ? (
                          <span className="text-slate-400">원래 적립분으로 되돌림</span>
                        ) : r.expired ? (
                          r.remaining > 0 ? (
                            <span className="text-slate-400">{formatPoints(r.remaining)} 소멸</span>
                          ) : (
                            <span className="text-slate-400">다 씀 · 기한 지남</span>
                          )
                        ) : (
                          <>
                            {r.remaining === r.amount ? "그대로" : `${formatPoints(r.remaining)} 남음`}
                            {r.expiresAt ? ` · ${kstDate(r.expiresAt)}까지` : ""}
                          </>
                        )
                      ) : (
                        (r.createdByName ?? "자동")
                      )}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

export const dynamic = "force-dynamic";
