# Servidor MCP de monitoramento

Servidor [MCP (Model Context Protocol)](../docs/parte-teorica.md) do projeto,
em Node.js com o SDK oficial (`@modelcontextprotocol/sdk`), transporte
**Streamable HTTP** — o mesmo que o nó **MCP Client Tool** do n8n consome.

Ele expõe três ferramentas **somente leitura** ao agente:

| Ferramenta | O que faz |
|---|---|
| `consultar_status_servico` | Estado atual de um serviço (operacional/degradado/lento), com fila represada |
| `listar_execucoes_recentes` | Execuções recentes dos fluxos, com resultado (sucesso/erro/lento) |
| `verificar_saude_integracao` | Resumo de saúde de todos os serviços monitorados |

> Os dados retornados são de **demonstração** (fictícios, coerentes com os
> runbooks de [`../conhecimento/`](../conhecimento/)) e cada resposta carrega
> `"fonte": "demonstração"`. Em produção, as funções de dados em `server.mjs`
> seriam trocadas por chamadas às APIs reais de status/logs, sem mudar os
> nomes nem os schemas das ferramentas — é esse desacoplamento que o MCP traz.

## Como rodar

Requer Node.js 18+.

```bash
cd mcp-server
npm install
npm start
# Servidor MCP de monitoramento em http://localhost:3333/mcp
```

Conferência rápida: abra `http://localhost:3333/health` — deve responder
`{"ok":true,...}`.

## Como conectar no n8n

No workflow principal, nó **Ferramentas MCP de monitoramento**
(`mcpClientTool`):

- **Endpoint:** depende de onde o n8n roda —
  - n8n em **Docker** e este servidor no computador (host):
    `http://host.docker.internal:3333/mcp` (valor já preenchido no JSON;
    no Linux, o Docker pode exigir `--add-host=host.docker.internal:host-gateway`
    ao subir o contêiner do n8n);
  - n8n **fora do Docker**, na mesma máquina: `http://localhost:3333/mcp`;
  - n8n na **nuvem**: o servidor precisa de URL pública (túnel ou deploy) e
    autenticação ligada (abaixo) — nunca exponha sem token.
- **Server Transport:** `HTTP Streamable` (`httpStreamable`).
- **Authentication:** `None` em rede local; com token, `Bearer Auth`.
- **Tools to Include:** `All` (são só três ferramentas, todas de leitura).

> Confira esses campos na importação: nomes de parâmetros podem variar entre
> versões do n8n. Se o agente não enxergar as ferramentas, teste o servidor
> com o MCP Inspector (`npx @modelcontextprotocol/inspector`, transporte
> Streamable HTTP, URL acima) para separar problema do servidor de problema
> do nó.

## Autenticação (recomendado fora da rede local)

```bash
MCP_AUTH_TOKEN=um-token-longo-e-aleatorio npm start
```

Com o token definido, o servidor exige `Authorization: Bearer <token>`.
No n8n, crie uma credencial **Bearer Auth** com esse token e selecione-a no
nó MCP. O token fica no ambiente/credencial — nunca no repositório.

## Por que somente leitura?

O agente **consulta** estado via MCP e **recomenda**; quem decide e executa é
o fluxo, depois da validação humana. Ferramentas que alteram sistemas não são
expostas ao modelo — mitigação de confiança excessiva/excesso de agência
(OWASP para aplicações com LLM).
