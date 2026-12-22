const DEFAULT_URL = 'postgresql://postgres:postgres@localhost:5432/mealmuse_test';

// Tests wipe every table, so refuse to run against anything that is not
// clearly a test database.
export const getTestDatabaseUrl = (): string => {
  const url = process.env.TEST_DATABASE_URL || DEFAULT_URL;
  const dbName = new URL(url).pathname.replace('/', '');
  if (!dbName.toLowerCase().includes('test')) {
    throw new Error(
      `Refusing to run tests: database name "${dbName}" does not contain "test". Set TEST_DATABASE_URL to a dedicated test database.`
    );
  }
  return url;
};
