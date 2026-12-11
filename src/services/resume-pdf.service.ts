import "server-only";
import { createPrintToken } from "@/lib/print-link/print-token";
import { getPrintLinkKey } from "@/lib/print-link/print-link-key";
import { PRINT_LINK_ORIGIN } from "@/lib/print-link/print-origin";
import { isAllowedPdfRequest } from "@/lib/resume/resume-mail";

/*
  이력서를 서버에서 PDF 파일로 만든다(12-11 "내 메일로 보내기" 첨부용).
  - 앱 "PDF로 저장"이 여는 인쇄 화면(/print/[token], 웹 인쇄 사본과 같은 ResumePreview)을 서버의 크롬(헤드리스)으로 열어
    인쇄 규칙(@media print · @page) 그대로 PDF 로 찍는다 — 결과가 휴대폰에서 PDF로 저장한 것과 같다.
  - 운영(Vercel, 리눅스)은 @sparticuz/chromium 의 크롬, 로컬(맥)은 설치된 크롬(CHROME_EXECUTABLE_PATH 로 바꿀 수 있다).
  - 서버 크롬에는 한글 글꼴이 없다 — 인쇄 화면의 Pretendard(jsdelivr)에 Noto Sans KR(구글 글꼴, 한자 포함)을 뒤에 덧대고,
    "가"를 그릴 글꼴이 없으면 네모로 깨진 PDF 를 보내지 않고 실패로 돌린다.
  - 크롬이 부르는 주소는 인쇄 화면 · 글꼴 · 우리 저장소만(isAllowedPdfRequest) — 회원이 적은 사진 주소로 아무 곳이나 부르지 않게.
  - 한 서버에서 크롬은 한 번에 하나만 띄운다(메모리 · 첫 실행 때 압축 풀기 겹침 방지).
  - 인쇄 화면은 들어오면 인쇄창을 스스로 띄우는데(window.print), 서버에서는 막아 둔다.
  - 토큰은 그 회원 · 그 이력서만, 10분짜리. 운영은 pdf.job24.co.kr, 로컬은 RESUME_PDF_ORIGIN(없으면 localhost:3005).
*/

const LOCAL_CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const NOTO_KR_CSS = "https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;600;700&display=block";

function printOrigin(): string {
  const override = process.env.RESUME_PDF_ORIGIN?.trim();
  if (override) return override.replace(/\/+$/, "");
  return process.env.NODE_ENV === "production" ? PRINT_LINK_ORIGIN : "http://localhost:3005";
}

export class ResumePdfError extends Error {}

/** 크롬 실행 파일(첫 실행 때 /tmp 에 한 번만 푼다) */
let executablePathPromise: Promise<string> | null = null;
/** 한 서버에서 크롬을 하나씩만 */
let queue: Promise<unknown> = Promise.resolve();

function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new ResumePdfError(`${what} 시간이 지났습니다.`)), ms))]);
}

/** 마감 시각은 부르는 순간 정한다 — 줄 서서 기다린 시간도 예산에 넣는다(앞 요청이 길면 바로 실패) */
export function renderResumePdf(resumeId: string, userId: string, budgetMs = 30_000): Promise<Buffer> {
  const deadline = Date.now() + budgetMs;
  const run = queue.then(() => {
    if (deadline - Date.now() < 12_000) throw new ResumePdfError("PDF 를 만들 차례를 오래 기다렸습니다.");
    return renderOnce(resumeId, userId, deadline);
  });
  queue = run.catch(() => undefined);
  return run;
}

async function renderOnce(resumeId: string, userId: string, deadline: number): Promise<Buffer> {
  const left = () => Math.max(1_000, deadline - Date.now());
  const key = getPrintLinkKey();
  if (!key) throw new ResumePdfError("인쇄 주소 키가 없습니다(SUPABASE_SERVICE_ROLE_KEY).");
  const token = createPrintToken({ kind: "resume", id: resumeId, userId }, key);
  const origin = printOrigin();
  const url = `${origin}/print/${token}`;

  const puppeteer = (await import("puppeteer-core")).default;
  let launchOptions: Parameters<typeof puppeteer.launch>[0];
  // 빌드 도구가 process.platform 을 빌드한 컴퓨터 기준으로 미리 계산해 갈래를 지울 수 있어, 실행 때 읽는 환경 값으로 가른다
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    const chromium = (await import("@sparticuz/chromium")).default;
    executablePathPromise ??= chromium.executablePath();
    launchOptions = {
      args: await puppeteer.defaultArgs({ args: chromium.args, headless: "shell" }),
      executablePath: await executablePathPromise,
      headless: "shell",
    };
  } else {
    launchOptions = { executablePath: process.env.CHROME_EXECUTABLE_PATH || LOCAL_CHROME, headless: true };
  }

  const browser = await puppeteer.launch({ ...launchOptions, defaultViewport: { width: 820, height: 1160 } });
  try {
    const page = await browser.newPage();
    // 인쇄 화면이 스스로 여는 인쇄창을 막는다
    await page.evaluateOnNewDocument(() => {
      window.print = () => {};
    });
    // 인쇄 화면 · 글꼴 · 우리 저장소 밖으로는 부르지 않는다
    await page.setRequestInterception(true);
    page.on("request", (req) => {
      if (req.isInterceptResolutionHandled()) return;
      if (isAllowedPdfRequest(req.url(), { printOrigin: origin, supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL })) void req.continue();
      else void req.abort("blockedbyclient");
    });

    const res = await page.goto(url, { waitUntil: "networkidle0", timeout: Math.min(20_000, left()) });
    if (!res || !res.ok()) throw new ResumePdfError(`인쇄 화면을 열지 못했습니다(${res?.status() ?? "응답 없음"}).`);
    const hasDocument = await page.evaluate(() => Boolean(document.querySelector(".print-document")));
    if (!hasDocument) throw new ResumePdfError("인쇄 화면에 이력서가 없습니다(토큰 확인 실패).");

    // 한글 · 한자 대체 글꼴을 덧대고(Pretendard 에 없는 漢字 등), 글꼴이 다 받아질 때까지 기다린다
    await withTimeout(page.addStyleTag({ url: NOTO_KR_CSS }), Math.min(5_000, left()), "글꼴 목록 받기").catch(() => undefined);
    await page.addStyleTag({
      content: `.print-document, .print-document * { font-family: "Pretendard Variable", Pretendard, "Noto Sans KR", sans-serif !important; }`,
    });
    await withTimeout(
      page.evaluate(async () => {
        const text = document.querySelector(".print-document")?.textContent ?? "";
        await document.fonts.load('16px "Noto Sans KR"', text.slice(0, 2000)).catch(() => undefined);
        await document.fonts.ready;
      }),
      Math.min(8_000, left()),
      "글꼴 받기",
    );
    // fonts.check 는 글꼴이 아예 등록되지 않았으면 true 를 준다 — 한글 글꼴이 "실제로 받아졌는지"를 본다
    const hangulOk = await page.evaluate(() =>
      [...document.fonts].some((f) => /Pretendard|Noto Sans KR/i.test(f.family) && f.status === "loaded"),
    );
    if (!hangulOk) throw new ResumePdfError("한글 글꼴을 받지 못했습니다(글자가 깨진 PDF 를 보내지 않음).");

    await page.emulateMediaType("print");
    const pdf = await withTimeout(page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true }), left(), "PDF 만들기");
    return Buffer.from(pdf);
  } finally {
    await browser.close().catch(() => {});
  }
}
