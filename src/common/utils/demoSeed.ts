import { config } from '../config/env';

/**
 * Demo/sample records are inserted into empty collections only when ENABLE_DEMO_SEED=true.
 * It is off by default and refused in production (see common/config/env.ts), so a real
 * deployment never shows invented employees, salaries or requests.
 */
export const demoSeedEnabled = (): boolean => config.ENABLE_DEMO_SEED === true;
