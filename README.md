# POLAR AR CONDICIONADO CRM

CRM da Polar Ar Condicionado (Fortaleza - CE): prospecção com dados oficiais da Receita Federal, leads em Kanban, clientes, WhatsApp oficial (Cloud API da Meta), agenda de atendimentos, orçamentos em PDF, faturamento gerencial, relatórios e assistente de IA.

- **Stack:** Next.js 16 (App Router) + React 19 + TypeScript, Supabase (PostgreSQL, Auth com MFA, Storage, RLS).
- **Número comercial:** +55 85 98765-4091.
- **Faturamento gerencial:** o CRM não emite nota fiscal. A nota é emitida no sistema fiscal da empresa.

## Rodar localmente

```bash
npm ci
npx supabase start                      # Docker
npx supabase status -o json > tests/output/status.json
node tests/env-local.mjs                # .env.local apontando para o Supabase local e para os simuladores de teste
npm run build && npm start              # http://localhost:3000
```

Para usar com credenciais reais, copie `.env.example` para `.env.local` e preencha os valores. Nenhum segredo vai para o código.

## Testes

| Comando | O que testa |
|---|---|
| `npm run typecheck` | Tipos do TypeScript |
| `npm run test:unit` | Validações, telefone, WhatsApp, planilhas, formatação |
| `npm run test:import` | Importador da Receita com arquivos de exemplo no layout oficial |
| `npm run test:db` | Permissões RLS por função, MFA, gatilhos, numeração, financeiro, auditoria e storage |
| `npm run test:e2e` | Navegador real com `npm start` rodando: login com MFA, as 13 páginas, prospecção → lead, orçamento → PDF → WhatsApp → aprovação → baixa, webhook assinado, agendador, relatórios, IA, celular e permissões |

No teste de ponta a ponta, a API da Meta e a da Anthropic são simuladas na porta 4010. Nada é enviado para fora.

## Primeiro acesso (produção)

1. No Supabase: **Authentication > Users > Add user** com o e-mail da administradora.
2. No SQL Editor: `insert into public.equipe (user_id, nome, papel) values ('<id do usuário>', 'Nome', 'admin');`
3. Entre no CRM e cadastre o app autenticador (MFA obrigatório).
4. Os demais membros são criados em **Configurações > Equipe**, com as funções admin, comercial, técnico ou financeiro.

## Importar empresas da Receita Federal

O servidor da Receita (arquivos.receitafederal.gov.br) precisa ser acessado de um computador ou do GitHub Actions.

- **GitHub Actions:** cadastre os secrets `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` no repositório. Depois rode **Actions > Importar CNPJ > Run workflow**, deixando `ultimo` (o mês completo mais recente) ou informando o mês (ex.: `2026-11`).
- **No computador:**
  ```bash
  SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm run importar:cnpj -- --baixar ultimo
  ```
  Para só conferir se os arquivos da Receita estão acessíveis: `npm run importar:cnpj -- --verificar ultimo` (não precisa de chaves).
  Se a Receita mudar o endereço, informe a nova pasta em `RFB_SHARE_URL`.
  Opções: `--todos-cnaes` (todas as atividades, ocupa mais espaço), `--secundarios`, `--seco` (só simula).

Regras do importador:
- Importa só empresas com situação **ATIVA** em **Fortaleza-CE**.
- Usa o código de município da própria Receita (1389). Esse código não é o do IBGE (2304400), e o importador confere o valor no arquivo `Municipios.zip`.
- Telefone e e-mail entram apenas como constam na base oficial. Quando um dado não existe, aparece como "não disponível".

## Conectar o WhatsApp (Cloud API oficial)

1. Em developers.facebook.com, crie um app do tipo Business e adicione o produto WhatsApp.
2. Registre o número +55 85 98765-4091 numa conta WhatsApp Business (WABA). Ele não pode estar ativo no app comum ao mesmo tempo.
3. Gere um token permanente com um usuário do sistema. Depois cadastre as variáveis `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET` e `WHATSAPP_VERIFY_TOKEN`.
4. Configure o webhook com a URL `https://SEU-DOMINIO/api/whatsapp/webhook`, o token de verificação igual a `WHATSAPP_VERIFY_TOKEN` e o campo `messages` assinado.
5. Aprove na Meta os modelos de mensagem (lembrete, retorno de orçamento, confirmação de visita, orçamento) e informe os nomes em **Configurações > WhatsApp**. Fora da janela de 24 h, a Meta só aceita modelos aprovados.

## Colocar em produção (Vercel)

1. Importe este repositório na Vercel e cadastre as variáveis de `.env.example`.
2. O `vercel.json` roda a fila de mensagens uma vez por dia. Para rodar a cada 10 minutos, use o workflow `mensagens.yml`, com os secrets `CRM_URL` e `CRON_SECRET`.
3. No Supabase: **Authentication > URL Configuration**, coloque o domínio do CRM em Site URL e Redirect URLs.
4. O backup diário cifrado roda pelo workflow `backup.yml`, com os secrets `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_ID` e `BACKUP_PASSPHRASE`.
