import { NotificationChannel, INotification, DeliveryStatus, IRecipientDelivery } from '../notification.types';
import { postJson, whatsappSettings, NOT_CONFIGURED } from './transport';
import { IDeliveryResult, IProviderSendResult } from './email.provider';

export class WhatsAppNotificationProvider {
  channel = NotificationChannel.WHATSAPP;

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
    const wa = whatsappSettings();


    for (let i = 0; i < targets.length; i++) {
      const recipient = targets[i];
      const address = recipient.contactAddress || '';

      if (!this.validatePhone(address)) {
        results.push({
          recipientId: recipient.recipientId,
          status: DeliveryStatus.FAILED,
          error: `Invalid or unverified WhatsApp phone number: '${address}'`,
        });
        continue;
      }

      if (!wa) {
        results.push({ recipientId: recipient.recipientId, status: DeliveryStatus.FAILED, error: NOT_CONFIGURED('WhatsApp') });
        continue;
      }
      const res = await postJson(
        `https://graph.facebook.com/${wa.version}/${encodeURIComponent(wa.phoneNumberId)}/messages`,
        {
          headers: { Authorization: `Bearer ${wa.token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: address.replace(/[^\d]/g, ''),
            type: 'text',
            text: { body: notification.message },
          }),
        },
        'WhatsApp'
      );
      results.push(
        res.ok
          ? { recipientId: recipient.recipientId, status: DeliveryStatus.SENT, messageId: res.body?.messages?.[0]?.id }
          : { recipientId: recipient.recipientId, status: DeliveryStatus.FAILED, error: `WhatsApp error ${res.status}: ${res.body?.error?.message || 'request failed'}` }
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
