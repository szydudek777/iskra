import { defineConfig } from 'vitest/config';

// Testy z prawdziwą bazą (TEST_DATABASE_URL) czyszczą tę samą bazę, więc pliki idą wtedy po kolei
export default defineConfig({ test: { fileParallelism: !process.env.TEST_DATABASE_URL } });
