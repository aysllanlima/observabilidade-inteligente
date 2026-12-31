# Base de conhecimento (dados de demonstração)

> ⚠️ Todos os documentos desta pasta são **fictícios**, criados apenas para
> demonstrar o RAG do Observabilidade Inteligente. Não descrevem sistemas reais.

## Como indexar no Supabase

Pré-requisito: rodar o schema padrão
[`../supabase/schema-gemini-768.sql`](../supabase/schema-gemini-768.sql)
(Gemini, `vector(768)`) no SQL Editor do Supabase. O
[`../supabase/schema.sql`](../supabase/schema.sql), da OpenAI com
`vector(1536)`, é apenas a alternativa. Rode um dos dois, conforme o
provedor de embeddings, nunca os dois.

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

O script divide cada documento em chunks de ~800 caracteres (overlap 100),
gera o embedding de cada chunk, grava em `public.documents` com metadados
(`fonte`, `categoria`, `servico`, `chunk`, `demonstracao`, `data_ingestao`) e
é idempotente: rodar de novo apaga a ingestão anterior desta pasta antes de
inserir, sem duplicar. Confira depois:
`select count(*) from public.documents;` deve ser 12.

### Opção B: workflow temporário no n8n

`Manual Trigger → Read Binary Files (ou HTTP Request para os .md) →
Default Data Loader → Recursive Character Text Splitter (chunk 800, overlap 100) →
Supabase Vector Store (modo Insert)`, com o nó de embeddings do provedor
escolhido conectado ao Vector Store, na **mesma dimensão do schema**.
Execute uma vez por documento e desative o workflow de ingestão depois,
pois ele não faz parte do fluxo principal.
