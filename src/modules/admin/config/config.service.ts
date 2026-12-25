import { configurationRepository, ConfigurationRepository } from './config.repository';
import { IConfigurationDoc } from './config.model';
import { AppError } from '../../../common/errors/AppError';
import { getMailTransport } from '../../notification/providers/transport';

/** Stored credentials are write-only: reads say whether one is set, never what it is. */
const SECRET_KEYS = ['bindPassword', 'password', 'smtpPassword', 'clientSecret', 'secret', 'apiKey', 'token'];

function redact(value: any): any {
  if (Array.isArray(value)) return value.map(redact);
  if (!value || typeof value !== 'object') return value;
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(value)) {
    if (SECRET_KEYS.includes(k)) {
      out[k] = '';
      out[`${k}Set`] = typeof v === 'string' && v.length > 0;
    } else {
      out[k] = redact(v);
    }
  }
  return out;
}

/** A blank secret in an update means "keep the stored one" (the form never sees it). */
function keepSecrets(incoming: any, stored: any): any {
  if (Array.isArray(incoming)) {
    return incoming.map((item) => {
      const match = Array.isArray(stored) ? stored.find((s: any) => s && item && s.id !== undefined && s.id === item.id) : undefined;
      return keepSecrets(item, match);
    });
  }
  if (!incoming || typeof incoming !== 'object') return incoming;
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(incoming)) {
    if (k.endsWith('Set') && SECRET_KEYS.includes(k.slice(0, -3))) continue;
    if (SECRET_KEYS.includes(k)) {
      out[k] = typeof v === 'string' && v.length > 0 ? v : stored?.[k] ?? '';
    } else {
      out[k] = keepSecrets(v, stored?.[k]);
    }
  }
  return out;
}

export class ConfigurationService {
  constructor(private repo: ConfigurationRepository = configurationRepository) {}

  /** The configuration as the admin screens may see it, credentials removed. */
  async getConfiguration(): Promise<Record<string, any>> {
    const conf: any = await this.repo.getConfiguration();
    return redact(typeof conf.toObject === 'function' ? conf.toObject() : conf);
  }

  async updateConfiguration(data: Partial<IConfigurationDoc>): Promise<Record<string, any>> {
    const current: any = await this.repo.getConfiguration();
    const stored = typeof current.toObject === 'function' ? current.toObject() : current;
    const merged: Record<string, any> = {};
    for (const [k, v] of Object.entries(data)) merged[k] = keepSecrets(v, stored[k]);
    const saved: any = await this.repo.updateConfiguration(merged as Partial<IConfigurationDoc>);
    return redact(typeof saved.toObject === 'function' ? saved.toObject() : saved);
  }

  /** Sends a real message through the server's SMTP settings (SMTP_* environment variables). */
  async testEmail(data: { sendAsEmail: string }): Promise<{ success: boolean; message: string }> {
    const mail = getMailTransport();
    if (!mail) {
      throw new AppError('Email is not configured on this server: set SMTP_HOST and the other SMTP_* variables', 503);
    }
    try {
      await mail.transporter.sendMail({
        from: mail.from,
        to: data.sendAsEmail,
        subject: 'HUREMASO test email',
        text: 'This is a test message sent from HUREMASO email configuration.',
      });
    } catch (err: any) {
      throw new AppError(`The SMTP server did not accept the test email: ${err?.message || 'unknown error'}`, 502);
    }
    return { success: true, message: `Test email sent to ${data.sendAsEmail}` };
  }

  /** LDAP sign-in is not implemented, so there is no connection to test. */
  async testLdap(_data: { serverUrl: string }): Promise<never> {
    throw new AppError('LDAP sign-in is not available on this server, so its connection cannot be tested', 501);
  }
}

export const configurationService = new ConfigurationService();
