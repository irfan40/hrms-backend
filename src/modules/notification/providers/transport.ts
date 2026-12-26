import nodemailer, { Transporter } from 'nodemailer';
import { logger } from '../../../common/utils/logger';

/**
 * Outbound transports for external channels. Each returns null when the channel has no
 * credentials, so providers can report "not configured" instead of pretending to send.
 */

export interface SmtpSettings {
  host: string;
  port: number;
  secure: boolean;
  user?: string;
  pass?: string;
  from: string;
}

export const smtpSettings = (): SmtpSettings | null => {
  const host = process.env.SMTP_HOST;
  const from = process.env.SMTP_FROM || process.env.SMTP_USER;
  if (!host || !from) return null;
  const port = Number(process.env.SMTP_PORT || 587);
  return {
    host,
    port,
    secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465,
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASSWORD,
    from,
  };
};

let cachedTransport: { key: string; transporter: Transporter } | null = null;

export const getMailTransport = (): { transporter: Transporter; from: string } | null => {
  const s = smtpSettings();
  if (!s) return null;
  const key = `${s.host}:${s.port}:${s.user}`;
  if (!cachedTransport || cachedTransport.key !== key) {
    cachedTransport = {
      key,
      transporter: nodemailer.createTransport({
        host: s.host,
        port: s.port,
        secure: s.secure,
        auth: s.user && s.pass ? { user: s.user, pass: s.pass } : undefined,
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 20_000,
      }),
    };
  }
  return { transporter: cachedTransport.transporter, from: s.from };
};

export const twilioSettings = () => {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_PHONE_NUMBER;
  return sid && token && from ? { sid, token, from } : null;
};

export const whatsappSettings = () => {
  const token = process.env.WHATSAPP_API_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const version = process.env.WHATSAPP_API_VERSION || 'v21.0';
  return token && phoneNumberId ? { token, phoneNumberId, version } : null;
};

/** POSTs to an HTTP API with a timeout and returns the parsed JSON body. */
export async function postJson(
  url: string,
  init: { headers: Record<string, string>; body: string },
  channel: string
): Promise<{ ok: boolean; status: number; body: any }> {
  try {
    const res = await fetch(url, { method: 'POST', headers: init.headers, body: init.body, signal: AbortSignal.timeout(10_000) });
    const body = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, body };
  } catch (err) {
    logger.warn('notification_transport_error', { channel, error: (err as Error).message });
    return { ok: false, status: 0, body: { message: (err as Error).message } };
  }
}

export const NOT_CONFIGURED = (channel: string) =>
  `${channel} delivery is not configured on this server; the message was not sent`;
