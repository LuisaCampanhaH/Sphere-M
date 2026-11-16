import test from 'node:test';
import assert from 'node:assert/strict';
import { criarDecisoes } from './decisoes.js';

function grafoFalso() {
  let nid = 10;
  const g = {
    nodes: [
      { id: 1, label: 'A', group: 'teto' }, { id: 2, label: 'B', group: 'piso' },
      { id: 3, label: 'C', group: 'relacionado' },
    ],
    edges: [], recalculos: 0,
    findNode: l => g.nodes.find(n => n.label.toLowerCase() === l.toLowerCase()),
    criarMeio: label => { const n = { id: nid++, label, group: 'meio', tagNatureza: null }; g.nodes.push(n); return n; },
    removerNos: ids => { g.nodes = g.nodes.filter(n => !ids.has(n.id)); },
    removeEdge: (a, b) => { g.edges = g.edges.filter(e => !((e.from === a && e.to === b) || (e.from === b && e.to === a))); },
    getOrCreateEdge: (a, b, tipo) => {
      let e = g.edges.find(x => x.from === a && x.to === b);
      if (!e) g.edges.push(e = { from: a, to: b, tipo, tipoManual: false });
      return e;
    },
    tipoForcado: () => null,
    recalcular: () => { g.recalculos++; },
  };
  return g;
}
const meio = (label, o = 'é-um', d = 'é-parte-de') => ({ label, tipoOrigem: o, tipoDestino: d, natureza: 'Classe' });
const base = { rodada: 1, par: ['A', 'B'], gi: 1, ei: 2 };

test('registrar cria meio e duas arestas com tipos diferentes', () => {
  const g = grafoFalso(), r = criarDecisoes(g);
  const d = r.registrar({ ...base, meios: [meio('M')] });
  assert.equal(g.nodes.filter(n => n.group === 'meio').length, 1);
  assert.deepEqual(g.edges.map(e => e.tipo), ['é-um', 'é-parte-de']);
  assert.equal(d.meios[0].nodeId, 10);
  assert.ok(g.recalculos > 0);
});

test('desfazer remove nó e arestas; pulado não mexe no grafo', () => {
  const g = grafoFalso(), r = criarDecisoes(g);
  const d = r.registrar({ ...base, meios: [meio('M')] });
  r.registrar({ ...base, par: ['A', 'C'], gi: 1, ei: 3, status: 'pulado' });
  r.desfazer(d.id);
  assert.equal(g.nodes.length, 3);
  assert.equal(g.edges.length, 0);
  assert.equal(r.todas().length, 1);
});

test('meio compartilhado só some quando a última decisão sai', () => {
  const g = grafoFalso(), r = criarDecisoes(g);
  const d1 = r.registrar({ ...base, meios: [meio('M')] });
  const d2 = r.registrar({ ...base, par: ['A', 'C'], ei: 3, meios: [meio('m')] });
  r.desfazer(d1.id);
  assert.ok(g.findNode('M'));
  assert.equal(g.edges.length, 2);
  r.desfazer(d2.id);
  assert.equal(g.nodes.length, 3);
});

test('editar preserva o nó que continua e troca os extremos', () => {
  const g = grafoFalso(), r = criarDecisoes(g);
  const d = r.registrar({ ...base, meios: [meio('M')] });
  const idNo = d.meios[0].nodeId;
  g.nodes.find(n => n.id === idNo).atributos = [{ nome: 'x', valor: 'y' }];
  r.editar(d.id, { ei: 3, meios: [meio('M', 'é-um', 'é-um')] });
  const m = g.findNode('M');
  assert.equal(m.id, idNo);
  assert.deepEqual(m.atributos, [{ nome: 'x', valor: 'y' }]);
  assert.deepEqual(g.edges.map(e => [e.from, e.to]), [[1, idNo], [idNo, 3]]);
  assert.equal(r.todas()[0].id, d.id);
});

test('editar troca o meio: o antigo some, o novo entra', () => {
  const g = grafoFalso(), r = criarDecisoes(g);
  const d = r.registrar({ ...base, meios: [meio('M')] });
  r.editar(d.id, { meios: [meio('N')] });
  assert.equal(g.findNode('M'), undefined);
  assert.ok(g.findNode('N'));
  assert.equal(g.edges.length, 2);
});

test('pulado vira aceito pelo editar', () => {
  const g = grafoFalso(), r = criarDecisoes(g);
  const d = r.registrar({ ...base, status: 'pulado' });
  r.editar(d.id, { status: 'aceito', meios: [meio('M')] });
  assert.equal(g.edges.length, 2);
});

test('elementos sem `por` (legado) nunca são apagados', () => {
  const g = grafoFalso(), r = criarDecisoes(g);
  g.nodes.push({ id: 5, label: 'Antigo', group: 'meio' });
  g.edges.push({ from: 1, to: 5, tipo: null, tipoManual: false });
  const d = r.registrar({ ...base, meios: [meio('Antigo')] });
  r.desfazer(d.id);
  assert.ok(g.findNode('Antigo'));
  assert.equal(g.edges.length, 1);
});

test('contadores derivados: modificado só conta com sugestão; legado soma', () => {
  const g = grafoFalso(), r = criarDecisoes(g);
  r.iniciarRodada(1, 3);
  const ia = (sug, sim) => ({ indicouRelacao: sim, meioSugerido: sug });
  r.registrar({ ...base, meios: [meio('M')], ia: ia('M', true), modificado: false });
  r.registrar({ ...base, par: ['A', 'C'], ei: 3, meios: [meio('N')], ia: ia('X', true), modificado: true });
  r.registrar({ ...base, par: ['B', 'C'], gi: 2, ei: 3, meios: [meio('P')], ia: ia(null, null), modificado: false });
  r.registrar({ ...base, par: ['A', 'B'], status: 'pulado', ia: ia(null, true) });
  const c = r.contadores();
  assert.equal(c.paresAceitos, 3);
  assert.equal(c.paresAceitosModificados, 1);
  assert.equal(c.paresAceitosComSugestao, 2);
  assert.equal(c.paresIaSim, 3);
  assert.equal(c.paresIaSimAceitos, 2);
  assert.deepEqual(c.historicoPorRodada, [{ rodada: 1, E_inicio: 3, pares_avaliados: 4, pares_aceitos: 3 }]);
  r.carregar({ lista: [], legadoDe: { paresAceitos: 5, paresIaSim: 4, historicoPorRodada: [{ rodada: 1, E_inicio: 2, pares_avaliados: 6, pares_aceitos: 5 }] } });
  const l = r.contadores();
  assert.equal(l.paresAceitos, 5);
  assert.equal(l.historicoPorRodada[0].E_inicio, 2);
});

test('carregar reconstrói a proveniência e traduz ids', () => {
  const g = grafoFalso(), r = criarDecisoes(g);
  g.nodes.push({ id: 7, label: 'M', group: 'meio' });
  g.edges.push({ from: 1, to: 7, tipo: null }, { from: 7, to: 2, tipo: null });
  r.carregar({
    lista: [{ id: 4, rodada: 1, par: ['A', 'B'], status: 'aceito', gi: 100, ei: 200, meios: [{ label: 'M', nodeId: 300 }] }],
    novoId: x => ({ 100: 1, 200: 2, 300: 7 })[x],
  });
  r.desfazer(4);
  assert.equal(g.findNode('M'), undefined);
  assert.equal(g.edges.length, 0);
});
