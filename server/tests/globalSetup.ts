import { execSync } from 'node:child_process';
import { getTestDatabaseUrl } from './testDb';

export default function setup() {
  execSync('npx prisma migrate deploy', {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: getTestDatabaseUrl() },
  });
}
