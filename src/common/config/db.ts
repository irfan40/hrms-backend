import mongoose from 'mongoose';
import { config } from './env';
import { logger } from '../utils/logger';

/** Hides credentials in a MongoDB URI before it is logged. */
const redactUri = (uri: string): string => uri.replace(/\/\/([^@/]+)@/, '//***@');


export const connectDB = async (uri?: string): Promise<typeof mongoose> => {
  const dbUri = uri || config.MONGODB_URI;
  try {
    const conn = await mongoose.connect(dbUri, { serverSelectionTimeoutMS: 10_000 });
    logger.info('mongodb_connected', { host: conn.connection.host, port: conn.connection.port, db: conn.connection.name });
    return conn;
  } catch (error) {
    logger.error('mongodb_connection_failed', { uri: redactUri(dbUri), error: (error as Error).message });
    throw error;
  }
};

export const disconnectDB = async (): Promise<void> => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    logger.info('mongodb_disconnected');
  }
};
