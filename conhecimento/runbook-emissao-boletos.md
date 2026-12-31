# Runbook - Falha na emissão de boletos (demonstração)

Serviço: faturamento / emissão de cobrança. Categoria: indisponibilidade.

## Sintomas
Clientes relatam que o boleto não é gerado; o fluxo de emissão retorna timeout
ou fica parado na etapa de chamada ao provedor de pagamentos.

## Causas conhecidas
1. Provedor de pagamentos fora do ar ou com latência alta (causa mais comum).
2. Token de integração expirado após rotação de credenciais.
3. Fila de emissão represada por um lote anterior com erro.

## Procedimento
1. Confirmar o status do provedor de pagamentos (ferramenta de monitoramento).
2. Se o provedor estiver normal, verificar a validade do token de integração.
3. Reprocessar a fila de emissão represada, do lote mais antigo para o mais novo.
4. Comunicar os clientes afetados apenas após a emissão voltar ao normal.

## Ação relevante (exige validação humana)
Reiniciar o serviço de emissão e reprocessar a fila em massa, pois pode gerar
boletos duplicados se executado sem conferir o estado da fila.
