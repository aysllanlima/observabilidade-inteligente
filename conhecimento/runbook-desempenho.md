# Runbook - Lentidão em automações (demonstração)

Serviço: fluxos agendados em geral. Categoria: desempenho.

## Sintomas
Fluxos que levavam segundos passam a levar minutos; relatórios atrasam;
tempo de processamento dos indicadores sobe de forma contínua.

## Causas conhecidas
1. Volume de dados cresceu e o fluxo processa item a item sem lote.
2. API externa degradada (latência alta do fornecedor).
3. Consulta ao banco sem índice após crescimento da tabela.

## Procedimento
1. Comparar o tempo médio atual com o histórico (indicadores de execução).
2. Identificar a etapa mais lenta no detalhe da execução do n8n.
3. Se for API externa, confirmar no status do fornecedor antes de mexer no fluxo.
4. Se for volume, agrupar em lotes e paralelizar com limite de concorrência.

## Ação relevante (exige validação humana)
Alterar agendamento ou concorrência de fluxos de produção em horário comercial.
