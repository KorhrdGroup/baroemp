"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppFlatArt } from "./app-template-art";
import { Check, ChevronLeft, Eye, Loader2, Plus, Sparkles, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { AiReportBox } from "@/features/ai-report/ai-report-box";
import type { Region, ResumeDetail, ResumeSectionCode, ResumeEducation, ResumeExperience, ResumeQualification, ResumeSkill, ResumeTraining } from "@/types";
import { REGION_LABELS } from "@/lib/labels";
import { formatPhoneInput } from "@/lib/utils/phone";
import { SKILL_PICKS } from "@/lib/resume/skill-picks";
import { calculateResumeCompleteness, isSectionFilled, resumeSectionLabel } from "@/lib/resume/completeness";
import { appEditSections, dropEmptyNewRows, removedSections, toMonth, toSaveInput, withSection, withoutSection } from "@/lib/app-shell/resume-view";
import { generateCareerSummaryAiAction, rewriteResumeSectionAiAction, saveResumeAction, uploadResumePhotoAction } from "@/features/resume/resume-actions";
import { shrinkPhoto } from "@/lib/resume/shrink-photo";
import { AppResumePrintCopy, AppResumePreviewSheet } from "./app-resume-preview";
import { AppMailAddressDialog } from "./app-mail-address-dialog";
import { APP_PDF_WORKING, saveAppPdf } from "./app-pdf";
import { useAiConsent } from "@/features/ai-consent/ai-consent-dialog";

/*
  앱 이력서 고치기(확정안 resume.tsx ResumeEdit, 12/9 3e76011). (site)/resume/[id]/edit/page.tsx 가 앱 요청일 때만 그린다. 웹 편집기는 그대로.
  - 머리(위로 밀어도 남음): ← 이력서 · 저장 상태, 완성도 막대, "남은 곳" 단추(누르면 그 구역으로)
  - 제목 → 구역 카드(이 이력서가 담은 구역, 미리보기 · 인쇄와 같은 순서): 구역마다 채움 표시, 필수(기본정보 · 경력)는 빨강 딱지
    경력 · 학력 · 자격 · 교육은 더하고 뺄 수 있고, 스킬은 알약으로 더하고 뺀다. 한 줄 소개 "내 경력으로 문장 만들기", 경력 "AI 다듬기"
  - 아래 붙은 줄: 미리보기 · 저장하기(고친 게 없으면 "저장했어요", 눌리지 않음)
  완성도 · 채움은 웹과 같은 계산(calculateResumeCompleteness · isSectionFilled), 저장은 같은 액션(saveResumeAction, 본인 것만).
  확정안에 더한 것: 이메일(기본정보 채움에 필요) · 학력 · 교육 구역(양식이 담은 경우, 완성도에 들어간다) · "경력이 없어요" · 다닌 기간은 연월 두 칸 · 희망 지역은 고르기.
  증명사진은 기본정보 맨 위에서 넣고 뺀다(확정안 미리보기의 사진 칸과 같은 크기, 웹 편집기와 같은 올리기 · 브라우저에서 줄여 보냄).
  앱에 칸이 없는 것(주소 · 생년월일 · 성별 · 부서 · 직책 · 성과 · 전공 · 봉사 · 수상 · 구역 넣고 빼기 · 순서 · 점검 기준)은 저장 때 그대로 보낸다(지워지지 않음) — 웹 편집에서 고친다.
*/

const EDUCATION_TYPES = ["고등학교", "전문대학(2·3년)", "대학교(4년)", "대학원(석사)", "대학원(박사)"];
const GRADUATION_STATUSES = ["졸업", "졸업예정", "재학중", "휴학", "중퇴", "수료"];
/** 필수 딱지(확정안: 기본정보 · 경력) */
const MUST = new Set(["BASIC_INFO", "EXPERIENCE"]);

let seq = 0;
const newId = (p: string) => `new-${p}-${++seq}`;

export function AppResumeEdit({
  initialDetail,
  applyJob,
  canMail,
  mailTo: initialMailTo,
  mailSuggest,
}: {
  initialDetail: ResumeDetail;
  applyJob?: { id: string; companyName: string } | null;
  canMail?: boolean;
  /** 이력서를 받을 확인된 메일(lib/resume/resume-mail resumeMailRecipient). 없으면 "내 메일로 보내기"가 먼저 메일 적기 → 확인 번호를 띄운다 */
  mailTo?: string | null;
  /** 메일 적기 창에 미리 채울 주소(이메일 가입 회원의 로그인 메일 — 확인 전이라 받는 곳으로는 쓰지 않는다) */
  mailSuggest?: string | null;
}) {
  const router = useRouter();
  const [detail, setDetail] = useState(initialDetail);
  const [savedJson, setSavedJson] = useState(() => JSON.stringify(toSaveInput(initialDetail)));
  const [saving, startSave] = useTransition();
  const [ai, startAi] = useTransition();
  // AI 단추를 처음 누르면 외부 AI 전송 동의 시트(취소하면 null → 아무 일 없이 멈춘다)
  const consent = useAiConsent("app");
  // AI 문장 만들기 앞의 저장도 "저장하는 중"으로 친다(그 동안 입력을 막고 머리 상태도 같게)
  const [preSaving, setPreSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
  const locked = saving || preSaving;
  const [aiTarget, setAiTarget] = useState<string | null>(null);
  // 마지막 AI 결과(그 칸 아래에 "AI 결과 신고"를 둔다, 스토어 정책). where: "intro" 또는 경력 줄 id
  const [aiOut, setAiOut] = useState<{ where: string; text: string } | null>(null);
  const [message, setMessage] = useState<{ text: string; bad?: boolean; warn?: boolean; go?: string } | null>(null);
  const [preview, setPreview] = useState(false);
  // 앱 인쇄창(새 앱 빌드)으로 찍을 인쇄 전용 사본. 지금 적은 값(웹 편집기 인쇄와 같다)
  const [printCopy, setPrintCopy] = useState<ResumeDetail | null>(null);
  const [skillText, setSkillText] = useState("");
  // 내 메일로 보내기: 보내는 중 · 다 보낸 뒤 팝업(받는 주소)
  const [mailing, setMailing] = useState(false);
  const [mailed, setMailed] = useState<string | null>(null);
  const [mailTo, setMailTo] = useState<string | null>(initialMailTo ?? null);
  // 받을 메일 적기 → 확인 번호 창(받을 메일이 없거나 "다른 메일로 받기")
  const [askAddress, setAskAddress] = useState(false);

  const r = detail.resume;
  const dirty = JSON.stringify(toSaveInput(detail)) !== savedJson;
  const sections = useMemo(() => appEditSections(r.sectionCodes, detail.template?.sections), [r.sectionCodes, detail.template?.sections]);
  // 완성도 · 채움은 방금 더한 빈 줄을 뺀 값으로 센다(빈 줄만 더하면 저장되지 않으므로 "채움"이 되면 안 된다)
  const counted = useMemo(() => dropEmptyNewRows(detail), [detail]);
  const { score: done, missing } = calculateResumeCompleteness(counted);

  const go = (k: string) => document.getElementById(`sec-${k}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  // AI 점검 결과의 "고치러 가기"(?go=구역)로 왔으면 그 구역으로
  useEffect(() => {
    const k = new URLSearchParams(window.location.search).get("go");
    if (!k) return;
    const t = setTimeout(() => document.getElementById(`sec-${k}`)?.scrollIntoView({ block: "start" }), 120);
    return () => clearTimeout(t);
  }, []);

  const setResume = (patch: Partial<ResumeDetail["resume"]>) => setDetail((d) => ({ ...d, resume: { ...d.resume, ...patch } }));
  type ListKey = "experiences" | "educations" | "qualifications" | "trainings" | "skills";
  const patchRow = <K extends ListKey>(key: K, id: string, patch: Partial<ResumeDetail[K][number]>) =>
    setDetail((d) => ({ ...d, [key]: (d[key] as { id: string }[]).map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
  const removeRow = (key: ListKey, id: string) => setDetail((d) => ({ ...d, [key]: (d[key] as { id: string }[]).filter((x) => x.id !== id) }));
  const addRow = <K extends ListKey>(key: K, row: ResumeDetail[K][number]) => setDetail((d) => ({ ...d, [key]: [...d[key], row] }));

  const save = async (): Promise<ResumeDetail> => {
    const saved = await saveResumeAction(toSaveInput(detail));
    setDetail(saved);
    setSavedJson(JSON.stringify(toSaveInput(saved)));
    return saved;
  };
  const onSave = () => {
    setMessage(null);
    startSave(async () => {
      try {
        const was = r.completeness ?? 0;
        const saved = await save();
        /*
          저장한 뒤 무엇이 남았는지 알려 준다(12/10 피드백: 다 썼다고 생각하고 눌렀는데 아무 일도 없어 보였다).
          - 빈 곳이 남았으면: 어디가 비었는지 + 그곳으로 가는 단추
          - 이번 저장으로 100%가 됐으면: 누르지 않아도 미리보기를 연다
        */
        const left = calculateResumeCompleteness(saved).missing;
        const applyNote = applyJob ? ` 이제 ${applyJob.companyName}에 지원할 수 있어요.` : "";
        if (left.length > 0) {
          const names = left.slice(0, 3).map((m) => sectionLabel(String(m.section))).join(" · ");
          setMessage({
            text: `저장했어요 · 완성도 ${saved.resume.completeness}%. 아직 ${names}${left.length > 3 ? ` 등 ${left.length}곳` : ""}이 비어 있어요.${applyNote}`,
            go: String(left[0].section),
            warn: true,
          });
        } else {
          setMessage({ text: `저장했어요 · 이력서를 다 채웠어요!${applyNote}` });
          if (was < 100) setPreview(true);
        }
      } catch (err) {
        // 운영에서는 서버 오류 글이 영어 안내로 바뀌어 보이므로 늘 같은 한국어 안내를 띄운다
        console.error(err);
        setMessage({ text: "저장하지 못했어요. 잠시 뒤 다시 해 주세요.", bad: true });
      }
    });
  };

  // 내 메일로 보내기: 서버가 저장된 이력서를 보내므로 고친 것이 있으면 먼저 저장한다. 끝나면 성공 팝업 → 다음 할 일로
  const onMail = async (to: string | null = mailTo) => {
    setMessage(null);
    // 받을 확인된 메일이 없으면 먼저 적고 확인한다(확인되면 이어서 보낸다)
    if (!to) {
      setPreview(false);
      setAskAddress(true);
      return;
    }
    setMailing(true);
    // 미리보기가 닫힌 채 보낼 때(메일 확인 직후)도 보내는 중임을 보인다
    setMessage({ text: "이력서를 PDF로 만들어 메일로 보내는 중이에요. 잠시만 기다려 주세요." });
    try {
      if (dirty) {
        try {
          await save();
        } catch (err) {
          console.error(err);
          setPreview(false);
          setMessage({ text: "고친 내용을 저장하지 못해 보내지 않았어요. 저장하기를 다시 눌러 주세요.", bad: true });
          return;
        }
      }
      // 서버가 이력서를 PDF 로 찍어 보내므로 몇 초 걸린다(app/api/resume/[id]/mail)
      const res = (await fetch(`/api/resume/${encodeURIComponent(r.id)}/mail`, { method: "POST" }).then((x) => x.json())) as
        | { ok: true; email: string }
        | { ok: false; reason: "login" | "not-found" | "no-email" | "unavailable" | "too-many" | "too-big" | "failed" };
      if (res.ok) {
        setPreview(false);
        setMessage(null);
        setMailed(res.email);
      } else {
        setPreview(false);
        if (res.reason === "no-email") {
          setMessage(null);
          setMailTo(null);
          setAskAddress(true);
          return;
        }
        setMessage(
          res.reason === "too-big"
              ? { text: "이력서 파일이 너무 커요. 증명사진을 다시 올린 뒤 보내 주세요.", go: "BASIC_INFO", warn: true }
              : res.reason === "too-many"
              ? { text: "메일을 여러 번 보냈어요. 잠시 뒤에(많이 보냈다면 내일) 다시 해 주세요.", warn: true }
              : res.reason === "login"
                ? { text: "로그인이 풀렸어요. 다시 로그인한 뒤 눌러 주세요.", bad: true }
                : { text: "지금은 메일로 보낼 수 없어요. 잠시 뒤 다시 해 주세요.", bad: true },
        );
      }
    } catch (err) {
      console.error(err);
      setPreview(false);
      setMessage({ text: "메일을 보내지 못했어요. 잠시 뒤 다시 해 주세요.", bad: true });
    } finally {
      setMailing(false);
    }
  };

  // 증명사진 올리기: 휴대폰 사진(2~5MB)은 서버 액션 한도(1MB)를 넘으므로 줄여 보낸다. 올린 뒤 저장하기를 눌러야 이력서에 남는다(웹과 같다)
  const onPhoto = async (file: File | undefined) => {
    if (!file) return;
    setMessage(null);
    setUploadingPhoto(true);
    try {
      let small: File;
      try {
        small = await shrinkPhoto(file);
      } catch {
        setMessage({ text: "사진을 읽지 못했어요. 다른 사진으로 다시 골라 주세요.", bad: true });
        return;
      }
      const fd = new FormData();
      fd.append("file", small);
      const { url } = await uploadResumePhotoAction(r.id, fd);
      setResume({ photoUrl: url });
      setMessage({ text: "사진을 넣었어요. 저장하기를 눌러야 이력서에 남아요." });
    } catch (err) {
      console.error(err);
      setMessage({ text: "사진을 올리지 못했어요. 잠시 뒤 다시 해 주세요.", bad: true });
    } finally {
      setUploadingPhoto(false);
    }
  };

  // 한 줄 소개 만들기: 서버가 저장된 경력 · 자격 · 스킬을 읽으므로 먼저 저장한다(웹 편집기와 같다)
  const makeIntro = () => {
    setMessage(null);
    setAiTarget("intro");
    startAi(async () => {
      try {
        if (dirty) {
          setPreSaving(true);
          try {
            await save();
          } finally {
            setPreSaving(false);
          }
        }
        const res = await consent.withAiConsent(() => generateCareerSummaryAiAction(r.id));
        if (!res) return;
        setResume({ summary: res.summary });
        setAiOut({ where: "intro", text: res.summary });
        setMessage({ text: "AI가 문장을 만들었어요. 확인하고 저장해 주세요." });
      } catch {
        setMessage({ text: "문장을 만들지 못했어요. 잠시 뒤 다시 해 주세요.", bad: true });
      } finally {
        setAiTarget(null);
      }
    });
  };
  // 담당업무 다듬기: 다른 AI 단추(웹 다듬기 · 앱 자소서 다듬기)와 같게 먼저 저장한다 — 동의 창 등으로 화면을 떠나도 적은 내용이 남게.
  // 저장하면 줄 번호(id)가 새로 매겨지므로, 저장 뒤에는 같은 자리(빈 새 줄을 뺀 순서)의 줄에 결과를 넣는다.
  const polish = (e: ResumeExperience) => {
    setMessage(null);
    setAiTarget(e.id);
    startAi(async () => {
      try {
        let targetId = e.id;
        if (dirty) {
          const at = dropEmptyNewRows(detail).experiences.findIndex((x) => x.id === e.id);
          setPreSaving(true);
          try {
            const saved = await save();
            targetId = saved.experiences[at]?.id ?? e.id;
            setAiTarget(targetId);
          } finally {
            setPreSaving(false);
          }
        }
        const res = await consent.withAiConsent(() =>
          rewriteResumeSectionAiAction({
            resumeId: r.id,
            sectionLabel: `${e.companyName ?? ""} 담당업무`,
            originalText: e.responsibilities ?? "",
            roleContext: [e.companyName, e.position].filter(Boolean).join(" "),
          }),
        );
        if (!res) return;
        patchRow("experiences", targetId, { responsibilities: res.rewrittenText });
        setAiOut({ where: targetId, text: res.rewrittenText });
        setMessage({ text: "AI가 다듬었어요. 확인하고 저장해 주세요." });
      } catch {
        setMessage({ text: "다듬지 못했어요. 잠시 뒤 다시 해 주세요.", bad: true });
      } finally {
        setAiTarget(null);
      }
    });
  };
  const addSkill = () => {
    const s = skillText.trim();
    if (s && !detail.skills.some((x) => x.name === s)) addRow("skills", { id: newId("skill"), resumeId: r.id, name: s, orderIndex: detail.skills.length } satisfies ResumeSkill);
    setSkillText("");
  };

  const field = "mt-1.5 h-13 w-full rounded-xl border border-slate-300 bg-white px-4 text-body-1 text-slate-900 placeholder:text-slate-400";
  const area = "mt-1.5 w-full rounded-xl border border-slate-300 px-4 py-3 text-body-1 text-slate-900 placeholder:text-slate-400";
  const label = "block text-body-2 font-medium text-slate-700";

  /* 앱에서는 "보유 스킬"을 "할 수 있는 일"로 부른다(12/10 피드백: 중장년에게 스킬은 낯선 말). 웹 · PDF 이름은 그대로 */
  const sectionLabel = (key: string) => (key === "SKILLS" ? "할 수 있는 일" : resumeSectionLabel(key));
  /* 항목 빼기 · 다시 담기(12/10 피드백: 처음에 골랐지만 막상 쓸 것이 없는 항목). 필수(기본정보 · 경력)는 뺄 수 없다.
     뺀 항목은 이력서에 나오지 않고 완성도에도 세지 않는다(웹 "항목 고르기"와 같다). 적어 둔 내용은 지우지 않아 다시 담으면 돌아온다. 저장하기를 눌러야 남는다 */
  const tplSections = detail.template?.sections;
  const dropSection = (key: string) => {
    setResume({ sectionCodes: withoutSection(key as ResumeSectionCode, r.sectionCodes, tplSections) });
    setMessage({ text: `${sectionLabel(key)} 항목을 이력서에서 뺐어요. 맨 아래에서 다시 담을 수 있어요.` });
  };
  const addSection = (key: string) => {
    setResume({ sectionCodes: withSection(key as ResumeSectionCode, r.sectionCodes, tplSections) });
    setMessage(null);
    setTimeout(() => go(key), 80);
  };
  const dropped = removedSections(r.sectionCodes, tplSections);
  const card = (key: string, children: React.ReactNode) => {
    const filled = isSectionFilled(key, counted);
    return (
      // 큰 글씨: 머리의 "남은 곳" 알약이 한 줄에 덜 들어가 머리가 길어진다 — 구역으로 내려갈 때 제목이 머리 밑에 숨지 않게 더 띄운다
      <section key={key} id={`sec-${key}`} className="scroll-mt-40 bg-white px-5 py-7 [html[data-ah-big]_&]:scroll-mt-48 [html[data-ah-big]_&]:py-6">
        <h2 className="flex items-center gap-1.5 text-title-3 font-semibold text-slate-900">
          {sectionLabel(key)}
          {MUST.has(key) && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-body-3 font-semibold text-rose-600">필수</span>}
          {/* 채움은 제목 옆 라벨로(12/10: 오른쪽 "이 항목 안 쓰기" 옆에 있으면 헷갈린다). 필수인데 비어 있으면 오른쪽에 "비어 있어요" */}
          {filled && (
            <span className="flex shrink-0 items-center gap-0.5 rounded-full bg-blue-50 px-2 py-0.5 text-body-3 font-semibold text-baro-blue">
              <Check className="size-3.5" strokeWidth={3} aria-hidden />
              채움
            </span>
          )}
          <span className="ml-auto shrink-0 text-body-3 font-semibold text-slate-500">{!filled && MUST.has(key) ? "비어 있어요" : null}</span>
          {/* 항목 빼기: 뺄 수 있는 항목은 제목 줄 오른쪽에(비어 있으면 "비어 있어요" 자리). 필수는 뺄 수 없다 */}
          {!MUST.has(key) && (
            <button
              type="button"
              aria-label={`${sectionLabel(key)} 항목 안 쓰기`}
              onClick={() => dropSection(key)}
              className="-my-1 flex h-9 shrink-0 items-center gap-0.5 rounded-full bg-slate-100 pr-3 pl-2 text-body-3 font-medium text-slate-700"
            >
              <X className="size-4" aria-hidden />
              이 항목 안 쓰기
            </button>
          )}
        </h2>
        <div className="mt-5 space-y-4">{children}</div>
      </section>
    );
  };
  const aiButton = (text: string, target: string, onClick: () => void) => (
    <button type="button" onClick={onClick} disabled={ai || saving} aria-busy={aiTarget === target} className="flex h-11 items-center gap-1 rounded-xl bg-baro-blue-50 px-3.5 text-body-2 font-semibold text-baro-blue disabled:opacity-60">
      <Sparkles className="size-4" aria-hidden />
      {aiTarget === target ? "AI가 쓰는 중…" : text}
    </button>
  );
  const addButton = (text: string, onClick: () => void) => (
    <button type="button" onClick={onClick} className="flex h-13 w-full items-center justify-center gap-1 rounded-xl border border-dashed border-slate-300 text-body-1 font-medium text-slate-700">
      <Plus className="size-5" aria-hidden />
      {text}
    </button>
  );
  const rowHead = (text: string, onRemove: () => void) => (
    <p className="flex items-center justify-between text-body-2 font-semibold text-slate-500">
      {text}
      <button type="button" aria-label={`${text} 빼기`} onClick={onRemove} className="-mr-2 flex size-10 items-center justify-center rounded-full text-slate-500">
        <X className="size-5" aria-hidden />
      </button>
    </p>
  );
  const rows = <T extends { id: string }>(list: T[], render: (x: T, i: number) => React.ReactNode) =>
    list.map((x, i) => (
      <div key={x.id} className={cn("space-y-4", i > 0 && "border-t border-slate-100 pt-5")}>
        {render(x, i)}
      </div>
    ));

  const cards: Record<string, () => React.ReactNode> = {
    BASIC_INFO: () =>
      card(
        "BASIC_INFO",
        <>
          {/* 증명사진(미리보기 종이의 사진 칸과 같은 3:4). 사진을 누르면 고르기 · 바꾸기 */}
          <div className="flex items-center gap-4">
            <input
              ref={photoInput}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                void onPhoto(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => photoInput.current?.click()}
              disabled={uploadingPhoto}
              aria-label={r.photoUrl ? "증명사진 바꾸기" : "증명사진 넣기"}
              className="relative flex h-32 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-100 text-slate-500 ring-1 ring-slate-200"
            >
              {r.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={r.photoUrl} alt="" className="size-full object-cover" />
              ) : uploadingPhoto ? (
                <Loader2 className="size-6 animate-spin" aria-hidden />
              ) : (
                <span className="flex flex-col items-center gap-1 text-body-3 font-medium">
                  <Plus className="size-6" aria-hidden />
                  사진
                </span>
              )}
              {r.photoUrl && uploadingPhoto && (
                <span className="absolute inset-0 flex items-center justify-center bg-white/70">
                  <Loader2 className="size-6 animate-spin" aria-hidden />
                </span>
              )}
            </button>
            <div className="min-w-0 space-y-1">
              <p className="text-body-1 font-semibold text-slate-900">증명사진</p>
              <p className="text-body-3 break-keep text-slate-600">{uploadingPhoto ? "사진을 올리는 중이에요…" : "넣지 않아도 괜찮아요"}</p>
              <div className="flex gap-1">
                <button type="button" onClick={() => photoInput.current?.click()} disabled={uploadingPhoto} className="-ml-2 h-10 px-2 text-body-2 font-semibold text-baro-blue">
                  {r.photoUrl ? "바꾸기" : "넣기"}
                </button>
                {r.photoUrl && (
                  <button type="button" onClick={() => setResume({ photoUrl: "" })} disabled={uploadingPhoto} className="h-10 px-2 text-body-2 font-medium text-slate-600">
                    빼기
                  </button>
                )}
              </div>
            </div>
          </div>
          <label className={label}>
            이름
            <input value={r.name ?? ""} onChange={(e) => setResume({ name: e.target.value })} autoComplete="name" className={field} />
          </label>
          <label className={label}>
            전화번호
            <input value={r.phone ?? ""} onChange={(e) => setResume({ phone: formatPhoneInput(e.target.value) })} inputMode="tel" autoComplete="tel" placeholder="010-0000-0000" className={field} />
          </label>
          <label className={label}>
            이메일
            <input value={r.email ?? ""} onChange={(e) => setResume({ email: e.target.value })} type="email" inputMode="email" autoComplete="email" className={field} />
          </label>
          <label className={label}>
            희망직무
            <input value={r.desiredJobTitle ?? ""} onChange={(e) => setResume({ desiredJobTitle: e.target.value })} placeholder="예: 요양보호사" className={field} />
          </label>
          <label className={label}>
            희망근무지역
            <select value={r.desiredRegion ?? ""} onChange={(e) => setResume({ desiredRegion: e.target.value })} className={cn(field, "ah-select")}>
              <option value="">고르지 않음</option>
              {(Object.keys(REGION_LABELS) as Region[]).map((k) => (
                <option key={k} value={k}>
                  {REGION_LABELS[k]}
                </option>
              ))}
            </select>
          </label>
        </>,
      ),
    SUMMARY: () =>
      card(
        "SUMMARY",
        <>
          <textarea
            value={r.summary ?? ""}
            onChange={(e) => setResume({ summary: e.target.value })}
            rows={3}
            aria-label="한 줄 소개"
            placeholder="예) 사무 · 고객응대 경력 8년, 사회복지 분야로 직무를 바꾸려는 지원자"
            className="w-full rounded-xl border border-slate-300 px-4 py-3 text-body-1 text-slate-900 placeholder:text-slate-400"
          />
          {/* AI 는 위에 적은 경력을 읽어 문장을 만든다. 경력이 비어 있으면 쓸 것이 없어 사과문이 돌아오므로(12/10) 단추 대신 안내를 보인다 */}
          {detail.experiences.some((c) => (c.companyName ?? "").trim() || (c.responsibilities ?? "").trim()) ? (
            <>
              <p className="text-body-2 break-keep text-slate-700">위에 적은 경력으로 AI가 소개 문장을 만들어 드려요.</p>
              {aiButton("내 경력으로 문장 만들기", "intro", makeIntro)}
              {aiOut?.where === "intro" && <AiReportBox key={aiOut.text} feature="resume_summary" excerpt={aiOut.text} />}
            </>
          ) : (
            <p className="rounded-xl bg-baro-field px-4 py-3 text-body-2 break-keep text-slate-700">위 경력을 먼저 적으면, 그 내용으로 AI가 소개 문장을 만들어 드려요. 직접 적으셔도 돼요.</p>
          )}
        </>,
      ),
    EXPERIENCE: () =>
      card(
        "EXPERIENCE",
        <>
          {rows(detail.experiences, (c, i) => (
            <>
              {rowHead(`경력 ${i + 1}`, () => removeRow("experiences", c.id))}
              <label className={label}>
                회사명
                <input value={c.companyName ?? ""} onChange={(e) => patchRow("experiences", c.id, { companyName: e.target.value })} placeholder="예: ○○요양원" className={field} />
              </label>
              <fieldset>
                <legend className={label}>다닌 기간</legend>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  <input type="month" aria-label={`경력 ${i + 1} 시작 연월`} value={toMonth(c.startDate)} onChange={(e) => patchRow("experiences", c.id, { startDate: e.target.value })} className={cn(field, "mt-0 min-w-0")} />
                  <input
                    type="month"
                    aria-label={`경력 ${i + 1} 끝 연월`}
                    disabled={c.isCurrent}
                    value={c.isCurrent ? "" : toMonth(c.endDate)}
                    onChange={(e) => patchRow("experiences", c.id, { endDate: e.target.value })}
                    className={cn(field, "mt-0 min-w-0 disabled:bg-baro-field")}
                  />
                </div>
                <label className="mt-2 flex h-10 items-center gap-2 text-body-2 font-medium text-slate-700">
                  <input type="checkbox" checked={c.isCurrent} onChange={(e) => patchRow("experiences", c.id, { isCurrent: e.target.checked })} className="size-5 accent-baro-blue" />
                  지금 다니고 있어요
                </label>
              </fieldset>
              <label className={label}>
                어떤 일을 하셨나요?
                <textarea value={c.responsibilities ?? ""} onChange={(e) => patchRow("experiences", c.id, { responsibilities: e.target.value })} rows={3} placeholder="예: 어르신 식사 · 목욕 · 이동 돕기" className={area} />
              </label>
              {c.responsibilities?.trim() && aiButton("AI 다듬기", c.id, () => polish(c))}
              {aiOut?.where === c.id && <AiReportBox key={aiOut.text} feature="resume_rewrite" excerpt={aiOut.text} />}
            </>
          ))}
          {addButton("경력 더하기", () => {
            addRow("experiences", { id: newId("exp"), resumeId: r.id, companyName: "", isCurrent: false, orderIndex: detail.experiences.length } satisfies ResumeExperience);
            if (r.hasNoWorkExperience) setResume({ hasNoWorkExperience: false });
          })}
          {/* 경력이 없다고 밝힌 것도 답이다(완성도가 끝까지 오른다, 웹과 같다). 적은 경력이 없을 때만 */}
          {detail.experiences.length === 0 && (
            <label className="flex h-11 items-center gap-2 px-1 text-body-2 font-medium text-slate-700">
              <input type="checkbox" checked={r.hasNoWorkExperience ?? false} onChange={(e) => setResume({ hasNoWorkExperience: e.target.checked })} className="size-5 accent-baro-blue" />
              경력이 없어요
            </label>
          )}
        </>,
      ),
    EDUCATION: () =>
      card(
        "EDUCATION",
        <>
          {rows(detail.educations, (ed, i) => (
            <>
              {rowHead(`학력 ${i + 1}`, () => removeRow("educations", ed.id))}
              <label className={label}>
                학교 구분
                <select value={ed.educationType ?? ""} onChange={(e) => patchRow("educations", ed.id, { educationType: e.target.value || undefined })} className={cn(field, "ah-select")}>
                  <option value="">고르지 않음</option>
                  {/* 웹에서 고른 검정고시 등 목록 밖 값도 그대로 보이게 */}
                  {[...EDUCATION_TYPES, ...(ed.educationType && !EDUCATION_TYPES.includes(ed.educationType) ? [ed.educationType] : [])].map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
              <label className={label}>
                학교 이름
                <input value={ed.schoolName ?? ""} onChange={(e) => patchRow("educations", ed.id, { schoolName: e.target.value })} placeholder="예: ○○고등학교" className={field} />
              </label>
              {/* 큰 글씨: 두 칸이 좁아 "고르지 않음"이 잘려 한 칸씩 */}
              <div className="grid grid-cols-2 gap-2 [html[data-ah-big]_&]:grid-cols-1 [html[data-ah-big]_&]:gap-4">
                <label className={label}>
                  졸업 상태
                  <select value={ed.graduationStatus ?? ""} onChange={(e) => patchRow("educations", ed.id, { graduationStatus: e.target.value || undefined })} className={cn(field, "ah-select")}>
                    <option value="">고르지 않음</option>
                    {GRADUATION_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={cn(label, "min-w-0")}>
                  졸업 연월
                  <input type="month" value={toMonth(ed.graduationDate)} onChange={(e) => patchRow("educations", ed.id, { graduationDate: e.target.value })} className={field} />
                </label>
              </div>
            </>
          ))}
          {addButton("학력 더하기", () => addRow("educations", { id: newId("edu"), resumeId: r.id, schoolName: "", orderIndex: detail.educations.length } satisfies ResumeEducation))}
        </>,
      ),
    QUALIFICATION: () =>
      card(
        "QUALIFICATION",
        <>
          {rows(detail.qualifications, (q, i) => (
            <>
              {rowHead(`자격 ${i + 1}`, () => removeRow("qualifications", q.id))}
              <label className={label}>
                자격명
                <input value={q.name ?? ""} onChange={(e) => patchRow("qualifications", q.id, { name: e.target.value })} placeholder="예: 요양보호사 1급" className={field} />
              </label>
              <label className={label}>
                취득 연월
                <input type="month" value={toMonth(q.acquiredAt)} onChange={(e) => patchRow("qualifications", q.id, { acquiredAt: e.target.value })} className={field} />
              </label>
            </>
          ))}
          {addButton("자격 더하기", () => addRow("qualifications", { id: newId("qual"), resumeId: r.id, name: "", orderIndex: detail.qualifications.length } satisfies ResumeQualification))}
        </>,
      ),
    TRAINING: () =>
      card(
        "TRAINING",
        <>
          {rows(detail.trainings, (t, i) => (
            <>
              {rowHead(`교육 ${i + 1}`, () => removeRow("trainings", t.id))}
              <label className={label}>
                과정명
                <input value={t.courseName ?? ""} onChange={(e) => patchRow("trainings", t.id, { courseName: e.target.value })} placeholder="예: 요양보호사 양성과정" className={field} />
              </label>
              <label className={label}>
                교육기관
                <input value={t.institution ?? ""} onChange={(e) => patchRow("trainings", t.id, { institution: e.target.value })} placeholder="예: ○○요양보호사교육원" className={field} />
              </label>
            </>
          ))}
          {addButton("교육 더하기", () => addRow("trainings", { id: newId("train"), resumeId: r.id, courseName: "", orderIndex: detail.trainings.length } satisfies ResumeTraining))}
        </>,
      ),
    SKILLS: () =>
      card(
        "SKILLS",
        <>
          {/* 적지 않고 눌러서 고른다(12/10 피드백). 누르면 담기고 다시 누르면 빠진다. 목록에 없는 일은 아래 칸에 직접 */}
          <div>
            <p className="text-body-2 font-medium text-slate-700">해 본 일, 할 수 있는 일을 모두 눌러 주세요</p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {SKILL_PICKS.map((name) => {
                const held = detail.skills.find((x) => x.name === name);
                return (
                  <li key={name}>
                    <button
                      type="button"
                      aria-pressed={!!held}
                      onClick={() => (held ? removeRow("skills", held.id) : addRow("skills", { id: newId("skill"), resumeId: r.id, name, orderIndex: detail.skills.length } satisfies ResumeSkill))}
                      className={cn(
                        "flex h-11 items-center rounded-full border px-4 text-body-2 font-medium",
                        held ? "border-baro-blue bg-blue-50 text-baro-blue" : "border-slate-300 bg-white text-slate-800",
                      )}
                    >
                      {name}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
          {detail.skills.some((s) => !SKILL_PICKS.includes(s.name)) && (
            <ul className="flex flex-wrap gap-2">
              {detail.skills.filter((s) => !SKILL_PICKS.includes(s.name)).map((s) => (
                <li key={s.id} className="flex items-center gap-0.5 rounded-full bg-slate-100 py-1 pr-1 pl-3 text-body-2 font-medium text-slate-800">
                  {s.name}
                  <button type="button" aria-label={`${s.name} 빼기`} onClick={() => removeRow("skills", s.id)} className="flex size-7 items-center justify-center rounded-full text-slate-500">
                    <X className="size-4" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex gap-2">
            <input
              value={skillText}
              onChange={(e) => setSkillText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  addSkill();
                }
              }}
              placeholder="목록에 없으면 직접 적기"
              aria-label="할 수 있는 일 직접 적기"
              className="h-13 min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-4 text-body-1 text-slate-900 placeholder:text-slate-400"
            />
            <button type="button" onClick={addSkill} disabled={!skillText.trim()} className="h-13 shrink-0 rounded-xl bg-slate-800 px-5 text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500">
              추가
            </button>
          </div>
        </>,
      ),
  };

  return (
    <>
    {/* ah-tight: 큰 글씨일 때 양옆 여백을 줄인다(globals.css, 확정안 사장님 공고 올리기 같은 입력 화면 zz-tight 와 같은 규칙) */}
    <div className="ah-tight mx-auto min-h-dvh max-w-xl bg-baro-field print:hidden">
      {/* 머리: 위로 밀어도 남는다. 앱 위쪽 줄이 비워 둔 상태바 자리를 흰색으로 덮는다(SELF_HEADED) */}
      <header className="sticky top-0 z-30 -mt-[env(safe-area-inset-top)] bg-white pt-[env(safe-area-inset-top)]">
        <div className="flex h-14 items-center justify-between pr-5">
          <button
            type="button"
            onClick={() => (window.history.length > 1 ? router.back() : router.push("/resume"))}
            aria-label="뒤로, 이력서"
            className="flex h-14 items-center gap-1 px-2 text-body-1 font-medium text-slate-800"
          >
            <ChevronLeft className="size-6" aria-hidden />
            이력서
          </button>
          {/* 좁은 폰 큰 글씨에서는 두 줄로 접혀도 오른쪽에 붙게 */}
          <span role="status" className="min-w-0 text-right text-body-3 text-slate-600">
            {locked ? "저장하는 중…" : dirty ? "저장하지 않은 내용이 있어요" : "저장됨"}
          </span>
        </div>
        <div className="border-b border-border px-5 pb-3">
          <div className="flex items-center gap-3">
            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200">
              <span className="block h-full rounded-full bg-baro-blue transition-[width] duration-500" style={{ width: `${done}%` }} />
            </span>
            <span className="text-body-2 font-semibold text-slate-800">완성도 {done}%</span>
          </div>
          {/* 무엇이 비었는지 바로. 누르면 그 구역으로 내려간다 */}
          {missing.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="text-body-3 text-slate-600">남은 곳</span>
              {missing.map((m) => (
                <button key={m.section} type="button" onClick={() => go(String(m.section))} className="rounded-full bg-slate-100 px-2.5 py-1 text-body-3 font-semibold text-slate-800">
                  {sectionLabel(String(m.section))}
                </button>
              ))}
            </div>
          )}
        </div>
      </header>

      {/* 사장님 공고의 "바로 지원하기"에서 이력서를 쓰러 왔으면 돌아갈 길(웹 편집 화면과 같은 줄) */}
      {applyJob && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 bg-baro-blue-50 px-5 py-3">
          <p className="min-w-0 text-body-3 font-semibold break-keep text-baro-navy">다 쓰셨으면 {applyJob.companyName}에 이 이력서로 바로 지원할 수 있어요.</p>
          <Link href={`/jobs/${applyJob.id}/apply?resume=${r.id}`} className="shrink-0 text-body-3 font-semibold text-baro-blue-600">
            지원하러 가기 ›
          </Link>
        </div>
      )}

      {/* 저장하는 동안은 제목까지 입력을 막는다(저장이 끝나면 서버 값으로 바꾸므로 그 사이 친 글자가 사라지지 않게).
          fieldset 을 상자로 두어 구역 카드 사이 8px 간격(space-y-2)이 그대로 걸리게. min-w-0: fieldset 기본 최소 폭 풀기 */}
      <fieldset disabled={locked} className="min-w-0 space-y-2 pb-4">
        <div className="bg-white px-5 pt-6 pb-2">
          <input
            value={r.title}
            onChange={(e) => setResume({ title: e.target.value })}
            aria-label="이력서 제목"
            placeholder="이력서 제목을 적어 주세요"
            maxLength={60}
            className="w-full text-title-2 font-bold tracking-[-0.02em] text-slate-900 outline-none placeholder:text-slate-400"
          />
        </div>
        {sections.map((k) => cards[k as string]?.())}
        {dropped.length > 0 && (
          <section className="bg-white px-5 py-6">
            <h2 className="text-body-1 font-semibold text-slate-900">뺀 항목</h2>
            <p className="mt-1 text-body-2 break-keep text-slate-700">누르면 다시 담겨요. 적어 둔 내용은 그대로 있어요.</p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {dropped.map((k) => (
                <li key={k as string}>
                  <button type="button" onClick={() => addSection(k as string)} className="flex h-11 items-center gap-1 rounded-full border border-dashed border-slate-400 px-4 text-body-2 font-medium text-slate-800">
                    <Plus className="size-4" aria-hidden />
                    {sectionLabel(k as string)}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </fieldset>

      {/* 아래 고정 줄 높이만큼 비운다. 알림 문구가 있으면 그만큼 더(마지막 칸이 가리지 않게).
          큰 글씨(12/9 잰 값): 가장 긴 PDF 안내가 320~430px 폭에서 3줄, 줄 높이 158px < 11rem(176px) 이라 같은 값으로 된다 */}
      <div aria-hidden className={cn(message ? "h-[calc(11rem+env(safe-area-inset-bottom))]" : "h-[calc(5.5rem+env(safe-area-inset-bottom))]")} />
      {/* 미리보기 · 저장. 고친 게 없으면 "저장했어요"(눌리지 않음), 고치면 파란 "저장하기". ah-detail: 포인트 알림이 이 줄 위로 */}
      <div className="ah-detail fixed inset-x-0 bottom-0 z-40 border-t border-border bg-white pb-[env(safe-area-inset-bottom)]">
        {message && (
          <div className="mx-auto max-w-xl px-5 pt-2.5">
            {/* 빈 곳 안내는 눈에 띄게(옅은 노란 칸 + 그곳으로 가는 단추). 그 밖의 알림은 전처럼 작은 글 */}
            <div className={cn("flex items-center gap-3", message.warn && "rounded-xl bg-amber-50 px-3.5 py-2.5")}>
              <p role={message.bad ? "alert" : "status"} className={cn("min-w-0 flex-1 text-body-3 font-medium break-keep", message.bad ? "text-baro-danger" : message.warn ? "text-slate-900" : "text-slate-600")}>
                {message.text}
              </p>
              {message.go && (
                <button
                  type="button"
                  onClick={() => {
                    go(message.go!);
                    setMessage(null);
                  }}
                  className="flex h-10 shrink-0 items-center rounded-lg bg-slate-900 px-3 text-body-3 font-semibold text-white"
                >
                  채우러 가기
                </button>
              )}
            </div>
          </div>
        )}
        <div className="mx-auto grid max-w-xl grid-cols-[auto_1fr] gap-2 px-5 py-3">
          <button type="button" onClick={() => setPreview(true)} className="flex h-14 items-center gap-1.5 rounded-xl border border-slate-300 px-5 text-body-1 font-medium text-slate-800">
            <Eye className="size-5" aria-hidden />
            미리보기
          </button>
          {/* 사장님 공고의 "바로 지원하기"에서 쓰러 왔으면, 저장된 뒤에는 이 자리가 곧바로 지원하는 단추가 된다(이 이력서를 골라 둔 채로) */}
          {applyJob && !dirty && !saving && !ai && !uploadingPhoto ? (
            <Link
              href={`/jobs/${applyJob.id}/apply?resume=${r.id}`}
              className="flex h-14 items-center justify-center gap-1.5 rounded-xl bg-baro-blue px-3 text-center text-body-1 font-semibold text-white"
            >
              이 이력서로 지원하기
            </Link>
          ) : (
            <button
              type="button"
              disabled={!dirty || saving || ai || uploadingPhoto}
              aria-busy={saving}
              onClick={onSave}
              className="flex h-14 items-center justify-center gap-1.5 rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-100 disabled:text-slate-500"
            >
              {!dirty && !saving && <Check className="size-5" aria-hidden />}
              {saving ? "저장하는 중…" : dirty ? "저장하기" : "저장했어요"}
            </button>
          )}
        </div>
      </div>
      {/* 메일 전송 성공 팝업: 확인하고 다음 할 일(지원하러 가기 · 맞는 일자리 보기)로 넘어간다 */}
      {mailed && (
        <div role="dialog" aria-modal="true" aria-labelledby="mailed-title" className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 px-6">
          <div className="w-full max-w-sm rounded-card bg-white p-6 text-center">
            {/* 12/11: 연한 동그라미 칸 속 아이콘 → 바탕 없는 3색 그림 */}
            <AppFlatArt name="mailCheck" className="mx-auto size-16" />
            <h2 id="mailed-title" className="mt-4 text-title-3 font-bold text-slate-900">메일로 보냈어요</h2>
            <p className="mt-2 text-body-2 break-keep text-slate-700">
              <span className="font-semibold wrap-anywhere text-slate-900">{mailed}</span>
              <br />
              메일함에서 이력서를 확인해 보세요.
            </p>
            <Link
              href={applyJob ? `/jobs/${applyJob.id}/apply?resume=${r.id}` : "/jobs"}
              className="mt-6 flex h-13 items-center justify-center rounded-xl bg-baro-blue px-3 text-body-1 font-semibold text-white"
            >
              {applyJob ? "이 이력서로 지원하러 가기" : "맞는 일자리 보러 가기"}
            </Link>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMailed(null);
                  setAskAddress(true);
                }}
                className="flex h-12 items-center justify-center rounded-xl text-body-2 font-medium text-slate-700"
              >
                다른 메일로 받기
              </button>
              <button type="button" onClick={() => setMailed(null)} className="flex h-12 items-center justify-center rounded-xl text-body-1 font-medium text-slate-700">
                닫기
              </button>
            </div>
          </div>
        </div>
      )}
      {askAddress && (
        <AppMailAddressDialog
          current={mailTo}
          suggest={mailSuggest}
          onClose={() => setAskAddress(false)}
          onDone={(email) => {
            setAskAddress(false);
            setMailTo(email);
            void onMail(email);
          }}
        />
      )}
      {preview && (
        <AppResumePreviewSheet
          resumeId={r.id}
          title={r.title}
          detail={detail}
          onClose={() => setPreview(false)}
          onMail={canMail ? () => void onMail() : undefined}
          mailing={mailing}
          onEdit={(section) => section && setTimeout(() => go(section), 300)}
          // 앱 웹뷰는 window.print 를 받지 않는다 — 새 앱 빌드는 앱 인쇄창(지금 값), 옛 빌드는 휴대폰 브라우저(저장된 값, app-pdf.ts)
          onPrint={(d) => {
            setMessage({ text: APP_PDF_WORKING });
            void saveAppPdf({ kind: "resume", id: r.id, name: r.title || "이력서", dirty, showCopy: () => setPrintCopy(d) }).then((m) => setMessage(m));
          }}
        />
      )}
    </div>
      {/* 인쇄 전용 사본은 화면 상자 밖에 — 상자를 print:hidden 으로 빼야 긴 화면 길이만큼 빈 장이 붙지 않는다(자소서 고치기와 같은 구조, 12/9 리뷰) */}
      <AppResumePrintCopy detail={printCopy} />
      {consent.dialog}
    </>
  );
}
