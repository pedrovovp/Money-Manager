$ErrorActionPreference = "Stop"

foreach ($v in @("REPO_NAME", "SUPABASE_PROJECT_REF", "VITE_SUPABASE_URL", "VITE_SUPABASE_ANON_KEY")) {
  if (-not (Get-Item -Path "Env:$v" -ErrorAction SilentlyContinue)) {
    throw "Defina a variável de ambiente $v antes de rodar o script."
  }
}

gh repo create $env:REPO_NAME --private --source=. --remote=origin --push
gh secret set VITE_SUPABASE_URL --body $env:VITE_SUPABASE_URL
gh secret set VITE_SUPABASE_ANON_KEY --body $env:VITE_SUPABASE_ANON_KEY

supabase link --project-ref $env:SUPABASE_PROJECT_REF
supabase db push --include-all

npm ci
npm test
npm run build

Write-Host "Pronto! Ative GitHub Pages (Source: GitHub Actions) em Settings -> Pages."
