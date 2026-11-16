const API_URL = 'https://api.groq.com/openai/v1/chat/completions';
export const MODELO = 'openai/gpt-oss-120b';
export const TEMPERATURA = 0.6;
const MAX_TOKENS = 2000;
const TIMEOUT_MS = 120000;

export const TEMPLATE_VERSAO = 1;
export const TEMPLATE_PAR = `Qual é a relação entre "{A}" e "{B}"?
Comece a resposta com SIM ou NÃO (existe relação?).
Se SIM, termine com uma linha: MEIO SUGERIDO: <1 a 3 palavras>`;

export const preencherTemplate = ([a, b]) => TEMPLATE_PAR.replace('{A}', () => a).replace('{B}', () => b);

const RE_SIM_NAO = /^[\s*_#>"'-]*(sim|n[ãa]o)(?![\p{L}\p{N}])/iu;
const RE_MEIO = /^[\s*_#>-]*meio\s+sugerido\s*:\s*(.*?)[\s*_."']*$/i;

// Só a primeira e a última linha; o que não casar fica null (nada é inventado).
export function lerConvencoes(texto) {
  const linhas = String(texto || '').trim().split('\n');
  const sn = linhas[0].match(RE_SIM_NAO);
  const meio = linhas[linhas.length - 1].match(RE_MEIO);
  return {
    indicouRelacao: sn ? sn[1].toLowerCase() === 'sim' : null,
    meioSugerido: meio && meio[1].trim() ? meio[1].trim() : null,
  };
}

// conversaInicial: [{role, content}]; turnosAnteriores: [{promptEnviado, resposta}] dos pares.
export function montarMensagens({ conversaInicial = [], turnosAnteriores = [], promptAtual, K = 0 }) {
  const turnos = K > 0 ? turnosAnteriores.slice(-K) : [];
  return [
    ...conversaInicial,
    ...turnos.flatMap(t => [{ role: 'user', content: t.promptEnviado }, { role: 'assistant', content: t.resposta }]),
    { role: 'user', content: promptAtual },
  ];
}

export async function fetchComRetry(url, options, tentativas = 4) {
  for (let i = 0; i < tentativas; i++) {
    const resp = await fetch(url, options);
    if (resp.status !== 429) return resp;
    const retryAfter = Number(resp.headers.get('retry-after'));
    const espera = retryAfter > 0 ? retryAfter * 1000 : 3000 * Math.pow(2, i);
    console.warn(`429: tentando de novo em ${espera / 1000}s (tentativa ${i + 1}/${tentativas})`);
    await new Promise(r => setTimeout(r, espera));
  }
  return fetch(url, options);
}

// Devolve o texto da resposta, ou null se a chave não existir ou a API falhar.
export async function enviar(mensagens) {
  const apiKey = window.APP_CONFIG?.GROQ_API_KEY;
  if (!apiKey) return null;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const resp = await fetchComRetry(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: MODELO, messages: mensagens, temperature: TEMPERATURA,
        max_tokens: MAX_TOKENS, reasoning_effort: 'medium',
      }),
      signal: controller.signal,
    });
    if (!resp.ok) {
      console.error('Erro da API:', resp.status, await resp.text());
      return null;
    }
    return (await resp.json())?.choices?.[0]?.message?.content ?? null;
  } catch (err) {
    console.error('Falha na chamada:', err);
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}
