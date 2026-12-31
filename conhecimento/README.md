# Base de conhecimento (dados de demonstração)

> Documentos **fictícios**, só para demonstrar o RAG. Não descrevem sistemas reais.

## Como indexar no Supabase

Pré-requisito: rodar o schema padrão
[`../supabase/schema-gemini-768.sql`](../supabase/schema-gemini-768.sql)
(Gemini, `vector(768)`) no SQL Editor do Supabase. O
[`../supabase/schema.sql`](../supabase/schema.sql) (OpenAI, `vector(1536)`)
é só a alternativa: rode um dos dois, nunca os dois.

### Opção A: script incluído (recomendada, executável)

```bash
# 1) Conferir os chunks sem enviar nada (12 chunks: 5 runbooks + histórico)
node ingestao/ingerir.mjs --dry-run

# 2) Indexar de verdade com Gemini, o provedor escolhido
#    (segredos só por variável de ambiente)
EMBEDDING_PROVIDER=gemini GEMINI_API_KEY=... \
SUPABASE_URL=https://SEU-PROJETO.supabase.co \
SUPABASE_SERVICE_ROLE_KEY=... node ingestao/ingerir.mjs
```

O script divide os documentos em chunks de ~800 caracteres (overlap 100),
gera os embeddings e grava em `public.documents` com metadados (`fonte`,
`categoria`, `servico`, `chunk`, `demonstracao`, `data_ingestao`). É
idempotente: rodar de novo substitui a ingestão anterior, sem duplicar.
Confira depois: `select count(*) from public.documents;` deve ser 12.

### Opção B: workflow temporário no n8n

`Manual Trigger → Read Binary Files (ou HTTP Request para os .md) →
Default Data Loader → Recursive Character Text Splitter (chunk 800, overlap 100) →
Supabase Vector Store (modo Insert)`, com embeddings na **mesma dimensão do
schema**. Execute uma vez por documento e desative esse workflow depois.
