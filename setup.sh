#!/usr/bin/env bash
set -euo pipefail

: "${REPO_NAME:?Defina REPO_NAME (ex.: controle-financeiro)}"
: "${SUPABASE_PROJECT_REF:?Defina SUPABASE_PROJECT_REF}"
: "${VITE_SUPABASE_URL:?Defina VITE_SUPABASE_URL}"
: "${VITE_SUPABASE_ANON_KEY:?Defina VITE_SUPABASE_ANON_KEY}"

echo "1/4 Criando repositório privado no GitHub..."
gh repo create "$REPO_NAME" --private --source=. --remote=origin --push

echo "2/4 Configurando secrets no GitHub Actions..."
gh secret set VITE_SUPABASE_URL --body "$VITE_SUPABASE_URL"
gh secret set VITE_SUPABASE_ANON_KEY --body "$VITE_SUPABASE_ANON_KEY"

echo "3/4 Vinculando projeto Supabase e aplicando schema..."
supabase link --project-ref "$SUPABASE_PROJECT_REF"
supabase db push --include-all || psql "$DATABASE_URL" -f supabase/migrations/001_initial_schema.sql

echo "4/4 Rodando testes e build local..."
npm ci
npm test
npm run build

echo "Pronto! Ative GitHub Pages (Source: GitHub Actions) em Settings -> Pages no repositório."
