# Exemplos de teste (entrada → comportamento esperado)

> Casos 1, 4 e 5 executados de verdade em 31/12/2026, com as saídas reais
> coladas abaixo. Os casos 2, 3 e 6 seguem como roteiro de teste.

## Caso 1 - Indisponibilidade com ação relevante (caminho completo)

**Entrada no Telegram:**
> Os clientes estão recebendo erro ao gerar boletos desde as 9h. O serviço
> de emissão retorna timeout e alguns boletos não são criados. Preciso de
> uma análise e de uma ação recomendada.

**Esperado:**
- Agente consulta a base (runbook de boletos + INC-001) e, se o MCP estiver
  conectado, o status do provedor.
- Classificação: `indisponibilidade`, severidade `alta` ou `critica`.
- Recomendação fundamentada: confirmar status do provedor antes de reiniciar;
  reprocessar a fila represada.
- `acao_relevante: true` → **validação humana** é acionada no Telegram do aprovador.
- Após aprovar: resposta final ao solicitante + linha em `execucoes`
  (`desfecho = acao_aprovada`).

**Saída real (31/12/2026):**
```
Incidente classificado: errodeintegracao (severidade alta). Resumo: serviço
de emissão degradado por timeouts do provedor externo, 42 itens represados
desde as 09:00. Ação aprovada por validação humana e registrada. Linha
gravada em execucoes com categoria erro_de_integracao, severidade alta e
confiança 0.85.
```

## Caso 2 - Erro de integração, sem ação relevante imediata

**Entrada:**
> Os clientes novos de hoje não apareceram no CRM. Ontem estava normal.

**Esperado:**
- Recupera o runbook de integração com CRM e o INC-002.
- Classificação: `erro_de_integracao`, severidade `media`.
- Recomendação: verificar código HTTP (401 = chave expirada; 429 = limite).
- Se a recomendação for só diagnóstico, segue sem aprovação; se recomendar
  trocar credencial/reexecutar em massa, pede validação humana.

**Saída real (não executado):**
Não executado neste teste.

## Caso 3 - Contexto insuficiente (o sistema admite que não sabe)

**Entrada:**
> O sistema de ponto eletrônico dos funcionários está marcando horário errado
> para quem trabalha no turno da noite.

**Esperado:**
- A base de demonstração não cobre ponto eletrônico → `contexto_suficiente: false`,
  confiança baixa, recomendação de coletar mais informações/escalar.
- A resposta **não inventa** um procedimento.
- Registro em `execucoes` com `contexto_suficiente = false`.

**Saída real (não executado):**
Não executado neste teste.

## Caso 4 - Mensagem inválida (validação antes da IA)

**Entrada:**
> quebrou

**Esperado:**
- Nó de validação pede mais detalhes, **sem** chamar o agente.
- Registro em `execucoes` com `desfecho = mensagem_invalida` e
  `etapa = validacao`.

**Saída real (31/12/2026):**
```
Entrada "oi": "Descrição muito curta. Descreva o sintoma, o serviço afetado
e desde quando."
```

## Caso 5 - Rejeição na validação humana

**Entrada:** repetir o Caso 1 e tocar em **Rejeitar** na mensagem de aprovação.

**Esperado:**
- Nenhuma ação é executada; solicitante recebe que a ação não foi aprovada e o
  caso foi escalado; `execucoes.desfecho = acao_rejeitada`.

**Saída real (31/12/2026):**
```
Classificação indisponibilidade, severidade alta, confiança 0.85. Após
Rejeitar: "Ação NÃO aprovada na validação humana. Caso escalado para
análise manual."
```

## Caso 6 - Expiração da validação humana (opcional, 4h ou limite menor em teste)

**Entrada:** repetir o Caso 1 e **não** tocar em nenhum botão até o limite do
nó Wait expirar (em teste, reduza temporariamente o limite para poucos minutos
e restaure 4h depois).

**Esperado:**
- Nenhuma ação é executada; o solicitante recebe que a validação expirou e o
  caso foi escalado; `execucoes.desfecho = aprovacao_expirada`,
  `aprovado = null` (expirar não é o mesmo que rejeitar).

**Saída real (não executado):**
Não executado neste teste.

## Conferência dos indicadores após os testes

```sql
select * from public.indicadores_resumo;
select * from public.indicadores_por_categoria;
select recebido_em, categoria, severidade, desfecho, duracao_ms, sucesso
from public.execucoes order by recebido_em desc;
```
