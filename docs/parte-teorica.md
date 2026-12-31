# Observabilidade Inteligente: Construindo um Sistema de Monitoramento com RAG, MCP e Agentes de IA

**Aluno:** Aysllan Lima Rodrigues

**Disciplina:** Métricas e Monitoramento de Aplicações Low Code (UniFECAF EAD)

**Curso:** Graduação Tecnológica em Inteligência Artificial e Automação Digital

**Entrega:** dezembro de 2026

Trabalho apresentado à UniFECAF como parte da disciplina de Métricas e
Monitoramento de Aplicações Low Code.

## OBJETIVO

Documentar o problema de monitoramento identificado, a arquitetura da solução
construída no n8n, a aplicação de RAG (Retrieval-Augmented Generation) com
embeddings e base vetorial, a integração com MCP (Model Context Protocol), as
atividades realizadas pela inteligência artificial, os mecanismos de
confiabilidade e segurança, os indicadores de funcionamento e as possibilidades
de evolução do sistema para um ambiente real.

## SUMÁRIO EXECUTIVO

Este trabalho documenta o Observabilidade Inteligente, sistema de
monitoramento e apoio operacional orquestrado no n8n. Ele recebe a descrição
de um incidente pelo Telegram, valida a entrada antes de acionar a IA,
recupera contexto de uma base vetorial no Supabase (PostgreSQL e pgvector),
consulta ferramentas de monitoramento por um servidor MCP incluído no
repositório, classifica a ocorrência com saída estruturada em JSON e
recomenda uma ação com base nas fontes. Passos relevantes só são executados
depois de validação humana, com botões de aprovação e limite de 4 horas.
Cada execução fica na tabela `execucoes`, e visões SQL calculam taxa de
sucesso, tempo médio, confiança média e percentual de casos sem contexto
suficiente. Há ainda tratamento de erros no fluxo e em workflow separado,
credenciais fora do código e mitigações da OWASP para IA generativa. A base
de conhecimento e os dados do MCP são de demonstração, e a execução da ação
aprovada é simulada.

## 1. CONTEXTUALIZAÇÃO DO DESAFIO

### 1.1 Problema de monitoramento identificado

Quando uma automação falha, a informação para entender a falha está
espalhada: o alerta chega por um canal, o histórico de incidentes está em
outro sistema, o runbook está num documento que só uma pessoa conhece e o
registro do que já foi tentado depende da memória de quem atendeu. O
monitoramento avisa que quebrou, mas não responde o que quebrou, se já
aconteceu antes, qual é o impacto e qual é o próximo passo seguro.

Em equipes pequenas com muitas automações, isso é rotina: os fluxos crescem
mais rápido que a documentação, e cada ocorrência vira procura manual em
logs e conversas. O tempo de diagnóstico passa a ser maior que o de
correção.

### 1.2 Importância de integrar dados, IA e automação

A proposta ataca esse gargalo. Em vez de um chatbot genérico, é um fluxo de
automação: recebe o incidente, recupera contexto da base de conhecimento
(runbooks e incidentes anteriores), classifica, recomenda com base nas fontes
e só executa passo relevante depois de validação humana. Cada execução fica
registrada, com indicadores do próprio sistema.

Cada peça tem um papel: o n8n garante o processo (entrada padronizada, etapas,
registro, erro); a IA interpreta, classifica e sintetiza; o RAG ancora as
respostas em documentos reais; o MCP padroniza o acesso a ferramentas
externas, sem integração artesanal para cada serviço.

## 2. ARQUITETURA DA SOLUÇÃO

### 2.1 Visão geral e decisões de desenho

O sistema é um workflow do n8n, o que deixou
o esforço para as peças novas: RAG, base vetorial, MCP e agente. A interface
é um bot no Telegram, no celular da equipe de plantão, sem tela própria.

Três decisões de desenho: validar a entrada antes da IA (mensagem vazia ou
curta não consome cota); exigir saída estruturada em JSON validado por schema
(o fluxo decide a partir dela, como pedir aprovação); e separar recomendação
de execução, a IA recomenda e a pessoa decide.

### 2.2 Fluxo de ponta a ponta

O percurso completo de dados segue a sequência abaixo:

1. **Entrada (Telegram Trigger).** Um membro da equipe envia ao bot a descrição
   do incidente em linguagem natural, por exemplo: "o fluxo de emissão de
   boletos parou de responder e os clientes estão reclamando".
2. **Validação e normalização (nó Code).** A mensagem é limpa e validada.
   Texto vazio ou curto demais é devolvido com pedido de mais detalhes, sem
   gastar chamada de IA, e a tentativa fica registrada como mensagem inválida.
   O nó também registra o instante de início, usado depois no cálculo do
   tempo de processamento.
3. **Agente de IA (AI Agent).** Um agente baseado em modelo de linguagem
   recebe a descrição normalizada e um prompt de sistema que define seu papel:
   atuar como analista de observabilidade, consultar as fontes antes de
   concluir, classificar o incidente e recomendar ação apenas com base no que
   foi recuperado. O agente dispõe de duas ferramentas: a busca na base de
   conhecimento, por RAG sobre Supabase e pgvector, e as ferramentas expostas
   via MCP pelo servidor de monitoramento incluído no repositório, na pasta
   `mcp-server/`, somente leitura.
4. **Classificação e recomendação estruturadas.** A saída do agente é forçada
   a um formato estruturado em JSON, com categoria do incidente, severidade,
   resumo, evidências encontradas nas fontes, ação recomendada e indicador de
   confiança.
5. **Validação humana.** Se a ação recomendada for relevante, como reiniciar
   um serviço, alterar uma configuração ou disparar uma comunicação externa,
   ou se a severidade for alta ou crítica, o fluxo pausa e envia a um
   aprovador, também pelo Telegram, o resumo do caso com botões de aprovar ou
   rejeitar. Nada é executado sem esse aval. O tempo limite de espera é de
   4 horas.
6. **Execução ou encerramento.** Com a aprovação, a ação é registrada e, no
   protótipo, simulada. Sem aprovação, o caso é encerrado com o motivo
   registrado. Incidentes informativos, sem ação relevante, seguem direto para
   a resposta.
7. **Resposta (Telegram).** Quem relatou o incidente recebe a classificação, o
   contexto recuperado, a recomendação e o desfecho da validação.
8. **Registro e indicadores (Supabase).** Cada execução grava uma linha na
   tabela `execucoes`, com horário, categoria, severidade, confiança, tempo de
   processamento, indicação de aprovação humana, desfecho e erro, quando
   houver. Sobre essa tabela, visões SQL calculam os indicadores do sistema.
9. **Tratamento de erros.** Os nós críticos têm saída de erro dedicada.
   Falhas de API, de banco ou do modelo são capturadas, registradas com a
   etapa em que ocorreram e comunicadas sem derrubar o atendimento nem deixar
   o usuário sem resposta. Um segundo workflow, acionado por Error Trigger,
   funciona como rede de segurança para falhas não previstas no fluxo
   principal.

**Quadro 1: fontes de dados utilizadas**

| Fonte | Conteúdo | Papel na solução |
|---|---|---|
| Base de conhecimento vetorial | Runbooks, incidentes anteriores e procedimentos, no Supabase com PostgreSQL e pgvector | Fornece o contexto recuperado pelo RAG |
| Ferramentas via MCP | Status de serviços, execuções recentes e saúde de integrações | Permite ao agente consultar sistemas vivos antes de concluir |
| Tabela `execucoes` | Registro de cada execução, com desfecho, confiança e duração | Transforma o próprio uso do sistema em dado de monitoramento |

## 3. APLICAÇÃO DE RAG E MCP

### 3.1 RAG, embeddings e base vetorial

Um modelo de linguagem, sozinho, não conhece os runbooks da empresa nem sabe
que o fluxo de boletos já falhou antes, e pode recomendar algo plausível,
porém inventado. O RAG resolve isso em duas fases.

Na **indexação**, cada documento da base de conhecimento é dividido em trechos
(chunks) e cada trecho é convertido em um embedding, um vetor numérico que
representa o significado do texto. Textos com significado parecido geram
vetores próximos no espaço. Esses vetores são gravados no PostgreSQL, na
extensão pgvector, hospedado no Supabase.

Na **recuperação**, a descrição do incidente também vira um embedding e uma
busca por similaridade, por distância de cosseno, encontra os trechos mais
próximos semanticamente, mesmo que as palavras sejam diferentes. Por exemplo,
a frase "boletos não saem" encontra o runbook "falha na emissão de cobrança",
porque o significado é próximo. Os trechos recuperados são entregues ao agente
como contexto, e o prompt de sistema o obriga a fundamentar a recomendação
neles, citando as fontes, e a declarar quando o contexto é insuficiente em vez
de inventar.

No workflow, essa busca é exposta ao agente como uma ferramenta, com o nó
Supabase Vector Store em modo retrieve-as-tool. O próprio agente decide quando
consultar e com quais termos, o que combina bem com incidentes descritos de
forma vaga, pois ele pode reformular a consulta se a primeira busca voltar
fraca. A indexação é reproduzível por um script incluído no repositório,
`ingestao/ingerir.mjs`. Ele divide os documentos em trechos de cerca de 800
caracteres com sobreposição, gera os embeddings, grava os vetores com
metadados, como fonte, categoria, serviço e data de ingestão, e pode ser
executado novamente sem duplicar a base.

O provedor é o Google Gemini: `gemini-3.5-flash-lite` no agente e
`gemini-embedding-001` nos embeddings. A dimensão da coluna vetorial acompanha
o modelo: 768 dimensões, por isso o schema padrão
(`supabase/schema-gemini-768.sql`) usa `vector(768)` e a ingestão roda com
`EMBEDDING_PROVIDER=gemini`. A chave é da API do Gemini (Google AI Studio),
separada da assinatura Google AI Pro do aplicativo. Ingestão e busca precisam
do mesmo modelo e da mesma dimensão, pois vetores de modelos diferentes não
são comparáveis; trocar de provedor, como para a OpenAI (1536 dimensões),
exige schema novo e reindexação completa.

### 3.2 MCP (Model Context Protocol)

Se o RAG dá conhecimento ao agente, o MCP dá a ele como consultar sistemas.
É um padrão aberto: o servidor anuncia suas ferramentas (nome, descrição,
parâmetros) e o cliente, aqui o nó MCP Client Tool do n8n, as disponibiliza
ao agente.

Na arquitetura construída, o servidor MCP de monitoramento incluído no
repositório, em Node.js com o SDK oficial do protocolo e transporte Streamable
HTTP, expõe três ferramentas somente leitura: `consultar_status_servico`,
`listar_execucoes_recentes` e `verificar_saude_integracao`. O agente pode, por
exemplo, confirmar se o serviço de boletos está realmente degradado antes de
recomendar um reinício, em vez de confiar apenas no relato. No protótipo,
essas ferramentas retornam dados de demonstração, identificados em cada
resposta; em produção chamariam as APIs reais de status e logs, sem mudar o
workflow.

Essa é a vantagem do protocolo, o desacoplamento: trocar ou adicionar
ferramentas não exige redesenhar o fluxo. Ferramentas que alteram sistemas
não são expostas ao modelo, e o agente só enxerga as que o nó MCP foi
configurado para incluir.

## 4. USO DA INTELIGÊNCIA ARTIFICIAL

A IA atua em quatro atividades bem delimitadas:

1. **Interpretação e classificação.** A partir da descrição livre do
   incidente, o agente classifica a ocorrência em categorias operacionais,
   como indisponibilidade, erro de integração, dados inconsistentes,
   desempenho e acesso ou permissão, e atribui severidade baixa, média, alta
   ou crítica. Classificar na entrada é o que permite priorizar e rotear o
   atendimento.
2. **Síntese contextualizada.** Com os trechos recuperados pelo RAG e, quando
   útil, com dados das ferramentas MCP, o agente resume o que se sabe:
   sintomas, ocorrências semelhantes anteriores e o procedimento recomendado
   no runbook.
3. **Recomendação de ação.** O agente propõe o próximo passo, sempre amarrado
   às fontes. Ele não executa diretamente ações relevantes. Ele recomenda, e a
   decisão é humana.
4. **Autoavaliação de confiança.** A saída estruturada inclui um nível de
   confiança e as evidências utilizadas. Confiança baixa ou contexto
   insuficiente disparam o caminho conservador, que é pedir mais informações
   ou escalar para um especialista, em vez de responder com falsa segurança.

Duas escolhas merecem destaque. A saída estruturada: em vez de texto livre,
JSON validado por parser, que o fluxo pode auditar e usar em regras. E o
prompt de sistema como contrato: papel, limites, não inventar, citar fontes,
não prometer execução. Em testes anteriores, o modelo inventou um horário de
funcionamento e o prompt precisou ser reforçado; aqui, o agente só recomenda
com base no que foi recuperado.

## 5. CONFIABILIDADE E SEGURANÇA

Os cuidados adotados:

1. **Informação insuficiente.** Quando a busca vetorial não encontra contexto
   relevante, ou quando a confiança do agente é baixa, o fluxo não força uma
   resposta. Ele informa a limitação, pede mais detalhes a quem relatou e
   registra o caso como sem contexto suficiente. Esse registro, aliás, vira
   insumo para melhorar a base de conhecimento.
2. **Tratamento de erros.** Chamadas externas (Telegram, modelo, Supabase,
   MCP) podem falhar por rede, limite de uso ou indisponibilidade. Os nós
   críticos têm saída de erro dedicada, com registro e mensagem ao usuário.
   Depois da importação, confira o retry nesses nós e configure retry com
   intervalo onde a versão permitir. Um workflow com Error Trigger captura o
   que escapar e alerta o responsável, sem falha silenciosa.
3. **Supervisão humana.** A automação recomenda e quem decide é a pessoa.
   Ações relevantes e incidentes de severidade alta ou crítica pausam o fluxo
   até um aprovador responder no Telegram, com tempo limite de espera de
   4 horas. Rejeição e expiração são desfechos distintos e registrados como
   tal. Nos dois casos nada é executado e o caso é escalado, mas só a
   rejeição é decisão humana.
4. **Proteção de credenciais.** Tokens do Telegram e chaves do modelo de IA e
   do Supabase ficam nas credenciais do n8n, nunca escritos nos nós nem no
   repositório. O workflow exportado não contém segredos, e o `.gitignore`
   bloqueia arquivos de ambiente. Essa prática segue as orientações da OWASP
   para aplicações com IA generativa, que tratam vazamento de credenciais e de
   dados sensíveis como riscos centrais.
5. **Riscos específicos de IA (OWASP).** Além dos riscos clássicos, aplicações
   com LLM têm ameaças próprias. As mais relevantes aqui são a injeção de
   prompt, em que um texto malicioso tenta fazer o agente ignorar suas regras,
   e a confiança excessiva na saída do modelo. As mitigações adotadas são
   tratar a mensagem do usuário e os documentos recuperados como dados, e não
   como instruções, validar a saída estruturada antes de usá-la, restringir
   as ferramentas MCP expostas a somente leitura e manter a validação humana
   como última barreira.
6. **Qualidade da base de conhecimento.** O RAG é tão bom quanto os documentos
   que indexa. Runbooks desatualizados produzem recomendações desatualizadas
   com aparência de autoridade. Por isso os documentos carregam metadados,
   como categoria, serviço e data, e a evolução natural do sistema inclui
   revisão periódica da base e medição de quais documentos são mais
   recuperados.
7. **Minimização de dados.** O relato enviado ao modelo deve conter somente o
   necessário para classificar o incidente. Dados pessoais de clientes não
   devem ser enviados ao bot nem gravados na base de conhecimento, e a tabela
   `execucoes` guarda apenas metadados do caso.

**Quadro 2: indicadores de confiabilidade e funcionamento**

| Indicador | Leitura para a operação |
|---|---|
| Taxa de execuções bem-sucedidas | Confiabilidade geral do fluxo |
| Falhas por etapa (validação ou agente) | Onde o sistema quebra com mais frequência |
| Tempo médio de processamento | Desempenho e degradação de integrações |
| Distribuição de categorias e severidades | Onde os incidentes se concentram |
| Percentual de casos com aprovação humana | Quanto o humano ainda decide |
| Aprovações expiradas e mensagens inválidas | Gargalo de aprovação e qualidade da entrada |
| Percentual de casos sem contexto suficiente | Cobertura da base de conhecimento |
| Confiança média das respostas | Qualidade percebida das classificações |

Mensagem inválida e aprovação expirada também são registradas. Sem esses
números, dizer que o sistema funciona é impressão; com eles, dá para saber
onde ele falha.

Limites da versão atual: a ação aprovada é simulada em um nó Code, a base e
os dados do MCP são de demonstração, a aprovação por link do Wait não
autentica o aprovador (aceitável no protótipo, insuficiente em produção) e
parâmetros de alguns nós variam entre versões do n8n.

Na implantação, alguns ajustes foram necessários e ficaram registrados como
decisões do projeto. O modelo de embeddings inicialmente previsto foi
descontinuado pelo provedor, então a ingestão passou a usar
`gemini-embedding-001` com saída de 768 dimensões, compatível com a coluna
vetorial criada. O modelo de linguagem também foi trocado durante o teste,
de `gemini-2.5-flash` para `gemini-3.5-flash-lite`, porque o anterior não
estava mais disponível para contas novas. O n8n rodou localmente, em
contêiner Docker, com um túnel público temporário para receber os webhooks
do Telegram, e o Supabase foi acessado com a chave secreta atual do projeto.
Nos testes de funcionamento, o relato de erro na emissão de boletos foi
classificado com severidade alta, a aprovação e a rejeição humanas foram
exercitadas pelos botões do Telegram, a mensagem curta foi recusada antes
da chamada ao agente e as execuções ficaram gravadas na tabela de
indicadores.

Na prática da LGPD, o protótipo usa apenas dados fictícios e rotulados. O relato enviado pelo Telegram é processado pelo n8n e pelo modelo de linguagem para gerar a análise, e somente metadados da execução ficam gravados no Supabase, sem o texto integral do relato e sem identificação de clientes. Relatos com dados pessoais não devem ser enviados ao bot. Em um ambiente real, o acesso ao bot seria restrito às pessoas autorizadas, com prazo de retenção definido e expurgo periódico dos registros, sem afirmar conformidade total apenas com essas medidas.

## 6. PLANOS FUTUROS E REFLEXÃO FINAL

Em um ambiente real, o sistema evoluiria nestas frentes:

1. **Base de conhecimento real e ingestão contínua.** Os runbooks fictícios
   dariam lugar à documentação real da equipe. Novos incidentes resolvidos
   virariam documentos indexados, fechando o ciclo em que cada falha torna o
   sistema mais capaz de lidar com a próxima. Fontes adicionais, como logs de
   execução, tickets de suporte e páginas de status de fornecedores,
   entrariam como novos documentos ou novas ferramentas MCP.
2. **Agentes especializados.** O passo seguinte seria especialização, com um
   agente triador, um agente investigador com acesso a mais ferramentas e um
   agente comunicador para atualizar os envolvidos, cada um com permissões
   próprias. A validação humana continuaria, mas poderia ser calibrada por
   histórico: ações repetidamente aprovadas sem alteração são candidatas a
   automação completa, com auditoria.
3. **Painel de indicadores e alertas sobre o próprio sistema.** As visões SQL
   atuais alimentariam um painel, no próprio Supabase ou em uma ferramenta de
   BI, com alertas sobre o sistema de monitoramento. Se a taxa de casos sem
   contexto subir, a base de conhecimento precisa de atenção. Se o tempo de
   processamento crescer, alguma integração está degradando.
4. **Segurança reforçada.** Controle de quem pode falar com o bot, por lista
   de usuários autorizados, registro de auditoria das aprovações com
   autenticação do aprovador, rotação de credenciais e testes de injeção de
   prompt antes de cada mudança no prompt de sistema.
5. **Execução real de ações aprovadas.** Substituição do nó de simulação por
   chamadas reais às APIs internas, mantendo a validação humana antes de cada
   ação relevante e o registro completo do desfecho.

## 7. LINKS E ENTREGÁVEIS

- **Repositório do projeto (GitHub):**
  https://github.com/aysllanlima/observabilidade-inteligente
- **Vídeo pitch demonstrativo:** https://drive.google.com/file/d/1r0ia3KRU_zRxNioQndmgjLZIKguhiwcO/view?usp=sharing
- **Parte teórica:** este documento, também disponível no repositório em
  `docs/parte-teorica.md`.
- **Workflows do n8n:** arquivos JSON na pasta `workflow/` do repositório,
  principal e de erros, para importação com credenciais próprias.
- **Base de dados:** scripts SQL na pasta `supabase/` do repositório. O
  padrão é o schema do Gemini, com 768 dimensões. O schema da OpenAI, com
  1536 dimensões, fica apenas como alternativa.
- **Servidor MCP:** código na pasta `mcp-server/` do repositório, somente
  leitura, com instruções de execução.

## 8. CONCLUSÃO

O valor da solução não está em conectar ferramentas, e sim nas decisões de
desenho: validar antes de gastar chamada de IA, forçar saída estruturada,
fundamentar a recomendação nas fontes, declarar contexto insuficiente em vez
de inventar, registrar cada execução e medir o funcionamento por indicadores.
Ficam como evolução a base real com ingestão contínua, a execução real das
ações aprovadas, a autenticação do aprovador e o painel de indicadores.

A conclusão do trabalho é que observabilidade, em aplicações low-code, não é
somente coletar métricas. É transformar dados dispersos em decisão apoiada. O
RAG traz a memória da organização para dentro da conversa, o MCP conecta o
agente aos sistemas vivos, o n8n garante o processo e os registros, e a
validação humana mantém o controle. Juntas, essas peças formam um
monitoramento que não apenas avisa que algo quebrou. Ele ajuda a entender, a
decidir e a aprender com cada ocorrência.

## REFERÊNCIAS

BRASIL. **Lei nº 13.709, de 14 de agosto de 2018**. Lei Geral de Proteção de
Dados Pessoais (LGPD). Brasília, DF: Presidência da República, 2018.
Disponível em:
<https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm>.

MODEL CONTEXT PROTOCOL. **Documentação oficial do protocolo**. Disponível em:
<https://modelcontextprotocol.io/>.

N8N. **Documentação oficial, seção de IA e LangChain**. Disponível em:
<https://docs.n8n.io/advanced-ai/>.

GOOGLE. **Documentação da API do Gemini**. Disponível em:
<https://ai.google.dev/gemini-api/docs>.

OWASP. **Top 10 for LLM Applications**. Disponível em:
<https://genai.owasp.org/llm-top-10/>.

POSTGRESQL. **Documentação oficial**. Disponível em:
<https://www.postgresql.org/docs/>.

SUPABASE. **Documentação de banco de dados e vetores (pgvector)**. Disponível
em: <https://supabase.com/docs/guides/database/extensions/pgvector>.

UNIFECAF. **Material didático da disciplina Métricas e Monitoramento de
Aplicações Low Code**. Taboão da Serra: Centro Universitário FECAF, 2026.
