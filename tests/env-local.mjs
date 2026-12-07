// Gera .env.local a partir do Supabase LOCAL (npx supabase status -o json). Só para testes.
import { readFileSync, writeFileSync } from 'node:fs'
const s = JSON.parse(readFileSync(new URL('./output/status.json', import.meta.url), 'utf8'))
writeFileSync(new URL('../.env.local', import.meta.url), [
  `NEXT_PUBLIC_SUPABASE_URL=${s.API_URL}`,
  `NEXT_PUBLIC_SUPABASE_ANON_KEY=${s.ANON_KEY}`,
  `SUPABASE_SERVICE_ROLE_KEY=${s.SERVICE_ROLE_KEY}`,
  'CRON_SECRET=segredo-local-de-teste-cron-123456',
  'WHATSAPP_VERIFY_TOKEN=token-local-verificacao',
  'WHATSAPP_APP_SECRET=segredo-local-app',
  'WHATSAPP_PHONE_NUMBER_ID=123456789012345',
  'WHATSAPP_ACCESS_TOKEN=token-local-de-teste',
  'WHATSAPP_API_BASE=http://127.0.0.1:4010',
  'AI_API_BASE=http://127.0.0.1:4010',
  'ANTHROPIC_API_KEY=chave-local-de-teste',
  '',
].join('\n'))
console.log('.env.local escrito (Supabase local + mocks de teste)')
