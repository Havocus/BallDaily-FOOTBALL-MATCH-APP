import { config } from '../config.js';

import { createApiFootballProvider } from './apiFootball.js';
import { createMockProvider } from './mock.js';

export const createProvider = () =>
  config.provider === 'api-football' ? createApiFootballProvider() : createMockProvider();
