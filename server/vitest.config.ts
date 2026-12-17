import { defineConfig } from 'vitest/config';

// Testy z bazą (multiuser, publicApi) czyszczą tę samą bazę testową, więc pliki uruchamiamy po kolei
export default defineConfig({ test: { fileParallelism: false } });
