# Roteiro final do vídeo pitch: Observabilidade Inteligente

Meta: **3min30**, dentro do limite de 4 minutos. Leia em voz alta uma vez
antes de gravar e corte o que soar robótico.

Do feedback do trabalho anterior: reduza o "né" e faça pequenas pausas no
lugar (marcadas como [pausa] abaixo). Apresente três cenários (principal com
aprovação, rejeição ou contexto insuficiente, mensagem inválida) e confira
o resultado na tabela de execuções. Só afirme o que estiver funcionando: se
algo não estiver configurado, como o MCP, diga isso em uma frase.

## 0:00-0:30: Problema

> "Quando uma aplicação low-code falha, o alerta costuma chegar solto. [pausa]
> A gente sabe que quebrou, mas não sabe por quê, nem o que já foi tentado
> antes. Neste trabalho, da disciplina de Métricas e Monitoramento de
> Aplicações Low Code, eu construí o Observabilidade Inteligente: um sistema
> que recebe o incidente, busca contexto em uma base de conhecimento e sugere
> a ação, com validação humana antes de qualquer passo relevante."

## 0:30-1:10: Solução e arquitetura

> "O fluxo roda no n8n. A entrada é um bot no Telegram: a equipe descreve o
> incidente em linguagem natural, o fluxo valida a mensagem e um agente de IA
> classifica o problema. Antes de concluir, o agente consulta a base de
> conhecimento com RAG. Os documentos viram embeddings e ficam numa base
> vetorial no Supabase, com PostgreSQL e pgvector. O agente também consulta
> ferramentas de monitoramento via MCP, o Model Context Protocol. Eu incluí no
> repositório um servidor MCP somente leitura, com ferramentas de status de
> serviço e de execuções recentes, que o agente chama antes de concluir."

**Na tela:** o workflow inteiro, com zoom rápido em entrada, agente, RAG e
MCP, aprovação e registro. Não abra nó com credencial visível.

## 1:10-2:30: Demonstração prática, com três cenários

Se alguma resposta demorar, corte a espera na edição e diga o tempo real.

### Cenário 1: incidente principal, com aprovação (cerca de 50 segundos)

> "Vou mostrar funcionando. Envio o primeiro caso: o fluxo de emissão de
> boletos parou de responder desde as 9h e os clientes estão reclamando.
> [pausa] Repare na ordem. Como a ação recomendada é relevante, o fluxo
> pausou e pediu validação humana antes de responder a quem relatou. Chegou a
> mensagem de aprovação, com botões, a classificação, o contexto recuperado do
> runbook e de um incidente anterior parecido, e a ação recomendada. A IA
> recomenda. [pausa] Quem decide é a pessoa. Aprovando aqui, aí sim quem
> relatou recebe a resposta completa e o caso fica registrado. Se ninguém
> decidir em 4 horas, a aprovação expira e nada é executado."

### Cenário 2: rejeição ou contexto insuficiente (cerca de 20 segundos)

Escolha um dos dois, conforme o teste:

> "No segundo caso, eu rejeito a ação recomendada. [pausa] Nada é executado, e
> o desfecho fica registrado como rejeição, para escalação humana."

Ou, para contexto insuficiente:

> "No segundo caso, o relato não tem contexto suficiente na base. [pausa] O
> sistema declara essa limitação em vez de inventar uma resposta, e registra o
> caso para melhorar a base de conhecimento."

### Cenário 3: mensagem inválida (cerca de 10 segundos)

> "No terceiro caso, envio uma mensagem curta demais. [pausa] O fluxo pede
> mais detalhes sem chamar a IA, e registra a tentativa como mensagem
> inválida."

## 2:30-3:10: Monitoramento, confiabilidade e conferência final

> "Cada execução fica registrada no Supabase: categoria, severidade,
> confiança, tempo de processamento, se precisou de aprovação e o desfecho.
> Aqui eu confiro os três casos que acabei de executar, incluindo a rejeição
> e a mensagem inválida. Com esses registros eu acompanho taxa de sucesso,
> tempo médio e quantos casos ficaram sem contexto suficiente na base. Os
> erros são tratados no próprio fluxo, com um workflow de erros separado
> alertando o responsável, e as credenciais ficam fora do workflow exportado,
> seguindo as orientações da OWASP para aplicações com IA."

**Na tela:** tabela `execucoes` ou visão `indicadores_resumo`, com as linhas
dos três cenários. Sem chaves nem dados pessoais.

## 3:10-3:30: Benefícios e fecho

> "O resultado é um monitoramento que não só avisa que quebrou. [pausa] Ele
> explica, contextualiza e propõe o próximo passo, mantendo o humano no
> controle. Em um ambiente real, cada incidente resolvido alimentaria a base
> de conhecimento, e o sistema ficaria melhor a cada ocorrência. Obrigado!"

## Checklist de gravação e upload

- [ ] Tela limpa: nenhuma credencial ou dado pessoal aparece. Confira nós
      abertos, abas e notificações (o vídeo anterior já foi removido pelo
      YouTube por isso).
- [ ] Três cenários testados antes da gravação: principal com aprovação,
      rejeição ou contexto insuficiente e mensagem inválida.
- [ ] Servidor MCP no ar, com `cd mcp-server && npm start`, e ferramentas
      visíveis no agente.
- [ ] Base indexada, com `select count(*) from public.documents;` igual a 12.
- [ ] Áudio audível no celular, sem eco forte.
- [ ] Roteiro lido em voz alta, pausas treinadas no lugar de "né".
- [ ] Duração total de até 4 minutos, com meta de 3min30.
- [ ] Upload como não listado, no YouTube, no Loom ou no Drive.
- [ ] Link testado em janela anônima, sem login. É assim que o professor abre.
- [ ] Link colado na entrega, junto da parte teórica e do repositório.
