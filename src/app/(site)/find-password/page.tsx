import type { Metadata } from "next";
import { FindPasswordView } from "@/features/auth/find-password-view";

// 계정 화면은 검색에 넣지 않는다.
export const metadata: Metadata = { title: "비밀번호 찾기 | 한평생 바로취업", robots: { index: false } };

export default function FindPasswordPage() {
  return <FindPasswordView />;
}
