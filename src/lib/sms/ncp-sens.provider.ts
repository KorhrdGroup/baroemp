import { createHmac } from "node:crypto";
import type { SmsProvider } from "./types";

const SENS_HOST = "https://sens.apigw.ntruss.com";

export interface NcpSensConfig {
  serviceId: string;
  accessKey: string;
  secretKey: string;
  senderPhone: string;
}

/**
 * 네이버 클라우드 플랫폼 SENS SMS v2 발송 Provider.
 * 서명 규격: HMAC-SHA256("POST {uri}\n{timestamp}\n{accessKey}", secretKey) → base64
 */
export class NcpSensSmsProvider implements SmsProvider {
  constructor(private readonly config: NcpSensConfig) {}

  getProviderName(): string {
    return "ncp-sens";
  }

  async sendVerificationCode(phone: string, code: string): Promise<void> {
    await this.send(phone, `[한평생 바로취업] 인증번호 ${code} 를 입력해주세요. (3분 이내)`);
  }

  async sendText(phone: string, content: string): Promise<void> {
    await this.send(phone, content);
  }

  private async send(phone: string, content: string): Promise<void> {
    const uri = `/sms/v2/services/${this.config.serviceId}/messages`;
    const timestamp = String(Date.now());
    const signature = createHmac("sha256", this.config.secretKey)
      .update(`POST ${uri}\n${timestamp}\n${this.config.accessKey}`)
      .digest("base64");

    // SENS 단문(SMS)은 80바이트(한글 40자)까지. 넘으면 장문(LMS)으로 보낸다.
    const type = smsBytes(content) > 80 ? "LMS" : "SMS";

    const response = await fetch(`${SENS_HOST}${uri}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "x-ncp-apigw-timestamp": timestamp,
        "x-ncp-iam-access-key": this.config.accessKey,
        "x-ncp-apigw-signature-v2": signature,
      },
      body: JSON.stringify({
        type,
        contentType: "COMM",
        countryCode: "82",
        from: this.config.senderPhone,
        content,
        messages: [{ to: phone }],
      }),
      // SENS 가 답이 없을 때 요청이 오래 붙잡히지 않게.
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      const body = await response.text().catch(() => "");
      throw new Error(`SENS 발송 실패 (${response.status}): ${body.slice(0, 200)}`);
    }
  }
}

/** 문자 길이(바이트): 한글 등 영문 밖 글자는 2바이트로 센다(EUC-KR 기준). */
function smsBytes(text: string): number {
  let n = 0;
  for (const ch of text) n += ch.charCodeAt(0) > 127 ? 2 : 1;
  return n;
}
