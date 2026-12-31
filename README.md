# Observabilidade Inteligente: Sistema de Monitoramento com RAG, MCP e Agentes de IA no n8n

Projeto da disciplina **Métricas e Monitoramento de Aplicações Low Code**
(UniFECAF EAD). O sistema recebe o relato de um incidente pelo Telegram,
recupera contexto de uma base vetorial (Supabase, PostgreSQL e pgvector),
consulta ferramentas de monitoramento via MCP, classifica a ocorrência,
recomenda uma ação com base nas fontes e só executa passos relevantes depois
de **validação humana**. Cada execução fica registrada, com indicadores.

A parte teórica está em [`docs/parte-teorica.md`](docs/parte-teorica.md) e o
roteiro do vídeo pitch em [`docs/roteiro-pitch.md`](docs/roteiro-pitch.md).

> Os documentos de `conhecimento/` são fictícios, para demonstração. As
> saídas da seção 6 foram obtidas em teste real em 31/12/2026, com n8n
> local, Supabase e Telegram.

---

## 1. Problema e processo escolhido

**Processo:** monitoramento e apoio operacional de aplicações low-code e
automações mantidas por uma equipe de tecnologia.

**Problema identificado:** quando uma automação falha, a informação para
diagnosticar está espalhada: o alerta chega por um canal, o histórico de
incidentes está em outro sistema e o runbook, num documento que só uma pessoa
conhece. O monitoramento tradicional avisa que quebrou, mas não diz o que
quebrou, se já aconteceu antes nem qual é o próximo passo seguro. O tempo de
diagnóstico acaba maior que o de correção.

## 2. Solução desenvolvida

Workflow do n8n, de ponta a ponta:

1. **Entrada:** a equipe descreve o incidente em linguagem natural em um bot
   do Telegram.
2. **Validação e normalização:** a mensagem é limpa e validada antes de
   qualquer chamada de IA. Mensagem vazia ou curta demais é devolvida com
   pedido de mais detalhes, sem consumir cota de modelo.
3. **Agente de IA:** um agente baseado em modelo de linguagem consulta a base
   de conhecimento por RAG e as ferramentas de monitoramento via MCP antes de
   concluir.
4. **Classificação estruturada:** a saída do agente segue um schema JSON com
   categoria, severidade, resumo, evidências, ação recomendada e confiança.
5. **Validação humana:** ação relevante ou severidade alta ou crítica pausa o
   fluxo e pede aprovação por botões no Telegram, com limite de espera de
   4 horas.
6. **Resposta:** quem relatou o incidente recebe a classificação, o contexto
   recuperado, a recomendação e o desfecho da validação.
7. **Registro e indicadores:** cada execução grava uma linha na tabela
   `execucoes`, e visões SQL resumem os indicadores do sistema.
8. **Tratamento de erros:** o fluxo principal tem saída de erro dedicada no
   agente e um workflow de erros separado, acionado por Error Trigger, como
   rede de segurança.

Validar antes da IA evita gastar cota com entrada inválida, como no trabalho
anterior. E a IA recomenda, a pessoa decide.

## 3. Arquitetura da solução

```mermaid
flowchart TD
    U[Equipe no Telegram] -->|descreve o incidente| T[Telegram Trigger]
    T --> V[Validar e normalizar]
    V -->|inválida| P[Pedir mais detalhes]
    V -->|válida| A[Agente de IA]
    A -.->|RAG: busca semântica| VS[(Supabase Vector Store<br/>pgvector)]
    A -.->|ferramentas via MCP| MCP[Servidor MCP do repositório<br/>mcp-server, somente leitura]
    A --> C[Interpretar classificação<br/>saída estruturada]
    C --> H{Ação relevante ou<br/>severidade alta?}
    H -->|sim| AP[Aprovação humana<br/>botões no Telegram e Wait]
    AP -->|aprovado| EX[Executar ação<br/>simulação no protótipo]
    AP -->|rejeitado| R[Montar resposta e registro]
    H -->|não| R
    EX --> R
    A -->|erro| E[Tratar erro]
    E --> R2[Responder e registrar falha]
    R --> TG[Responder no Telegram]
    TG --> LOG[(Tabela execucoes<br/>indicadores)]
```

### 3.1 Principais nós do workflow

**Quadro 1: mapeamento dos principais nós do workflow no n8n**

| Nó | Tipo (n8n) | Decisão arquitetural |
|---|---|---|
| Telegram Trigger | `telegramTrigger` | Recebe as mensagens do bot, interface de entrada da equipe |
| Validar e normalizar | `code` | Limpa o texto, exige descrição mínima e marca o instante de início para o cálculo do tempo de processamento |
| Mensagem válida? | `if` | Desvia mensagens curtas sem chamar a IA e registra a tentativa como mensagem inválida |
| Agente de observabilidade | `agent` (LangChain) | Interpreta o relato, consulta as ferramentas, classifica e recomenda |
| Modelo de linguagem | `lmChatGoogleGemini` | Modelo do agente: Google Gemini `gemini-3.5-flash-lite`, temperatura 0.2, para priorizar determinismo. Confira o modelo e a credencial Google Gemini na importação |
| Parser de saída estruturada | `outputParserStructured` | Força a resposta em JSON com schema (categoria, severidade, evidências, confiança), permitindo decisões automáticas no restante do fluxo |
| Busca na base de conhecimento (RAG) | `vectorStoreSupabase` (retrieve-as-tool) | Recupera trechos de runbooks e incidentes por similaridade semântica |
| Embeddings | `embeddingsGoogleGemini` | Google Gemini `gemini-embedding-001`, com 768 dimensões |
| Ferramentas MCP de monitoramento | `mcpClientTool` | Expõe ao agente as 3 ferramentas somente leitura do servidor MCP incluído em [`mcp-server/`](mcp-server/README.md) |
| Recuperar registro | `code` | Recupera o registro de indicadores depois da resposta no Telegram, cuja saída substitui o item. Sem este nó, a gravação em `execucoes` perderia os campos |
| Interpretar classificação | `code` | Decide se o caso exige validação humana |
| Pedir aprovação e Aguardar decisão | `telegram` e `wait` (webhook) | Botões Aprovar e Rejeitar no Telegram. O fluxo pausa até a decisão, com limite de 4 horas |
| Executar ação aprovada (simulação) | `code` | No protótipo, registra a ação aprovada. Em produção, este nó seria trocado pela chamada real ao sistema interno |
| Montar resposta e registro | `code` | Monta o texto ao usuário e a linha de indicadores |
| Registrar execução e indicadores | `supabase` (create) | Grava a execução na tabela `execucoes` |
| Tratar erro | `code` (saída de erro do agente) | Registra a falha com a etapa em que ocorreu e responde ao usuário sem derrubar o atendimento |

O workflow de erros (`workflow/observabilidade-inteligente-erros.workflow.json`)
é Error Trigger, formatação do alerta e envio ao Telegram do responsável,
para nenhuma falha ficar silenciosa.

> **Confira na importação:** nomes de parâmetros dos nós MCP Client Tool e
> Supabase Vector Store variam entre versões do n8n. Se algum campo vier
> vazio, preencha pela interface seguindo o Quadro 1 e a nota adesiva do
> workflow. Vale o mesmo para os botões de aprovação (`$execution.resumeUrl`).

## 4. Tecnologias, modelos e integrações

**Quadro 2: sistemas e serviços integrados**

| Sistema ou serviço | Papel na solução |
|---|---|
| n8n (self-hosted) | Orquestração low-code, nós de IA (LangChain), controle condicional e guarda segura de credenciais |
| Telegram Bot API | Interface de entrada, de resposta e de aprovação humana |
| Google Gemini `gemini-3.5-flash-lite` | Modelo de linguagem do agente, com temperatura 0.2. Provedor escolhido do projeto. Confira o modelo disponível e a credencial Google Gemini na importação |
| Google Gemini `gemini-embedding-001` | Geração de embeddings com 768 dimensões. A coluna `vector(768)` do schema padrão acompanha essa escolha |
| Supabase (PostgreSQL e pgvector) | Base vetorial, função `match_documents`, tabela `execucoes` e visões de indicadores, com RLS ligada |
| Servidor MCP incluído no repositório | Node.js com o SDK oficial do protocolo, transporte Streamable HTTP. Expõe `consultar_status_servico`, `listar_execucoes_recentes` e `verificar_saude_integracao`, todas somente leitura sobre dados de demonstração |
| Documentos em `conhecimento/` | Fontes de conhecimento de demonstração, indexadas com chunking no Supabase |

## 5. Como configurar e executar

### 5.1 Pré-requisitos

1. n8n self-hosted acessível por HTTPS público. O Telegram Trigger e o Wait
   via webhook precisam receber chamadas externas. Em teste local, use um
   túnel. Exemplo rápido com Docker:

   ```bash
   docker volume create n8n_data
   docker run -d --name n8n -p 5678:5678 \
     -e N8N_WEBHOOK_URL=https://SEU-DOMINIO-OU-TUNEL/ \
     -e WEBHOOK_URL=https://SEU-DOMINIO-OU-TUNEL/ \
     -e N8N_PROXY_HOPS=1 \
     -v n8n_data:/home/node/.n8n docker.n8n.io/n8nio/n8n
   ```

   As duas variáveis de webhook são por compatibilidade entre versões do
   n8n. No PowerShell, rode o `docker run` em uma linha só. Se o túnel mudar
   de URL, recrie o contêiner com a URL nova (restart mantém as variáveis
   antigas) e republique o workflow.

2. Conta no Supabase com projeto criado, chave da API do Gemini criada no
   Google AI Studio e um bot do Telegram criado com o @BotFather.
3. Node.js 18 ou superior para o servidor MCP incluído, na porta 3333.

### 5.2 Passo a passo

1. **Banco de dados:** no SQL Editor do Supabase, execute
   [`supabase/schema-gemini-768.sql`](supabase/schema-gemini-768.sql) inteiro
   (schema padrão, `vector(768)`). Ele cria pgvector, `documents`,
   `match_documents`, `execucoes` e as visões de indicadores, com RLS.
2. **Indexação da base de conhecimento:** rode o script de ingestão incluído,
   que faz chunking, gera embeddings e grava no Supabase de forma idempotente:
   `EMBEDDING_PROVIDER=gemini GEMINI_API_KEY=... SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node ingestao/ingerir.mjs`.
   Antes, o comando `node ingestao/ingerir.mjs --dry-run` mostra os 12 chunks
   sem enviar nada. Confira com `select count(*) from public.documents;`,
   que deve retornar valor maior que zero. Detalhes em
   [`conhecimento/README.md`](conhecimento/README.md).
3. **Importação dos workflows:** no n8n, em Workflows, use a opção Import
   from File para importar
   `workflow/observabilidade-inteligente.workflow.json` e
   `workflow/observabilidade-inteligente-erros.workflow.json`.
4. **Credenciais:** crie as credenciais no n8n, nunca no repositório.
   - Telegram Bot: token do @BotFather.
   - Google Gemini: chave da API do Gemini, criada no Google AI Studio.
   - Supabase: URL do projeto e **service_role key**, que fica somente no n8n.

   Selecione cada credencial nos nós correspondentes. O JSON traz apenas
   nomes de referência, sem segredos.
5. **Ajustes obrigatórios no workflow principal:**
   - No nó Pedir aprovação no Telegram, troque
     `CONFIGURAR_CHAT_ID_DO_APROVADOR` pelo chat ID de quem aprova. Para
     descobrir o chat ID, envie uma mensagem ao bot e leia o `chat.id` na
     execução do Trigger.
   - No nó Ferramentas MCP, suba o servidor incluído com
     `cd mcp-server && npm install && npm start` e confira o endpoint. O
     padrão é `http://host.docker.internal:3333/mcp`, para n8n em Docker com
     o servidor no host. Fora do Docker, use `http://localhost:3333/mcp`. O
     transporte é HTTP Streamable, com autenticação None em rede local ou
     Bearer Auth se definir `MCP_AUTH_TOKEN`, conforme
     [`mcp-server/README.md`](mcp-server/README.md).
   - Confira o modelo, a temperatura e os parâmetros do Vector Store:
     `tableName=documents`, `queryName=match_documents` e `topK=4`.
   - **Confira o retry** nos nós que chamam serviços externos (modelo,
     embeddings, Supabase, Telegram) e configure retry com intervalo onde a
     versão permitir, como no trabalho anterior.
6. **Workflow de erros:** no fluxo principal, em Settings, na opção Error
   Workflow, selecione o workflow de erros importado. Troque
   `CONFIGURAR_CHAT_ID_DO_RESPONSAVEL` pelo chat ID do responsável e ative os
   dois workflows.
7. **Testes:** rode os casos de
   [`exemplos/exemplos-teste.md`](exemplos/exemplos-teste.md), cole as saídas
   reais obtidas e confira os indicadores no Supabase.

## 6. Cenários de teste e resultados esperados

**Quadro 3: cenários planejados, com resultado esperado**

| Cenário | Entrada | Resultado esperado |
|---|---|---|
| 1. Incidente principal com aprovação | Relato de indisponibilidade com ação relevante ou severidade alta | O fluxo pausa, pede aprovação por botões, e somente depois da aprovação responde a quem relatou e registra a execução |
| 2. Rejeição ou contexto insuficiente | Caso em que o aprovador rejeita, ou relato sem contexto suficiente na base | Nada é executado. O desfecho fica registrado como rejeição ou sem contexto suficiente, com escalação para especialista |
| 3. Mensagem inválida | Mensagem vazia ou curta demais | O fluxo pede mais detalhes sem chamar a IA e registra a tentativa como mensagem inválida |

Entrada usada no teste real do cenário 1, pelo Telegram:

> Os clientes estão recebendo erro ao gerar boletos desde as 9h. O serviço
> de emissão retorna timeout e alguns boletos não são criados. Preciso de
> uma análise e de uma ação recomendada.

Saída real obtida após a aprovação humana:

```
Incidente classificado: errodeintegracao (severidade alta)
Resumo: O serviço de emissão de boletos encontra-se degradado devido a
timeouts causados por instabilidade no provedor de pagamentos externo, com
42 itens represados na fila desde as 09:00.
Contexto recuperado:
- Status do serviço 'emissao-boletos' está 'degradado' com detalhe sobre o
  provedor de pagamentos instável desde as 09:00 e fila represada de 42 itens.
- Execuções recentes mostram erro por timeout ao chamar o provedor de
  pagamentos às 09:02.
Ação recomendada: Verificar o status da API do provedor de pagamentos
externo, notificar a equipe de infraestrutura/integrações para acompanhar a
instabilidade do provedor e aguardar a normalização ou acionar o suporte do
gateway de pagamento, monitorando a fila represada de 42 itens.
Ação aprovada por validação humana e registrada.
```

No teste de rejeição, o mesmo relato foi classificado como
`indisponibilidade`, severidade alta e confiança 0.85. Depois do toque em
Rejeitar, a resposta foi: "Ação NÃO aprovada na validação humana. Caso
escalado para análise manual." No teste de mensagem inválida, a entrada
`oi` recebeu a resposta "Descrição muito curta. Descreva o sintoma, o
serviço afetado e desde quando.", sem chamar o agente. As execuções foram
gravadas na tabela `execucoes` do Supabase.

Os demais casos, incluindo integração com CRM, contexto insuficiente,
mensagem inválida e rejeição na aprovação, estão em
[`exemplos/exemplos-teste.md`](exemplos/exemplos-teste.md).

## 7. Evidências de funcionamento

Preencher **após** configurar e testar com credenciais próprias, sem imagem
fabricada. Salve cada print como PNG em `docs/evidencias/` e referencie por
**caminho relativo**, como nas linhas comentadas abaixo. Não cole imagem no
editor do GitHub: o endereço gerado é temporário, expira e o print some na
avaliação (foi o desconto do trabalho anterior). Ao final, confira em janela
anônima se cada imagem carrega e abre. Antes de capturar, tela limpa, sem
credencial nem dado pessoal. Passo a passo em
[`docs/evidencias/README.md`](docs/evidencias/README.md).

<!-- Descomentar após salvar os prints em docs/evidencias/ -->
<!-- ![Workflow principal no n8n](docs/evidencias/01-workflow-n8n.png) -->
<!-- ![Conversa no Telegram, caso 1](docs/evidencias/02-telegram-caso1.png) -->
<!-- ![Validação humana no Telegram](docs/evidencias/03-aprovacao-botoes.png) -->
<!-- ![Servidor MCP e ferramentas](docs/evidencias/04-mcp-ferramentas.png) -->
<!-- ![Indicadores no Supabase](docs/evidencias/05-supabase-indicadores.png) -->

- [x] Saídas reais dos casos coladas em [`exemplos/exemplos-teste.md`](exemplos/exemplos-teste.md)
- [ ] Prints salvos como arquivos em `docs/evidencias/` e referenciados por caminho relativo
- [ ] Repositório aberto em janela anônima, com todas as imagens carregando e abrindo ao clique

## 8. Indicadores de funcionamento

Os indicadores são gravados a cada execução na tabela `execucoes` e resumidos
nas visões SQL `indicadores_resumo` e `indicadores_por_categoria`.

**Quadro 4: indicadores utilizados para avaliar a solução**

| Indicador | Como é calculado | Para que serve |
|---|---|---|
| Taxa de sucesso | Média de `sucesso`, em percentual | Confiabilidade geral do fluxo |
| Tempo médio de processamento | Média de `duracao_ms` | Desempenho e degradação de integrações |
| Confiança média | Média de `confianca` | Qualidade percebida das classificações |
| Contexto suficiente | Média de `contexto_suficiente`, em percentual | Cobertura da base de conhecimento |
| Com validação humana | Média de `precisou_aprovacao`, em percentual | Quanto o humano ainda decide, o que indica candidatos a automação |
| Total de erros | Registros com `desfecho = 'erro'`, com a coluna `etapa` | Falhas por período e por etapa, validação ou agente |
| Mensagens inválidas e aprovações expiradas | Registros com o `desfecho` correspondente | Qualidade da entrada e gargalo de aprovação humana |
| Ocorrências por categoria e severidade | Visão `indicadores_por_categoria` | Onde os incidentes se concentram |

Mensagem inválida e aprovação expirada também são registradas: são sinal de
funcionamento, não ruído.

## 9. Segurança de credenciais, dados e integrações

1. **Credenciais fora do código:** tokens e chaves vivem apenas nas
   credenciais do n8n. O workflow exportado e este repositório não contêm
   segredos, e o `.gitignore` bloqueia arquivos `.env` e arquivos locais.
2. **Supabase:** as tabelas têm RLS ligada. A service_role key é usada somente
   pelo n8n, no servidor, e nunca é exposta a cliente nem publicada em
   prints.
3. **OWASP para IA generativa:** mensagem do usuário e documentos
   recuperados são dados, não instruções (injeção de prompt). A saída do
   modelo é validada por schema (confiança excessiva), as ferramentas MCP
   são só as configuradas, de leitura, e a validação humana é a última
   barreira.
4. **Aprovação:** os botões usam a URL de retomada do Wait; trate o chat do
   aprovador como canal privilegiado. Em produção, valide a identidade de
   quem aprova em vez de confiar só no link (limitação na seção 11).
5. **Dados pessoais:** não envie dados de clientes ao bot nem à base. A
   tabela `execucoes` guarda só metadados, e o relato ao modelo, só o
   necessário para classificar. Em prints e vídeo, tela limpa.

## 10. Custo estimado e provedor de IA

Provedor: Google Gemini, `gemini-3.5-flash-lite` no agente e
`gemini-embedding-001` (768 dimensões) nos embeddings. Por isso o schema
padrão é [`supabase/schema-gemini-768.sql`](supabase/schema-gemini-768.sql)
e a ingestão roda com `EMBEDDING_PROVIDER=gemini`.

1. **Chave e custo:** a chave é da API do Gemini (Google AI Studio), com
   cotas próprias; a assinatura Google AI Pro do aplicativo é separada e não
   vira cota de API. Confira limites e preços vigentes e defina um teto de
   uso. Com 12 chunks e poucos casos de teste, o consumo esperado é pequeno;
   o gasto depende das chamadas a ferramentas (limite de 8 iterações).
2. **Coerência de dimensão:** `gemini-embedding-001` gera **768 dimensões**.
   Ingestão e busca precisam usar o mesmo modelo e a mesma dimensão, pois
   vetores de modelos diferentes não são comparáveis. Trocar de provedor
   exige rodar o schema correspondente e reindexar a base inteira.
3. **Alternativa OpenAI, apenas como referência:** quem preferir OpenAI pode
   trocar os nós para `lmChatOpenAi` e `embeddingsOpenAi`, rodar
   [`supabase/schema.sql`](supabase/schema.sql), com `vector(1536)`, e
   reindexar com `EMBEDDING_PROVIDER=openai`. Não é o caminho usado neste
   projeto.

## 11. Limitações conhecidas

1. A execução da ação aprovada é **simulada**, em um nó Code. Em produção,
   esse nó deve ser substituído pela chamada real à API interna, mantendo a
   validação humana antes dela.
2. A base de conhecimento é de **demonstração**. A qualidade das respostas
   depende de runbooks reais e atualizados.
3. As ferramentas MCP retornam **dados de demonstração**, identificados em
   cada resposta. Sem o servidor no ar, o agente trabalha só com RAG.
4. A aprovação por link do Wait **não autentica o aprovador**. É aceitável no
   protótipo e insuficiente para produção.
5. Os parâmetros de alguns nós variam entre versões do n8n e precisam ser
   conferidos na importação, conforme a nota da seção 3.1.
6. Custos de API, de modelo e de embeddings, crescem com o uso. A validação
   prévia da entrada e o `topK` pequeno ajudam a controlar.

## 12. Estrutura do repositório

```
.
├── README.md
├── workflow/
│   ├── observabilidade-inteligente.workflow.json        # fluxo principal
│   └── observabilidade-inteligente-erros.workflow.json  # rede de segurança
├── supabase/
│   ├── schema-gemini-768.sql                            # padrão: pgvector 768 (Gemini)
│   └── schema.sql                                       # alternativa OpenAI (1536)
├── mcp-server/                                          # servidor MCP, somente leitura
├── ingestao/
│   └── ingerir.mjs                                      # indexação da base RAG
├── conhecimento/                                        # base RAG de demonstração
├── exemplos/
│   └── exemplos-teste.md                                # casos de teste
└── docs/
    ├── parte-teorica.md / .pdf
    ├── roteiro-pitch.md
    └── evidencias/                                      # prints reais, como arquivos
```

## 13. Referências

- n8n: documentação oficial, seção de IA e LangChain. Disponível em:
  <https://docs.n8n.io/advanced-ai/>
- Model Context Protocol: documentação oficial. Disponível em:
  <https://modelcontextprotocol.io/>
- Google Gemini: documentação da API do Gemini. Disponível em:
  <https://ai.google.dev/gemini-api/docs>
- Supabase: documentação de banco de dados e vetores (pgvector). Disponível
  em: <https://supabase.com/docs/guides/database/extensions/pgvector>
- PostgreSQL: documentação oficial. Disponível em:
  <https://www.postgresql.org/docs/>
- OWASP: Top 10 for LLM Applications. Disponível em:
  <https://genai.owasp.org/llm-top-10/>
- Material da disciplina Métricas e Monitoramento de Aplicações Low Code
  (UniFECAF EAD).

## Autor

**Aysllan Lima Rodrigues**, Graduação Tecnológica em Inteligência Artificial e
Automação Digital (UniFECAF, 2026).
