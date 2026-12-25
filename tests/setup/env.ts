// Test-only configuration. Loaded by Jest (setupFiles) before any test module.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-only-secret-not-for-production-0123456789';
process.env.CORS_ORIGIN = process.env.CORS_ORIGIN || 'http://localhost:5173';

// MongoDB driver 7 loads its `os` adapter with a dynamic import(). Jest's VM cannot run
// dynamic import without --experimental-vm-modules, the driver swallows the failure, and the
// handshake reaches mongod without client metadata ("Missing required sub-document 'driver'").
// Hand the driver Node's own os module through its supported `runtimeAdapters` option instead.
import os from 'os';
import mongoose from 'mongoose';

const realConnect = mongoose.connect.bind(mongoose);
mongoose.connect = ((uri: string, options: mongoose.ConnectOptions = {}) =>
  realConnect(uri, { runtimeAdapters: { os }, ...options })) as typeof mongoose.connect;
