import type { Metadata } from "next";
import { FindIdView } from "@/features/auth/find-id-view";

// 계정 화면은 검색에 넣지 않는다.
export const metadata: Metadata = { title: "아이디 찾기 | 한평생 바로취업", robots: { index: false } };

export default function FindIdPage() {
  return <FindIdView />;
}
