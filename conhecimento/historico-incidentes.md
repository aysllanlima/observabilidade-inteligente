# Histórico de incidentes anteriores (demonstração)

## INC-001 - Emissão de boletos parada por 2h
Causa: provedor de pagamentos fora do ar. Resolução: aguardar o provedor,
reprocessar a fila represada e comunicar os clientes. Lição: confirmar o status
do provedor antes de reiniciar qualquer serviço interno.

## INC-002 - Clientes não sincronizavam com o CRM
Causa: chave de API expirada (HTTP 401). Resolução: nova chave gerada e
credencial atualizada no n8n; registros falhados reexecutados sem duplicar.
Lição: criar alerta de expiração de credenciais com 7 dias de antecedência.

## INC-003 - Estoque divergente após campanha
Causa: dois disparos simultâneos do fluxo de sincronização. Resolução: trava de
execução única ativada e correção a partir do ERP. Lição: fluxos de escrita
precisam de proteção contra execução duplicada.

## INC-004 - Relatório diário atrasando 40 minutos
Causa: crescimento da tabela sem índice na consulta principal. Resolução: índice
criado e processamento em lotes. Lição: acompanhar o tempo médio nos indicadores
semanalmente, não só quando alguém reclama.
