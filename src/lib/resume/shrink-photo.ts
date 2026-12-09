/*
  이력서 증명사진을 올리기 전에 브라우저에서 줄인다.
  서버 액션은 한 번에 1MB 까지만 받는다(Next 기본 serverActions.bodySizeLimit). 휴대폰 사진은 보통 2~5MB 라
  그대로 보내면 액션이 거절돼 사진이 한 장도 올라가지 않았다(12/9 운영 resume-photos 0장 확인).
  증명사진은 화면 · 인쇄 모두 118×150 칸이라 긴 쪽 900px JPEG 면 충분하다(보통 100~300KB).
*/

/** 서버로 보낼 수 있는 크기(여유를 두고 1MB 보다 작게) */
export const PHOTO_UPLOAD_MAX_BYTES = 900 * 1024;
const MAX_SIDE = 900;

/** 긴 쪽이 maxSide 를 넘으면 비율을 지켜 줄인 크기 */
export function fitWithin(width: number, height: number, maxSide = MAX_SIDE): { width: number; height: number } {
  const long = Math.max(width, height);
  if (long <= maxSide) return { width, height };
  const k = maxSide / long;
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}

async function decode(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  // createImageBitmap 은 사진의 회전 정보(EXIF)를 따른다 — 휴대폰 세로 사진이 눕지 않게
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch {
      // 아래 <img> 로
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => {} };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * 올릴 사진을 줄인 JPEG 로. 이미 작고(긴 쪽 900px 이하 · 900KB 이하) 줄일 필요가 없으면 그대로 돌려준다.
 * 읽을 수 없는 사진이면 던진다(호출하는 쪽이 안내 문구를 띄운다).
 */
export async function shrinkPhoto(file: File): Promise<File> {
  const img = await decode(file);
  try {
    // 작고 서버가 받는 형식이면 그대로(그 밖의 형식은 작아도 JPEG 로 바꿔 보낸다)
    const okType = ["image/jpeg", "image/png", "image/webp"].includes(file.type);
    if (okType && file.size <= PHOTO_UPLOAD_MAX_BYTES && Math.max(img.width, img.height) <= MAX_SIDE) return file;
    const { width, height } = fitWithin(img.width, img.height);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    // PNG 의 투명한 곳이 JPEG 에서 검게 되지 않게 흰 바탕을 먼저 깐다
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img.source, 0, 0, width, height);
    for (const quality of [0.86, 0.75, 0.6]) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (blob && blob.size <= PHOTO_UPLOAD_MAX_BYTES) return new File([blob], "photo.jpg", { type: "image/jpeg" });
    }
    throw new Error("too large");
  } finally {
    img.close();
  }
}
