"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { LIST_KEY, MARK } from "../remember";

/** "/" · "/jobs" 로 가려던 사람을 보던 시안(홈 · 공고 목록)으로. 시안을 거치지 않은 창이면 원래 화면으로 보낸다. */
export default function BackPage() {
  const router = useRouter();
  useEffect(() => {
    const query = new URLSearchParams(location.search);
    const toJobs = query.get("to") === "jobs";
    query.delete("to");
    if (!window.name.startsWith(MARK)) {
      query.set("home", "now");
      window.location.replace(`${toJobs ? "/jobs" : "/"}?${query}`);
      return;
    }
    const home = window.name.slice(MARK.length);
    const [path, who] = home.split("?");
    router.replace(toJobs ? (sessionStorage.getItem(LIST_KEY + home) ?? `${path}/jobs${who ? `?${who}` : ""}`) : home);
  }, [router]);
  return null;
}
