-- ============================================================================
-- NuvemPark — 58: links de acesso do operador (entra logado no app)
-- Spec: .planning/specs/link-acesso-operador.md
-- Plano: .planning/plans/link-acesso-operador.md
--
-- O gestor gera, no painel, um link de uso único que faz o app do operador
-- entrar já logado. Esta tabela guarda cada link:
--   - só o sha256 do token (o token em si nunca é gravado);
--   - um operador num pátio, válido por 24h (expira_em);
--   - o 1º aparelho que apresentou o link (device_uuid): outro aparelho é
--     recusado, e o link espera a liberação desse aparelho sem ser gasto;
--   - usado_em quando a sessão é emitida; revogado_em quando um link mais novo
--     do mesmo operador no mesmo pátio o substitui.
--
-- Nada é apagado: revogado_em é o "apagar" lógico, e as linhas ficam como
-- histórico. O cascade só age se o operador, o pátio ou a rede for apagado de
-- verdade, como em operador_sessoes.
--
-- Acesso: só service_role. Quem escreve é a server action do painel (cliente
-- admin, depois de conferir o tenant pela sessão do gestor); quem lê e gasta é
-- a API (cliente admin).
--
-- Convenções: as deste repositório (gen_random_uuid, FK com cascade,
-- criado_em/atualizado_em), não as regras globais — divergência registrada
-- na spec.
--
-- Ordem em produção: aplicar antes do deploy da API da etapa 2b. Nada que
-- está no ar lê esta tabela.
-- Sem begin/commit: o ensaio roda esta migração dentro de `begin; … rollback;`.
-- Prova: db/59-teste-operador-links-acesso.sql.
-- ============================================================================

create table if not exists public.operador_links_acesso (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references public.tenants(id)    on delete cascade,
  operador_id   uuid not null references public.operadores(id) on delete cascade,
  patio_id      uuid not null references public.patios(id)     on delete cascade,
  token_hash    text not null unique,
  origem        text not null check (origem in ('onboarding', 'operadores')),
  expira_em     timestamptz not null,
  device_uuid   text,
  usado_em      timestamptz,
  revogado_em   timestamptz,
  criado_por    uuid,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  -- sha256 em hex: 64 caracteres. Barra gravar o token cru por engano.
  constraint ck_operador_links_acesso_hash check (token_hash ~ '^[0-9a-f]{64}$'),
  constraint ck_operador_links_acesso_validade check (expira_em > criado_em)
);

comment on table public.operador_links_acesso is
  'Links de acesso de uso único do operador (só o sha256 do token). Só service_role lê e escreve.';

-- Links ainda vivos de um operador num pátio: é o que a revogação procura ao
-- gerar um link novo.
create index if not exists idx_operador_links_acesso_ativos
  on public.operador_links_acesso (operador_id, patio_id)
  where usado_em is null and revogado_em is null;

-- Índices cheios das três FKs: o `on delete cascade` de operadores, patios e
-- tenants precisa achar também os links usados e revogados.
create index if not exists idx_operador_links_acesso_operador
  on public.operador_links_acesso (operador_id);
create index if not exists idx_operador_links_acesso_patio
  on public.operador_links_acesso (patio_id);
create index if not exists idx_operador_links_acesso_tenant
  on public.operador_links_acesso (tenant_id);

drop trigger if exists trg_operador_links_acesso_updated on public.operador_links_acesso;
create trigger trg_operador_links_acesso_updated before update on public.operador_links_acesso
  for each row execute function public.fn_set_updated_at();

alter table public.operador_links_acesso enable row level security;
alter table public.operador_links_acesso force  row level security;
revoke all on public.operador_links_acesso from public, anon, authenticated;
grant all on public.operador_links_acesso to service_role;
