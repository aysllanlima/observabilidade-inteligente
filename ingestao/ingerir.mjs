#!/usr/bin/env node
// Ingestão da base de conhecimento (RAG): lê conhecimento/*.md, divide em
// chunks, gera embeddings e grava em public.documents (Supabase/pgvector).
//
// Uso:
//   node ingestao/ingerir.mjs --dry-run        # só mostra os chunks (sem rede)
//   EMBEDDING_PROVIDER=gemini GEMINI_API_KEY=... SUPABASE_URL=... \
//     SUPABASE_SERVICE_ROLE_KEY=... node ingestao/ingerir.mjs
//
// Provedor de embeddings (EMBEDDING_PROVIDER):
//   gemini (padrão, escolhido): text-embedding-004, 768 dimensões, exige
//                    vector(768) no schema padrão
//                    supabase/schema-gemini-768.sql e o nó Embeddings Google
//                    Gemini no workflow, na MESMA dimensão. A chave é a da
//                    API do Gemini, do Google AI Studio.
//   openai (alternativa): text-embedding-3-small, 1536 dimensões, exige
//                    vector(1536) no schema alternativo supabase/schema.sql.
// Trocar de provedor sem ajustar a dimensão quebra a inserção/busca.
//
// Idempotência: antes de inserir, apaga os documentos cuja metadata.fonte
// pertence a esta pasta, para rodar de novo sem duplicar.
// Segredos só por variáveis de ambiente, nunca neste arquivo ou repositório.
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const pastaConhecimento = join(raiz, 'conhecimento');
const dryRun = process.argv.includes('--dry-run');
const provedor = (process.env.EMBEDDING_PROVIDER || 'gemini').toLowerCase();
const DIMENSOES = { openai: 1536, gemini: 768 };
if (!DIMENSOES[provedor]) {
  console.error(`EMBEDDING_PROVIDER inválido: ${provedor} (use openai ou gemini)`);
  process.exit(1);
}

const CATEGORIAS = {
  'runbook-emissao-boletos.md': ['indisponibilidade', 'faturamento / emissão de cobrança'],
  'runbook-integracao-crm.md': ['erro_de_integracao', 'sincronização de clientes com o CRM'],
  'runbook-dados-inconsistentes.md': ['dados_inconsistentes', 'pedidos e estoque'],
  'runbook-desempenho.md': ['desempenho', 'fluxos agendados em geral'],
  'runbook-acesso-permissao.md': ['acesso_e_permissao', 'contas e acessos internos'],
  'historico-incidentes.md': ['historico', 'incidentes anteriores'],
};

// Chunking simples por parágrafos/seções, ~800 caracteres com overlap de 100.
export function dividirEmChunks(texto, tamanho = 800, overlap = 100) {
  const limpo = texto.replace(/\r\n/g, '\n').trim();
  if (limpo.length <= tamanho) return [limpo];
  const chunks = [];
  let inicio = 0;
  while (inicio < limpo.length) {
    let fim = Math.min(inicio + tamanho, limpo.length);
    if (fim < limpo.length) {
      const corte = Math.max(limpo.lastIndexOf('\n\n', fim), limpo.lastIndexOf('\n', fim), limpo.lastIndexOf('. ', fim));
      if (corte > inicio + tamanho / 2) fim = corte + 1;
    }
    chunks.push(limpo.slice(inicio, fim).trim());
    if (fim >= limpo.length) break;
    inicio = Math.max(fim - overlap, inicio + 1);
  }
  return chunks.filter(Boolean);
}

async function lerDocumentos() {
  const arquivos = (await readdir(pastaConhecimento))
    .filter((a) => a.endsWith('.md') && a !== 'README.md')
    .sort();
  const docs = [];
  for (const arquivo of arquivos) {
    const texto = await readFile(join(pastaConhecimento, arquivo), 'utf8');
    const [categoria, servico] = CATEGORIAS[arquivo] || ['outro', 'geral'];
    dividirEmChunks(texto).forEach((chunk, i) => {
      docs.push({
        content: chunk,
        metadata: {
          fonte: arquivo, categoria, servico, chunk: i,
          demonstracao: true, data_ingestao: new Date().toISOString(),
        },
      });
    });
  }
  return docs;
}

async function embeddingOpenAI(texto) {
  const resp = await fetch('https://api.openai.com/v1/embeddings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    body: JSON.stringify({ model: 'text-embedding-3-small', input: texto }),
  });
  if (!resp.ok) throw new Error(`OpenAI embeddings: HTTP ${resp.status} ${await resp.text()}`);
  return (await resp.json()).data[0].embedding;
}

async function embeddingGemini(texto) {
  const modelo = process.env.GEMINI_EMBEDDING_MODEL || 'text-embedding-004';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:embedContent`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
    body: JSON.stringify({ content: { parts: [{ text: texto }] } }),
  });
  if (!resp.ok) throw new Error(`Gemini embeddings: HTTP ${resp.status} ${await resp.text()}`);
  return (await resp.json()).embedding.values;
}

async function supabase(caminho, opcoes = {}) {
  const base = process.env.SUPABASE_URL.replace(/\/$/, '');
  const resp = await fetch(`${base}/rest/v1/${caminho}`, {
    ...opcoes,
    headers: {
      apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json',
      ...(opcoes.headers || {}),
    },
  });
  if (!resp.ok) throw new Error(`Supabase ${caminho}: HTTP ${resp.status} ${await resp.text()}`);
  return resp;
}

async function main() {
  const docs = await lerDocumentos();
  console.log(`Provedor: ${provedor} (${DIMENSOES[provedor]} dimensões) | documentos/chunks: ${docs.length}`);
  for (const d of docs) console.log(`- ${d.metadata.fonte} #${d.metadata.chunk} (${d.content.length} caracteres)`);

  if (dryRun) {
    console.log('\n--dry-run: nada foi enviado. Confira os chunks acima e rode sem a flag para indexar.');
    return;
  }

  const faltando = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', provedor === 'openai' ? 'OPENAI_API_KEY' : 'GEMINI_API_KEY']
    .filter((v) => !process.env[v]);
  if (faltando.length) {
    console.error(`Faltam variáveis de ambiente: ${faltando.join(', ')}`);
    process.exit(1);
  }

  // Remove a ingestão anterior desta pasta (idempotência).
  const fontes = [...new Set(docs.map((d) => d.metadata.fonte))];
  for (const fonte of fontes) {
    await supabase(`documents?metadata->>fonte=eq.${encodeURIComponent(fonte)}`, { method: 'DELETE' });
  }

  const gerar = provedor === 'openai' ? embeddingOpenAI : embeddingGemini;
  const linhas = [];
  for (const d of docs) {
    const embedding = await gerar(d.content);
    if (embedding.length !== DIMENSOES[provedor]) {
      throw new Error(`Dimensão inesperada: ${embedding.length} (esperado ${DIMENSOES[provedor]}). Ajuste o schema/modelo antes de continuar.`);
    }
    linhas.push({ ...d, embedding });
  }
  await supabase('documents', { method: 'POST', body: JSON.stringify(linhas) });
  console.log(`\n✅ ${linhas.length} chunks indexados em public.documents.`);
  console.log('Confira no SQL Editor: select count(*) from public.documents;');
}

main().catch((err) => { console.error('Erro na ingestão:', err.message); process.exit(1); });
