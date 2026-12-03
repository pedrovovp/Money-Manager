# Controle Financeiro (Web App + PWA)

Aplicação de controle financeiro pessoal construída em **React + Vite + TypeScript**, **Tailwind**, **TanStack Query**, **Recharts**, **SheetJS**, **pdf.js** e **Supabase** com **Clean Architecture**.

## Configuração Rápida

1. **Supabase**:
   - Crie um projeto gratuito no Supabase.
   - Em **Authentication → Providers → Email**, desative **Allow new users to sign up** (cadastro público desligado) e crie seu usuário único manualmente.
   - No **SQL Editor**, execute `supabase/migrations/001_initial_schema.sql`.
2. **Variáveis de Ambiente**:
   - Crie `.env` na raiz com:
     ```env
     VITE_SUPABASE_URL=https://seu-projeto.supabase.co
     VITE_SUPABASE_ANON_KEY=sua-anon-key
     ```
3. **Executar localmente e rodar testes**:
   ```bash
   npm install
   npm test
   npm run dev
   ```
4. **Deploy no GitHub Pages**:
   - Cadastre `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` em **Settings → Secrets and variables → Actions** no repositório GitHub.
   - O workflow `.github/workflows/ci-deploy.yml` executa `lint`, `typecheck`, `test`, `build` e publica no GitHub Pages.
   - O workflow `.github/workflows/supabase-keepalive.yml` faz ping a cada 5 dias para evitar pausa por inatividade no plano gratuito.
# Money-Manager
