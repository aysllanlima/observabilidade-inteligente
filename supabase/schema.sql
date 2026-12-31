-- Schema Supabase (pgvector), variante OpenAI: vector(1536), text-embedding-3-small.
-- Rode no SQL Editor. Não rode junto com schema-gemini-768.sql (768, Gemini).

create extension if not exists vector;

create table if not exists public.documents (
  id         bigserial primary key,
  content    text not null,
  metadata   jsonb not null default '{}'::jsonb,
  embedding  vector(1536)
);

create index if not exists documents_embedding_idx
  on public.documents
  using ivfflat (embedding vector_cosine_ops)
  with (lists = 100);

-- busca por similaridade (Query Name no n8n: match_documents)
create or replace function public.match_documents (
  query_embedding vector(1536),
  match_count int default 4,
  filter jsonb default '{}'::jsonb
)
returns table (
  id bigint,
  content text,
  metadata jsonb,
  similarity float
)
language plpgsql
as $$
begin
  return query
  select
    d.id,
    d.content,
    d.metadata,
    1 - (d.embedding <=> query_embedding) as similarity
  from public.documents d
  where d.metadata @> filter
  order by d.embedding <=> query_embedding
  limit match_count;
end;
$$;

create table if not exists public.execucoes (
  id                  bigserial primary key,
  recebido_em         timestamptz not null default now(),
  categoria           text,
  severidade          text,
  confianca           numeric,
  contexto_suficiente boolean,
  precisou_aprovacao  boolean not null default false,
  aprovado            boolean,
  desfecho            text,
  duracao_ms          integer,
  sucesso             boolean not null default true,
  erro                text,
  etapa               text  -- validacao | agente_ia | concluido (onde terminou/falhou)
);

alter table public.execucoes add column if not exists etapa text;

create or replace view public.indicadores_resumo as
select
  count(*)                                                   as total_execucoes,
  round(100.0 * avg(case when sucesso then 1 else 0 end), 1) as taxa_sucesso_pct,
  round(avg(duracao_ms))                                     as tempo_medio_ms,
  round(avg(confianca)::numeric, 2)                          as confianca_media,
  round(100.0 * avg(case when contexto_suficiente then 1 else 0 end), 1)
                                                             as contexto_suficiente_pct,
  round(100.0 * avg(case when precisou_aprovacao then 1 else 0 end), 1)
                                                             as com_validacao_humana_pct,
  count(*) filter (where desfecho = 'erro')                  as total_erros,
  count(*) filter (where desfecho = 'mensagem_invalida')     as mensagens_invalidas,
  count(*) filter (where desfecho = 'aprovacao_expirada')    as aprovacoes_expiradas
from public.execucoes;

create or replace view public.indicadores_por_categoria as
select
  coalesce(categoria, '(sem categoria)') as categoria,
  coalesce(severidade, '(sem severidade)') as severidade,
  count(*) as ocorrencias,
  round(avg(duracao_ms)) as tempo_medio_ms
from public.execucoes
group by categoria, severidade
order by ocorrencias desc;

-- RLS ligada; o n8n usa a chave secreta do projeto, que ignora RLS.
alter table public.documents enable row level security;
alter table public.execucoes enable row level security;
