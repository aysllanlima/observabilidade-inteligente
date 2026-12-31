# Runbook — Dados inconsistentes entre sistemas (demonstração)

Serviço: pedidos e estoque. Categoria: dados_inconsistentes.

## Sintomas
Quantidade em estoque diverge entre a loja e o ERP; pedidos aparecem duplicados
ou com status diferente em cada sistema.

## Causas conhecidas
1. Execução duplicada do fluxo de sincronização (dois disparos simultâneos).
2. Falha parcial: pedido gravado em um sistema e não no outro.
3. Ajuste manual de estoque sem registro no sistema de origem.

## Procedimento
1. Levantar os identificadores divergentes e o horário da primeira divergência.
2. Conferir se houve execuções simultâneas do fluxo de sincronização.
3. Corrigir a partir do sistema de origem (loja para pedidos, ERP para estoque),
   nunca editando os dois lados.
4. Registrar a correção com motivo, para auditoria.

## Ação relevante (exige validação humana)
Qualquer correção em massa de estoque ou de pedidos, pelo risco de propagar o erro.
