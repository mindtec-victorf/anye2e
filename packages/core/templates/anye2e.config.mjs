import { defineConfig } from 'anye2e/config';

export default defineConfig({
  baseURL: '{{BASE_URL}}',
  runOn: '{{RUN_ON}}',
  data: '{{DATA}}',
  adapter: {
    routes: {{ROUTES}},
    token: process.env.ANYE2E_TOKEN,
  },
  impact: {
    sources: {{SOURCES}},
    global: {{GLOBAL}},
  },
  profiles: {
    admin: { user: 'admin' },
  },
  perf: {
    budgets: { ttfb: 800, lcp: 2500, queries: 30 },
  },
});
