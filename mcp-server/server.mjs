// Servidor MCP de monitoramento — Observabilidade Inteligente
// Transporte: Streamable HTTP (stateless) em POST /mcp, o mesmo que o nó
// "MCP Client Tool" do n8n consome (serverTransport = httpStreamable).
//
// Ferramentas SOMENTE LEITURA sobre dados de DEMONSTRAÇÃO (fictícios, alinhados
// aos runbooks de ../conhecimento/). Em produção, troque as funções de dados
// por chamadas às APIs reais de status/logs, mantendo os mesmos nomes/schemas.
//
// Segurança: se MCP_AUTH_TOKEN estiver definido no ambiente, exige
// "Authorization: Bearer <token>" (configure Bearer Auth no nó do n8n).
// Sem token, rode apenas em rede local/confiável.
import express from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';

// ---- Dados de demonstração (substituir por APIs reais em produção) ----
const SERVICOS = {
  'emissao-boletos': { nome: 'Emissão de boletos', status: 'degradado', detalhe: 'Provedor de pagamentos com instabilidade desde as 09:00 (demonstração).', fila_represada: 42 },
  'integracao-crm': { nome: 'Integração com CRM', status: 'operacional', detalhe: 'Última sincronização concluída sem erros (demonstração).', fila_represada: 0 },
  'pedidos-estoque': { nome: 'Pedidos e estoque', status: 'operacional', detalhe: 'Sem divergências recentes (demonstração).', fila_represada: 0 },
  'fluxos-agendados': { nome: 'Fluxos agendados', status: 'lento', detalhe: 'Tempo médio de execução acima do normal (demonstração).', fila_represada: 7 },
  'contas-acessos': { nome: 'Contas e acessos internos', status: 'operacional', detalhe: 'Sem bloqueios em massa (demonstração).', fila_represada: 0 },
};

const EXECUCOES = [
  { fluxo: 'emissao-boletos', quando: 'hoje 09:02', resultado: 'erro', detalhe: 'Timeout ao chamar o provedor de pagamentos (demonstração).' },
  { fluxo: 'emissao-boletos', quando: 'hoje 08:47', resultado: 'sucesso', detalhe: 'Lote emitido normalmente (demonstração).' },
  { fluxo: 'integracao-crm', quando: 'hoje 08:30', resultado: 'sucesso', detalhe: 'Clientes sincronizados (demonstração).' },
  { fluxo: 'fluxos-agendados', quando: 'hoje 07:15', resultado: 'lento', detalhe: 'Execução 3x mais lenta que a média (demonstração).' },
];

function texto(obj) {
  return { content: [{ type: 'text', text: JSON.stringify(obj, null, 2) }] };
}

function criarServidor() {
  const server = new McpServer({ name: 'observabilidade-inteligente-monitoramento', version: '1.0.0' });

  server.registerTool(
    'consultar_status_servico',
    {
      title: 'Consultar status de um serviço',
      description: 'Retorna o estado atual (operacional, degradado, lento ou fora do ar) de um serviço monitorado. Use para confirmar se o serviço citado no incidente está realmente afetado antes de recomendar uma ação. Serviços conhecidos: emissao-boletos, integracao-crm, pedidos-estoque, fluxos-agendados, contas-acessos.',
      inputSchema: { servico: z.string().describe('Identificador ou nome do serviço, ex.: emissao-boletos') },
    },
    async ({ servico }) => {
      const chave = Object.keys(SERVICOS).find(
        (k) => k === servico.toLowerCase().trim() || SERVICOS[k].nome.toLowerCase() === servico.toLowerCase().trim(),
      );
      if (!chave) {
        return texto({ encontrado: false, servicos_conhecidos: Object.keys(SERVICOS), fonte: 'demonstração' });
      }
      return texto({ encontrado: true, servico: chave, ...SERVICOS[chave], fonte: 'demonstração' });
    },
  );

  server.registerTool(
    'listar_execucoes_recentes',
    {
      title: 'Listar execuções recentes de fluxos',
      description: 'Lista as execuções recentes dos fluxos monitorados, com resultado (sucesso, erro, lento). Use para verificar se a falha relatada já aparece nas execuções e desde quando.',
      inputSchema: {
        fluxo: z.string().optional().describe('Filtrar por fluxo, ex.: emissao-boletos (opcional)'),
        limite: z.number().int().min(1).max(20).default(5).describe('Quantidade máxima de execuções'),
      },
    },
    async ({ fluxo, limite }) => {
      const lista = EXECUCOES.filter((e) => !fluxo || e.fluxo === fluxo.toLowerCase().trim()).slice(0, limite);
      return texto({ total: lista.length, execucoes: lista, fonte: 'demonstração' });
    },
  );

  server.registerTool(
    'verificar_saude_integracao',
    {
      title: 'Verificar saúde das integrações',
      description: 'Resumo de saúde de todos os serviços monitorados: quantos estão operacionais, degradados ou lentos, e o tamanho total das filas represadas.',
      inputSchema: {},
    },
    async () => {
      const valores = Object.values(SERVICOS);
      return texto({
        total_servicos: valores.length,
        operacionais: valores.filter((s) => s.status === 'operacional').length,
        degradados_ou_lentos: valores.filter((s) => s.status !== 'operacional').map((s) => s.nome),
        fila_represada_total: valores.reduce((acc, s) => acc + s.fila_represada, 0),
        fonte: 'demonstração',
      });
    },
  );

  return server;
}

const app = express();
app.use(express.json());

app.get('/health', (_req, res) => res.json({ ok: true, servico: 'observabilidade-inteligente-mcp' }));

app.post('/mcp', async (req, res) => {
  const token = process.env.MCP_AUTH_TOKEN;
  if (token && req.headers.authorization !== `Bearer ${token}`) {
    return res.status(401).json({ jsonrpc: '2.0', error: { code: -32001, message: 'Não autorizado' }, id: null });
  }
  try {
    // Stateless: servidor e transporte novos por requisição (padrão do SDK).
    const server = criarServidor();
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    res.on('close', () => { transport.close(); server.close(); });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error('Erro MCP:', err);
    if (!res.headersSent) {
      res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Erro interno do servidor MCP' }, id: null });
    }
  }
});

const porta = Number(process.env.PORT || 3333);
app.listen(porta, () => {
  console.log(`Servidor MCP de monitoramento em http://localhost:${porta}/mcp (health: /health)`);
  console.log(process.env.MCP_AUTH_TOKEN ? 'Autenticação Bearer ATIVA.' : 'Sem autenticação — use apenas em rede local/confiável.');
});
