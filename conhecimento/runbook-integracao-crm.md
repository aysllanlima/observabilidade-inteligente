# Runbook — Erro de integração com CRM (demonstração)

Serviço: sincronização de clientes com o CRM. Categoria: erro_de_integracao.

## Sintomas
Novos clientes não aparecem no CRM; o fluxo de sincronização falha com erro
HTTP 401 ou 429 nas execuções recentes.

## Causas conhecidas
1. HTTP 401: chave de API do CRM revogada ou expirada.
2. HTTP 429: limite de requisições do plano atingido em horário de pico.
3. Mudança de campo obrigatório na API do CRM sem aviso.

## Procedimento
1. Identificar o código HTTP predominante nas últimas execuções.
2. Para 401: gerar nova chave no CRM e atualizar a credencial no n8n (nunca no workflow).
3. Para 429: reduzir a frequência do fluxo e ativar retry com espera exponencial.
4. Reexecutar apenas os registros que falharam, usando o identificador do cliente
   para evitar duplicidade.

## Ação relevante (exige validação humana)
Trocar a credencial de produção e reexecutar a sincronização em massa.
