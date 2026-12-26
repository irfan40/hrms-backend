import { uniqueRef } from '../../../common/utils/uniqueRef';
import { paymentApplicationRepository, PaymentApplicationRepository } from './paymentApplication.repository';
import {
  IPaymentApplicationDocument,
  CreatePaymentApplicationDTO,
  PaymentApplicationQueryParams,
} from '../payroll.types';
import { AppError } from '../../../common/errors/AppError';

export class PaymentApplicationService {
  constructor(private repo: PaymentApplicationRepository = paymentApplicationRepository) {}

  private maskKey(key?: string): string | undefined {
    if (!key) return undefined;
    if (key.length <= 8) return '••••••••';
    const prefix = key.slice(0, 7);
    const suffix = key.slice(-4);
    return `${prefix}••••••••${suffix}`;
  }

  async getAll(query: PaymentApplicationQueryParams = {}): Promise<{ items: IPaymentApplicationDocument[]; total: number }> {
    return this.repo.findAll(query);
  }

  async getById(id: string): Promise<IPaymentApplicationDocument> {
    const item = await this.repo.findById(id);
    if (!item) {
      throw AppError.notFound(`Payment application with ID '${id}' not found`);
    }
    return item;
  }

  async create(data: CreatePaymentApplicationDTO): Promise<IPaymentApplicationDocument> {
    const applicationId = uniqueRef('PAY-APP');
    const apiKeyMasked = this.maskKey(data.apiKey);
    const webhookSecretMasked = this.maskKey(data.webhookSecret);

    return this.repo.create({
      applicationId,
      name: data.name,
      provider: data.provider,
      environment: data.environment || 'Sandbox',
      apiKeyMasked,
      webhookUrl: data.webhookUrl,
      webhookSecretMasked,
      autoDisburse: data.autoDisburse ?? false,
      disbursementDay: data.disbursementDay || 25,
      // Nothing has been verified or synced yet (no provider connector exists).
      status: 'Pending',
      lastSyncStatus: 'Pending',
      notes: data.notes,
    });
  }

  async update(id: string, data: Partial<CreatePaymentApplicationDTO & { status?: string }>): Promise<IPaymentApplicationDocument> {
    const app = await this.getById(id);
    const updateData: Record<string, unknown> = { ...data };

    if (data.apiKey) {
      updateData.apiKeyMasked = this.maskKey(data.apiKey);
      delete updateData.apiKey;
    }
    if (data.webhookSecret) {
      updateData.webhookSecretMasked = this.maskKey(data.webhookSecret);
      delete updateData.webhookSecret;
    }

    const updated = await this.repo.update(id, updateData as any);
    return updated!;
  }

  /**
   * No payment-provider connector is implemented, and only a masked copy of the API key is stored,
   * so the server cannot reach or authenticate to the provider. These endpoints say so instead of
   * reporting an invented success, and they leave the integration's status unchanged.
   */
  async testConnection(id: string): Promise<never> {
    const app = await this.getById(id);
    throw new AppError(
      `Connection testing for ${app.provider} is not available: no payment-provider connector is installed on this server.`,
      501
    );
  }

  async sync(id: string): Promise<never> {
    const app = await this.getById(id);
    throw new AppError(`Syncing with ${app.provider} is not available: no payment-provider connector is installed on this server.`, 501);
  }

  async delete(id: string): Promise<void> {
    await this.getById(id);
    await this.repo.delete(id);
  }
}

export const paymentApplicationService = new PaymentApplicationService();
