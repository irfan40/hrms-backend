import { ProviderRegistry, UnsupportedChannelProvider } from '../src/modules/notification/providers';
import { NotificationChannel } from '../src/modules/notification/notification.types';

describe('Notification provider registry', () => {
  it('has a real provider for every channel', () => {
    const registry = new ProviderRegistry();
    for (const channel of Object.values(NotificationChannel)) {
      expect(registry.getProvider(channel)).not.toBeInstanceOf(UnsupportedChannelProvider);
    }
  });

  it('reports failure, not a fake dispatch, for a channel without a provider', async () => {
    const registry = new ProviderRegistry();
    const provider = registry.getProvider('FAX' as NotificationChannel);
    const result = await provider.send({} as never);
    expect(result.success).toBe(false);
    expect(result.providerResponse.status).toBe('UNSUPPORTED_CHANNEL');
  });
});
