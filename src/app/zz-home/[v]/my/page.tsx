import { notFound } from "next/navigation";
import { MyHome } from "../../my";
import { RememberVariant } from "../../remember";

/** 확정안 마이 탭(12/7). 로그인 전에는 탭을 누르면 로그인 시트라 회원 화면만 있다. */
export default async function Page({ params }: { params: Promise<{ v: string }> }) {
  const { v } = await params;
  if (v !== "final") notFound();
  return (
    <>
      <RememberVariant path="/zz-home/final/my" />
      <MyHome />
    </>
  );
}
