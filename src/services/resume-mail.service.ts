import "server-only";
import { isMockMode } from "@/lib/data/mode";

/*
  이력서를 내 메일로 보내기(12/10 피드백: "PDF로 저장"은 어르신에게 어렵다 → 바로 내 메일로).

  아직 화면 흐름만 있다. 실제로 보내려면 두 가지가 더 필요하다(개발 · 운영 결정):
    1) 메일 발송 서비스 연결(이 프로젝트에는 메일을 보내는 곳이 없다)
    2) 서버에서 이력서를 PDF 파일로 만들기(지금은 휴대폰 인쇄창을 빌려 만든다)
  그때까지 운영에서는 resumeMailReady() 가 false 라 화면이 전처럼 "PDF로 저장"을 보인다.
  로컬 미리보기(Mock Mode, 운영 빌드 아님)에서만 켜져 보낸 것처럼 흉내 낸다 — 실제 메일은 나가지 않는다.
*/

/** 메일로 보내기를 쓸 수 있는가. 발송 서비스를 붙이면 여기에 그 조건을 더한다 */
export function resumeMailReady(): boolean {
  return isMockMode() && process.env.NODE_ENV !== "production";
}

/** 이력서를 이 주소로 보낸다. 지금은 로컬 미리보기에서 흉내만 낸다 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function sendResumeMail(resumeId: string, to: string): Promise<void> {
  if (!resumeMailReady()) throw new Error("메일 발송이 아직 연결되지 않았습니다.");
  // TODO(개발): PDF 를 만들어 발송 서비스로 보낸다
  await new Promise((r) => setTimeout(r, 600));
}
