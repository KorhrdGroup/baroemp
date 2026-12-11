import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/*
  이력서 증명사진은 공개 저장소(resume-photos/{이력서 id}/photo.*)에 올라간다. DB 행(resumes)을 지워도 저장소 파일은
  따라 지워지지 않아, 탈퇴 · 이력서 삭제 뒤에도 예전 주소로 얼굴 사진이 계속 열렸다(12-11 Opus 리뷰).
  탈퇴: 회원을 지우기 "전에" 이력서 id 를 읽어 두고(지운 뒤에는 이력서 행이 없다), 회원이 지워진 "뒤에" 파일을 지운다.
  실패해도 던지지 않는다(탈퇴 · 삭제는 계속) — 남은 이력서 id 를 돌려준다.
*/
const BUCKET = "resume-photos";

/** 이 회원의 이력서 id(사진 폴더 이름). 못 읽으면 빈 목록 */
export async function listResumeIdsForUser(db: SupabaseClient, userId: string): Promise<string[]> {
  const { data, error } = await db.from("resumes").select("id").eq("user_id", userId);
  if (error) {
    console.error("[resume-photo-cleanup] list resumes failed", { userId, error: error.message });
    return [];
  }
  return (data ?? []).map((row) => String(row.id));
}

/** 이력서별 사진 폴더의 파일을 모두 지운다. 지우지 못한 이력서 id 를 돌려준다 */
export async function removeResumePhotos(db: SupabaseClient, resumeIds: string[]): Promise<string[]> {
  const failed: string[] = [];
  for (const resumeId of resumeIds) {
    try {
      const { data: files, error } = await db.storage.from(BUCKET).list(resumeId);
      if (error) throw error;
      const paths = (files ?? []).map((f) => `${resumeId}/${f.name}`);
      if (paths.length === 0) continue;
      const removed = await db.storage.from(BUCKET).remove(paths);
      if (removed.error) throw removed.error;
    } catch (e) {
      failed.push(resumeId);
      console.error("[resume-photo-cleanup] remove failed", { resumeId, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return failed;
}
