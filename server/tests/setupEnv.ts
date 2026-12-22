import { getTestDatabaseUrl } from './testDb';

// Must run before any module that reads process.env at import time.
process.env.DATABASE_URL = getTestDatabaseUrl();
process.env.JWT_SECRET = 'test-jwt-secret';
process.env.SPOONACULAR_API_KEY = 'test-spoonacular-key';
