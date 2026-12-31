# Observabilidade Inteligente: Sistema de Monitoramento com RAG, MCP e Agentes de IA no n8n

Projeto prático desenvolvido para a disciplina **Métricas e Monitoramento de
Aplicações Low Code** (UniFECAF EAD). O sistema recebe o relato de um incidente
pelo Telegram, recupera contexto de uma base de conhecimento vetorial
(Supabase com PostgreSQL e pgvector), consulta ferramentas de monitoramento
via MCP (Model Context Protocol), classifica a ocorrência, recomenda uma ação
fundamentada nas fontes consultadas e somente executa passos relevantes depois
de **validação humana**. Cada execução é registrada em tabela própria, com
indicadores que permitem avaliar o funcionamento do fluxo.

A parte teórica está em [`docs/parte-teorica.md`](docs/parte-teorica.md) e o
roteiro do vídeo pitch em [`docs/roteiro-pitch.md`](docs/roteiro-pitch.md).

> **Nota de transparência:** os documentos da base de conhecimento, na pasta
> `conhecimento/`, são fictícios e servem para demonstração. As capturas de
> tela e as saídas reais devem ser geradas na configuração com as credenciais
> de quem executa, conforme a seção 7 deste README. Nenhum print e nenhum
> resultado de teste é fabricado neste repositório.

---

## 1. Problema e processo escolhido

**Processo:** monitoramento e apoio operacional de aplicações low-code e
automações mantidas por uma equipe de tecnologia.

**Problema identificado:** quando uma automação falha, a informação necessária
para diagnosticar está espalhada. O alerta chega por um canal, o histórico de
incidentes semelhantes está em outro sistema e o procedimento de correção
(runbook) está em um documento que somente uma pessoa da equipe conhece. O
monitoramento tradicional avisa que algo quebrou, mas não ajuda a responder o
que quebrou, se já aconteceu antes, qual é o impacto e qual é o próximo passo
seguro. Com isso, o tempo de diagnóstico supera o tempo de correção e a
análise depende de especialistas.

## 2. Solução desenvolvida

A solução é um workflow do n8n, de ponta a ponta, organizado nas seguintes
etapas:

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

A decisão de validar a entrada antes da IA segue a mesma lógica aplicada no
trabalho anterior do autor: entradas inválidas não devem consumir APIs
externas nem gerar custo. A decisão de exigir validação humana segue o
princípio de que a IA recomenda e a pessoa decide, o que limita o impacto de
uma recomendação incorreta.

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
| Modelo de linguagem | `lmChatGoogleGemini` | Modelo do agente: Google Gemini `gemini-2.5-flash`, temperatura 0.2, para priorizar determinismo. Confira o modelo e a credencial Google Gemini na importação |
| Parser de saída estruturada | `outputParserStructured` | Força a resposta em JSON com schema (categoria, severidade, evidências, confiança), permitindo decisões automáticas no restante do fluxo |
| Busca na base de conhecimento (RAG) | `vectorStoreSupabase` (retrieve-as-tool) | Recupera trechos de runbooks e incidentes por similaridade semântica |
| Embeddings | `embeddingsGoogleGemini` | Google Gemini `text-embedding-004`, com 768 dimensões |
| Ferramentas MCP de monitoramento | `mcpClientTool` | Expõe ao agente as 3 ferramentas somente leitura do servidor MCP incluído em [`mcp-server/`](mcp-server/README.md) |
| Recuperar registro | `code` | Recupera o registro de indicadores depois da resposta no Telegram, cuja saída substitui o item. Sem este nó, a gravação em `execucoes` perderia os campos |
| Interpretar classificação | `code` | Decide se o caso exige validação humana |
| Pedir aprovação e Aguardar decisão | `telegram` e `wait` (webhook) | Botões Aprovar e Rejeitar no Telegram. O fluxo pausa até a decisão, com limite de 4 horas |
| Executar ação aprovada (simulação) | `code` | No protótipo, registra a ação aprovada. Em produção, este nó seria trocado pela chamada real ao sistema interno |
| Montar resposta e registro | `code` | Monta o texto ao usuário e a linha de indicadores |
| Registrar execução e indicadores | `supabase` (create) | Grava a execução na tabela `execucoes` |
| Tratar erro | `code` (saída de erro do agente) | Registra a falha com a etapa em que ocorreu e responde ao usuário sem derrubar o atendimento |

O workflow de erros, em
`workflow/observabilidade-inteligente-erros.workflow.json`, segue a sequência
Error Trigger, formatação do alerta e envio ao Telegram do responsável. Ele
cobre falhas não previstas no fluxo principal, para que nenhuma falha fique
silenciosa.

> **Confira na importação:** os nomes de parâmetros dos nós MCP Client Tool e
> Supabase Vector Store variam entre versões do n8n. O JSON usa os nomes
> documentados nas versões recentes. Se algum campo vier vazio após a
> importação, preencha pela interface seguindo o Quadro 1 e a nota adesiva
> dentro do próprio workflow. O mesmo cuidado vale para os botões de
> aprovação, que usam a URL de retomada do nó Wait (`$execution.resumeUrl`).

## 4. Tecnologias, modelos e integrações

**Quadro 2: sistemas e serviços integrados**

| Sistema ou serviço | Papel na solução |
|---|---|
| n8n (self-hosted) | Orquestração low-code, nós de IA (LangChain), controle condicional e guarda segura de credenciais |
| Telegram Bot API | Interface de entrada, de resposta e de aprovação humana |
| Google Gemini `gemini-2.5-flash` | Modelo de linguagem do agente, com temperatura 0.2. Provedor escolhido do projeto. Confira o modelo disponível e a credencial Google Gemini na importação |
| Google Gemini `text-embedding-004` | Geração de embeddings com 768 dimensões. A coluna `vector(768)` do schema padrão acompanha essa escolha |
| Supabase (PostgreSQL e pgvector) | Base vetorial, função `match_documents`, tabela `execucoes` e visões de indicadores, com RLS ligada |
| Servidor MCP incluído no repositório | Node.js com o SDK oficial do protocolo, transporte Streamable HTTP. Expõe `consultar_status_servico`, `listar_execucoes_recentes` e `verificar_saude_integracao`, todas somente leitura sobre dados de demonstração |
| Documentos em `conhecimento/` | Fontes de conhecimento de demonstração, indexadas com chunking no Supabase |

Para subir o servidor MCP, execute `cd mcp-server && npm install && npm start`.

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

   As duas variáveis de webhook são passadas por compatibilidade entre
   versões do n8n: `N8N_WEBHOOK_URL` nas recentes e `WEBHOOK_URL` nas
   anteriores. No PowerShell do Windows, rode o `docker run` em uma linha só,
   sem as barras invertidas de continuação. Se usar um túnel temporário, a URL
   muda a cada reinício do túnel. Nesse caso, recrie o contêiner com a URL
   nova, pois um simples restart mantém as variáveis antigas, e republique o
   workflow.

2. Conta no Supabase com projeto criado, chave da API do Gemini criada no
   Google AI Studio e um bot do Telegram criado com o @BotFather.
3. Node.js 18 ou superior para o servidor MCP incluído, na porta 3333.

### 5.2 Passo a passo

1. **Banco de dados:** no SQL Editor do Supabase, execute
   [`supabase/schema-gemini-768.sql`](supabase/schema-gemini-768.sql) inteiro,
   que é o schema padrão do projeto, com `vector(768)` para os embeddings do
   Gemini. Ele cria a extensão
   pgvector, a tabela `documents`, a função `match_documents`, a tabela
   `execucoes` e as visões de indicadores, com RLS ligada.
2. **Indexação da base de conhecimento:** rode o script de ingestão incluído,
   que faz chunking, gera embeddings e grava no Supabase de forma idempotente:
   `EMBEDDING_PROVIDER=gemini GEMINI_API_KEY=... SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node ingestao/ingerir.mjs`.
   Antes, o comando `node ingestao/ingerir.mjs --dry-run` mostra os 12 chunks
   sem enviar nada. Confira com `select count(*) from public.documents;`,
   que deve retornar valor maior que zero. Detalhes e alternativa via
   workflow n8n estão em [`conhecimento/README.md`](conhecimento/README.md).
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
   - **Confira as novas tentativas (retry) nos nós que chamam serviços
     externos** depois da importação, principalmente modelo de linguagem,
     embeddings, Supabase e Telegram. Se a versão do n8n permitir, configure
     retry com intervalo nos nós críticos, como foi feito no trabalho
     anterior do autor, e registre a configuração adotada. Chamadas externas
     oscilam por rede, limite de uso e indisponibilidade, e o retry evita que
     uma falha transitória derrube o atendimento.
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

Exemplo de entrada do cenário 1, pelo Telegram:

> O fluxo de emissão de boletos parou de responder desde as 9h e os clientes
> estão reclamando que o boleto não chega.

Formato da saída esperada. O conteúdo real depende do modelo e da base, e
deve ser substituído pela saída obtida no teste:

```
Incidente classificado: indisponibilidade (severidade alta)
Resumo: Emissão de boletos indisponível desde as 9h, com reclamações de clientes.
Contexto recuperado:
- Runbook de emissão de boletos: confirmar status do provedor antes de reiniciar.
- INC-001: parada anterior causada pelo provedor, com fila represada reprocessada.
Ação recomendada: Confirmar o status do provedor de pagamentos. Se estiver
normal, verificar o token e reprocessar a fila represada.
Ação aprovada por validação humana e registrada.
```

Os demais casos, incluindo integração com CRM, contexto insuficiente,
mensagem inválida e rejeição na aprovação, estão em
[`exemplos/exemplos-teste.md`](exemplos/exemplos-teste.md).

## 7. Evidências de funcionamento

Esta seção deve ser preenchida **após** a configuração e os testes com
credenciais próprias. Não use imagens fabricadas.

**Como registrar os prints, para que eles continuem acessíveis na avaliação:**
salve cada captura como arquivo PNG dentro da pasta `docs/evidencias/` deste
repositório e referencie o arquivo no README por **caminho relativo**, como
nos placeholders comentados abaixo. Não cole as imagens diretamente no
editor do GitHub: imagens coladas dessa forma ficam com endereços temporários
e assinados, que expiram, e quem avalia depois não consegue abrir os prints.
Foi exatamente esse o desconto recebido pelo autor no trabalho anterior. Ao
final, abra o repositório em janela anônima, confirme que cada imagem carrega
e clique em cada uma para verificar que ela abre.

Confira também a tela limpa antes de capturar: nenhuma credencial, token ou
dado pessoal pode aparecer. O passo a passo está em
[`docs/evidencias/README.md`](docs/evidencias/README.md).

<!-- 01-workflow-n8n.png: workflow principal completo no n8n, sem nó de credencial aberto -->
<!-- ![Workflow principal no n8n](docs/evidencias/01-workflow-n8n.png) -->

<!-- 02-telegram-caso1.png: conversa do caso 1, com relato, classificação, contexto e desfecho -->
<!-- ![Conversa no Telegram, caso 1](docs/evidencias/02-telegram-caso1.png) -->

<!-- 03-aprovacao-botoes.png: mensagem de validação humana com botões Aprovar e Rejeitar -->
<!-- ![Validação humana no Telegram](docs/evidencias/03-aprovacao-botoes.png) -->

<!-- 04-mcp-ferramentas.png: servidor MCP rodando e ferramentas visíveis no nó MCP Client Tool -->
<!-- ![Servidor MCP e ferramentas](docs/evidencias/04-mcp-ferramentas.png) -->

<!-- 05-supabase-indicadores.png: tabela execucoes e visão indicadores_resumo no Supabase -->
<!-- ![Indicadores no Supabase](docs/evidencias/05-supabase-indicadores.png) -->

- [ ] Saídas reais dos casos coladas em [`exemplos/exemplos-teste.md`](exemplos/exemplos-teste.md)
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

Inclusive as tentativas que não viram caso, como mensagem curta demais e
aprovação que expira após 4 horas, são registradas, porque também são sinal
de funcionamento do sistema.

## 9. Segurança de credenciais, dados e integrações

1. **Credenciais fora do código:** tokens e chaves vivem apenas nas
   credenciais do n8n. O workflow exportado e este repositório não contêm
   segredos, e o `.gitignore` bloqueia arquivos `.env` e arquivos locais.
2. **Supabase:** as tabelas têm RLS ligada. A service_role key é usada somente
   pelo n8n, no servidor, e nunca é exposta a cliente nem publicada em
   prints.
3. **OWASP para IA generativa:** a mensagem do usuário e os documentos
   recuperados são tratados como dados, e não como instruções, o que mitiga
   injeção de prompt. A saída do modelo é validada por schema antes de
   qualquer decisão, o que mitiga confiança excessiva. As ferramentas MCP
   expostas são somente as configuradas no nó, todas de leitura, e a validação
   humana é a última barreira antes de ações relevantes.
4. **Aprovação:** os botões usam a URL de retomada do Wait. O chat do
   aprovador deve ser tratado como canal privilegiado, com participação
   limitada. Em produção, o correto é validar a identidade de quem aprova, por
   callback assinado ou usuário autorizado, em vez de confiar somente no
   link. Essa limitação é reconhecida na seção 11.
5. **Dados pessoais:** não envie dados pessoais de clientes ao bot nem os
   grave na base de conhecimento. A tabela `execucoes` guarda apenas
   metadados do caso. Em linha com a minimização de dados, o relato enviado
   ao modelo deve conter somente o necessário para classificar o incidente.
6. **Tela limpa em prints e vídeo:** confira os nós abertos e as abas do
   navegador antes de capturar. Nenhuma credencial, token ou dado pessoal
   pode aparecer.

## 10. Custo estimado e provedor de IA

O provedor escolhido é o Google Gemini, com `gemini-2.5-flash` como modelo
de linguagem do agente e `text-embedding-004` para os embeddings, com 768
dimensões. Por isso o schema padrão é
[`supabase/schema-gemini-768.sql`](supabase/schema-gemini-768.sql) e a
ingestão roda com `EMBEDDING_PROVIDER=gemini` e `GEMINI_API_KEY`.

1. **Chave e custo:** a chave é a da API do Gemini, criada no Google AI
   Studio, com cotas e limites próprios. A assinatura Google AI Pro do
   aplicativo Gemini é separada e não vira crédito ou cota de API. A API do
   Gemini tem cota gratuita para uso de desenvolvimento, mas isso não é
   promessa de gratuidade total: confira limites e preços vigentes no Google
   AI Studio antes de testar e defina um teto de uso. Para este protótipo,
   com base de demonstração de 12 chunks e poucos casos de teste, o consumo
   esperado é pequeno. O gasto real depende de quantas vezes o agente chama
   ferramentas, com limite de 8 iterações.
2. **Coerência de dimensão:** `text-embedding-004` gera **768 dimensões**.
   Ingestão e busca precisam usar o mesmo modelo e a mesma dimensão, pois
   vetores de modelos diferentes não são comparáveis. Trocar de provedor
   exige rodar o schema correspondente e reindexar a base inteira.
3. **Alternativa OpenAI, apenas como referência:** quem preferir OpenAI pode
   trocar os nós para `lmChatOpenAi` e `embeddingsOpenAi`, rodar
   [`supabase/schema.sql`](supabase/schema.sql), com `vector(1536)`, e
   reindexar com `EMBEDDING_PROVIDER=openai`. Não é o caminho usado neste
   projeto.

## 11. Limitações conhecidas

Em transparência com quem avalia, registram-se os limites da versão atual:

1. A execução da ação aprovada é **simulada**, em um nó Code. Em produção,
   esse nó deve ser substituído pela chamada real à API interna, mantendo a
   validação humana antes dela.
2. A base de conhecimento é de **demonstração**. A qualidade das respostas
   depende de runbooks reais e atualizados.
3. As ferramentas MCP retornam **dados de demonstração**, identificados como
   tal em cada resposta. Em produção, as funções de dados do `mcp-server/`
   chamariam as APIs reais de status e logs. Sem o servidor no ar, o agente
   trabalha somente com RAG.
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
    ├── AUDITORIA-ROTEIRO.md                             # exigência e evidência
    ├── evidencias/                                      # prints reais, como arquivos
    ├── APRENDIZADO.md                                   # estudo e defesa do trabalho
    └── CHECKLIST-ENTREGA.md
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
