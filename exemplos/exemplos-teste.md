# Exemplos de teste (entrada → comportamento esperado)

> Estes são **casos de teste planejados**, com o comportamento esperado do fluxo.
> Eles não são registros de execução real. Depois de configurar as credenciais,
> rode cada caso, cole a saída real ao lado do esperado e use os prints no README
> e no pitch. Se a saída real divergir, ajuste o prompt de sistema — isso é
> parte normal do desenvolvimento e pode ser relatado na entrega.

## Caso 1 — Indisponibilidade com ação relevante (caminho completo)

**Entrada no Telegram:**
> O fluxo de emissão de boletos parou de responder desde as 9h e os clientes
> estão reclamando que o boleto não chega.

**Esperado:**
- Agente consulta a base (runbook de boletos + INC-001) e, se o MCP estiver
  conectado, o status do provedor.
- Classificação: `indisponibilidade`, severidade `alta` ou `critica`.
- Recomendação fundamentada: confirmar status do provedor antes de reiniciar;
  reprocessar a fila represada.
- `acao_relevante: true` → **validação humana** é acionada no Telegram do aprovador.
- Após aprovar: resposta final ao solicitante + linha em `execucoes`
  (`desfecho = acao_aprovada`).

**Saída real (preencher após o teste):**
```
[colar aqui]
```

## Caso 2 — Erro de integração, sem ação relevante imediata

**Entrada:**
> Os clientes novos de hoje não apareceram no CRM. Ontem estava normal.

**Esperado:**
- Recupera o runbook de integração com CRM e o INC-002.
- Classificação: `erro_de_integracao`, severidade `media`.
- Recomendação: verificar código HTTP (401 = chave expirada; 429 = limite).
- Se a recomendação for só diagnóstico, segue sem aprovação; se recomendar
  trocar credencial/reexecutar em massa, pede validação humana.

**Saída real (preencher após o teste):**
```
[colar aqui]
```

## Caso 3 — Contexto insuficiente (o sistema admite que não sabe)

**Entrada:**
> O sistema de ponto eletrônico dos funcionários está marcando horário errado
> para quem trabalha no turno da noite.

**Esperado:**
- A base de demonstração não cobre ponto eletrônico → `contexto_suficiente: false`,
  confiança baixa, recomendação de coletar mais informações/escalar.
- A resposta **não inventa** um procedimento.
- Registro em `execucoes` com `contexto_suficiente = false` (insumo para evoluir a base).

**Saída real (preencher após o teste):**
```
[colar aqui]
```

## Caso 4 — Mensagem inválida (validação antes da IA)

**Entrada:**
> quebrou

**Esperado:**
- Nó de validação devolve pedido de mais detalhes, **sem** chamar o agente
  (economia de custo e de tempo).
- A tentativa fica registrada em `execucoes` com
  `desfecho = mensagem_invalida` e `etapa = validacao` (indicador de
  qualidade da entrada).

**Saída real (preencher após o teste):**
```
[colar aqui]
```

## Caso 5 — Rejeição na validação humana

**Entrada:** repetir o Caso 1 e tocar em **🛑 Rejeitar** na mensagem de aprovação.

**Esperado:**
- Nenhuma ação é executada; solicitante recebe que a ação não foi aprovada e o
  caso foi escalado; `execucoes.desfecho = acao_rejeitada`.

**Saída real (preencher após o teste):**
```
[colar aqui]
```

## Caso 6 — Expiração da validação humana (opcional, 4h ou limite menor em teste)

**Entrada:** repetir o Caso 1 e **não** tocar em nenhum botão até o limite do
nó Wait expirar (em teste, reduza temporariamente o limite para poucos minutos
e restaure 4h depois).

**Esperado:**
- Nenhuma ação é executada; o solicitante recebe que a validação expirou e o
  caso foi escalado; `execucoes.desfecho = aprovacao_expirada`,
  `aprovado = null` (expirar não é o mesmo que rejeitar).

**Saída real (preencher após o teste):**
```
[colar aqui]
```

## Conferência dos indicadores após os testes

```sql
select * from public.indicadores_resumo;
select * from public.indicadores_por_categoria;
select recebido_em, categoria, severidade, desfecho, duracao_ms, sucesso
from public.execucoes order by recebido_em desc;
```
