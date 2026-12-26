import { NotificationChannel, INotification, DeliveryStatus, IRecipientDelivery } from '../notification.types';
import { postJson, twilioSettings, NOT_CONFIGURED } from './transport';
import { IDeliveryResult, IProviderSendResult } from './email.provider';

export class SmsNotificationProvider {
  channel = NotificationChannel.SMS;

  private validatePhone(phone: string): boolean {
    if (!phone) return false;
    const digitsOnly = phone.replace(/[^\d]/g, '');
    return digitsOnly.length >= 7 && digitsOnly.length <= 15;
  }

  async send(
    notification: INotification,
    deliveries?: IRecipientDelivery[]
  ): Promise<IProviderSendResult> {
    const targets = deliveries && deliveries.length > 0 ? deliveries : notification.recipientDeliveries || [];
    const results: IDeliveryResult[] = [];
    const twilio = twilioSettings();


    for (let i = 0; i < targets.length; i++) {
      const recipient = targets[i];
      const address = recipient.contactAddress || '';

      if (!this.validatePhone(address)) {
        results.push({
          recipientId: recipient.recipientId,
          status: DeliveryStatus.FAILED,
          error: `Invalid or missing phone number: '${address}'`,
        });
        continue;
      }

      if (!twilio) {
        results.push({ recipientId: recipient.recipientId, status: DeliveryStatus.FAILED, error: NOT_CONFIGURED('SMS') });
        continue;
      }
      const to = '+' + address.replace(/[^\d]/g, '');
      const res = await postJson(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilio.sid)}/Messages.json`,
        {
          headers: {
            Authorization: 'Basic ' + Buffer.from(`${twilio.sid}:${twilio.token}`).toString('base64'),
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({ To: to, From: twilio.from, Body: notification.message }).toString(),
        },
        'SMS'
      );
      results.push(
        res.ok
          ? { recipientId: recipient.recipientId, status: DeliveryStatus.SENT, messageId: res.body?.sid }
          : { recipientId: recipient.recipientId, status: DeliveryStatus.FAILED, error: `Twilio error ${res.status}: ${res.body?.message || 'request failed'}` }
      );
    }

    const hasSuccess = results.length === 0 || results.some((r) => r.status === DeliveryStatus.SENT || r.status === DeliveryStatus.DELIVERED);

    return {
      success: hasSuccess,
      results,
      providerResponse: {
        channel: this.channel,
        totalAttempted: targets.length,
        sent: results.filter((r) => r.status === DeliveryStatus.SENT).length,
        failed: results.filter((r) => r.status === DeliveryStatus.FAILED).length,
        timestamp: new Date().toISOString(),
      },
    };
  }
}
