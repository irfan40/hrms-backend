import { app } from './app';
import { config } from './common/config/env';
import { connectDB, disconnectDB } from './common/config/db';
import { authService } from './modules/auth/auth.service';
import { logger } from './common/utils/logger';

process.on('unhandledRejection', (reason) => {
  logger.error('unhandled_rejection', { error: reason as any });
});

process.on('uncaughtException', (error) => {
  logger.error('uncaught_exception', { error });
  // State is unknown after an uncaught exception: exit and let the supervisor restart us.
  process.exit(1);
});

const startServer = async () => {
  try {
    await connectDB();
    await authService.ensureBootstrapAdmin();

    const server = app.listen(config.PORT, '0.0.0.0', () => {
      logger.info('server_started', { port: config.PORT, env: config.NODE_ENV });
    });
    server.keepAliveTimeout = 65_000;
    server.headersTimeout = 66_000;

    let shuttingDown = false;
    const gracefulShutdown = (signal: string) => {
      if (shuttingDown) return;
      shuttingDown = true;
      logger.info('shutdown_started', { signal });
      const force = setTimeout(() => {
        logger.error('shutdown_forced', { signal });
        process.exit(1);
      }, 15_000);
      force.unref();
      server.close(async () => {
        await disconnectDB();
        logger.info('shutdown_complete', { signal });
        process.exit(0);
      });
    };

    process.on('SIGINT', () => gracefulShutdown('SIGINT'));
    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  } catch (error) {
    logger.error('startup_failed', { error: error as any });
    process.exit(1);
  }
};

startServer();
