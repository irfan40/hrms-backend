import { NotificationChannel, INotification, DeliveryStatus, IRecipientDelivery } from '../notification.types';
import { getMailTransport, NOT_CONFIGURED } from './transport';

export interface IDeliveryResult {
  recipientId: string;
  status: DeliveryStatus;
  error?: string;
  messageId?: string;
}

export interface IProviderSendResult {
  success: boolean;
  results: IDeliveryResult[];
  providerResponse?: any;
}

export class EmailNotificationProvider {
  channel = NotificationChannel.EMAIL;

  private validateEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return !!email && emailRegex.test(email.trim());
  }

  async send(
    notification: INotification,
    deliveries?: IRecipientDelivery[]
  ): Promise<IProviderSendResult> {
    const targets = deliveries && deliveries.length > 0 ? deliveries : notification.recipientDeliveries || [];
    const results: IDeliveryResult[] = [];
    const mail = getMailTransport();


    for (let i = 0; i < targets.length; i++) {
      const recipient = targets[i];
      const address = recipient.contactAddress || '';

      if (!this.validateEmail(address)) {
        results.push({
          recipientId: recipient.recipientId,
          status: DeliveryStatus.FAILED,
          error: `Invalid or missing email address: '${address}'`,
        });
        continue;
      }

      if (!mail) {
        results.push({ recipientId: recipient.recipientId, status: DeliveryStatus.FAILED, error: NOT_CONFIGURED('Email') });
        continue;
      }
      try {
        const info = await mail.transporter.sendMail({
          from: mail.from,
          to: address.trim(),
          subject: notification.subject || 'Notification',
          text: notification.message,
        });
        results.push({ recipientId: recipient.recipientId, status: DeliveryStatus.SENT, messageId: info.messageId });
      } catch (err) {
        results.push({ recipientId: recipient.recipientId, status: DeliveryStatus.FAILED, error: `SMTP error: ${(err as Error).message}` });
      }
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
