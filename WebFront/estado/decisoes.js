// Registro de decisões: fonte da verdade do histórico. Só este módulo cria ou remove
// nós "meio" e arestas de meio. `g` é o adaptador do grafo montado em script.js.
// Proveniência: nó/aresta criados por decisões guardam `por: Set<idDecisao>` e só somem
// quando o Set esvazia. Elementos sem `por` (teto/piso, sessões antigas, edição manual)
// nunca são apagados por aqui.
export function criarDecisoes(g) {
  let decisoes = [];
  let proximoId = 1;
  let legado = null;     // contadores de sessões importadas sem decisões
  const eInicio = {};    // rodada -> tamanho de E no começo dela

  const no = id => g.nodes.find(n => n.id === id);

  function ligar(a, b, tipo, id) {
    const existia = g.edges.some(e => e.from === a.id && e.to === b.id);
    const e = g.getOrCreateEdge(a.id, b.id, tipo);
    if (!existia) e.por = new Set();
    if (!e.por) return;
    e.por.add(id);
    if (e.por.size === 1 && !e.tipoManual && !g.tipoForcado(a, b)) e.tipo = tipo || null;
  }

  function materializar(d) {
    const gi = no(d.gi), ei = no(d.ei);
    if (!gi || !ei) return;
    g.removeEdge(gi.id, ei.id);
    d.meios.forEach((m, i) => {
      let nm = g.findNode(m.label);
      if (!nm) {
        nm = g.criarMeio(m.label, gi, ei, i, d.meios.length);
        nm.por = new Set();
      }
      if (nm.id === gi.id || nm.id === ei.id) return;
      if (nm.por) nm.por.add(d.id);
      if (m.natureza && (!nm.tagNatureza || nm.por?.size === 1)) nm.tagNatureza = m.natureza;
      m.nodeId = nm.id;
      ligar(gi, nm, m.tipoOrigem, d.id);
      ligar(nm, ei, m.tipoDestino, d.id);
    });
  }

  // Tira a decisão de `por`; devolve o que ficou (possivelmente) órfão.
  const soltar = id => [...g.nodes, ...g.edges].filter(x => x.por?.delete(id));

  function limpar(candidatos) {
    const orfaos = new Set(candidatos.filter(x => x.por.size === 0));
    const nos = new Set([...orfaos].filter(x => x.label !== undefined).map(x => x.id));
    g.edges = g.edges.filter(e => !orfaos.has(e) && !nos.has(e.from) && !nos.has(e.to));
    g.removerNos(nos);
  }

  const registrar = dados => {
    const d = { id: proximoId++, status: 'aceito', meios: [], ia: null, modificado: false, ...dados };
    decisoes.push(d);
    if (d.status === 'aceito') materializar(d);
    g.recalcular();
    return d;
  };

  // desfazer + aplicar, preservando id, posição e atributos dos nós que continuam.
  function editar(id, novos) {
    const d = decisoes.find(x => x.id === id);
    if (!d) return null;
    const candidatos = soltar(id);
    Object.assign(d, novos);
    if (d.status === 'aceito') materializar(d);
    limpar(candidatos);
    g.recalcular();
    return d;
  }

  function desfazer(id) {
    limpar(soltar(id));
    decisoes = decisoes.filter(d => d.id !== id);
    g.recalcular();
  }

  function contadores() {
    const aceitas = decisoes.filter(d => d.status === 'aceito');
    const L = legado || {};
    const rodadas = new Map((L.historicoPorRodada || []).map(h => [h.rodada, { ...h }]));
    const rodada = r => {
      if (!rodadas.has(r)) rodadas.set(r, { rodada: r, E_inicio: eInicio[r] ?? 0, pares_avaliados: 0, pares_aceitos: 0 });
      return rodadas.get(r);
    };
    Object.keys(eInicio).forEach(r => rodada(Number(r)));
    decisoes.forEach(d => {
      const h = rodada(d.rodada);
      h.pares_avaliados++;
      if (d.status === 'aceito') h.pares_aceitos++;
    });
    const comSugestao = aceitas.filter(d => d.ia?.meioSugerido);
    return {
      paresAceitos: (L.paresAceitos || 0) + aceitas.length,
      paresAceitosModificados: (L.paresAceitosModificados || 0) + comSugestao.filter(d => d.modificado).length,
      paresAceitosComSugestao: (L.paresAceitosComSugestao ?? L.paresAceitos ?? 0) + comSugestao.length,
      paresIaSim: (L.paresIaSim || 0) + decisoes.filter(d => d.ia?.indicouRelacao === true).length,
      paresIaSimAceitos: (L.paresIaSimAceitos || 0) + aceitas.filter(d => d.ia?.indicouRelacao === true).length,
      historicoPorRodada: [...rodadas.values()].sort((a, b) => a.rodada - b.rodada),
    };
  }

  // `novoId` traduz ids de nó do arquivo para os ids atuais.
  function carregar({ lista = [], legadoDe = null, novoId = x => x }) {
    decisoes = lista.map(d => ({
      ...d, gi: novoId(d.gi), ei: novoId(d.ei),
      meios: d.meios.map(m => ({ ...m, nodeId: novoId(m.nodeId) })),
    }));
    proximoId = decisoes.reduce((mx, d) => Math.max(mx, d.id), 0) + 1;
    legado = legadoDe;
    decisoes.filter(d => d.status === 'aceito').forEach(d => d.meios.forEach(m => {
      const nm = no(m.nodeId);
      if (!nm) return;
      (nm.por ??= new Set()).add(d.id);
      [[d.gi, nm.id], [nm.id, d.ei]].forEach(([a, b]) => {
        const e = g.edges.find(x => x.from === a && x.to === b);
        if (e) (e.por ??= new Set()).add(d.id);
      });
    }));
  }

  return {
    registrar, editar, desfazer, contadores, carregar,
    iniciarRodada: (r, tamanhoE) => { eInicio[r] ??= tamanhoE; },
    reiniciar: () => { decisoes = []; proximoId = 1; legado = null; Object.keys(eInicio).forEach(k => delete eInicio[k]); },
    todas: () => decisoes,
    legado: () => legado,
    doPar: (rodada, a, b) => decisoes.findLast(d => d.rodada === rodada && d.par.includes(a) && d.par.includes(b)),
    serializar: () => structuredClone(decisoes),
  };
}
