import test from 'node:test';
import assert from 'node:assert/strict';
import { lerConvencoes, montarMensagens, preencherTemplate } from './conversa.js';

test('preencherTemplate troca A e B (inclusive com $)', () => {
  const t = preencherTemplate(['insulina', 'US$ 5']);
  assert.match(t, /^Qual é a relação entre "insulina" e "US\$ 5"\?/);
  assert.ok(!t.includes('{A}') && !t.includes('{B}'));
});

test('lerConvencoes: SIM + meio', () => {
  assert.deepEqual(lerConvencoes('SIM\nPorque...\nMEIO SUGERIDO: Prontuário'),
    { indicouRelacao: true, meioSugerido: 'Prontuário' });
});
test('lerConvencoes: NÃO sem meio, com markdown e sem acento', () => {
  assert.deepEqual(lerConvencoes('**NAO**, não há.'), { indicouRelacao: false, meioSugerido: null });
  assert.equal(lerConvencoes('Não.\nx').indicouRelacao, false);
});
test('lerConvencoes: nada reconhecível vira null', () => {
  assert.deepEqual(lerConvencoes('Simplesmente depende.\nfim'), { indicouRelacao: null, meioSugerido: null });
  assert.deepEqual(lerConvencoes(''), { indicouRelacao: null, meioSugerido: null });
});
test('lerConvencoes: ignora MEIO SUGERIDO que não está na última linha', () => {
  assert.equal(lerConvencoes('SIM\nMEIO SUGERIDO: X\nmais texto').meioSugerido, null);
});
test('lerConvencoes: tolera negrito e ponto final no meio', () => {
  assert.equal(lerConvencoes('SIM\n**MEIO SUGERIDO: Cartão de vacina.**').meioSugerido, 'Cartão de vacina');
});

const ini = [{ role: 'user', content: 'ctx' }];
const turnos = [1, 2, 3].map(i => ({ promptEnviado: `p${i}`, resposta: `r${i}` }));
test('montarMensagens K=0: só contexto + prompt atual', () => {
  assert.deepEqual(montarMensagens({ conversaInicial: ini, turnosAnteriores: turnos, promptAtual: 'x', K: 0 }),
    [...ini, { role: 'user', content: 'x' }]);
});
test('montarMensagens K=2: últimos 2 turnos em ordem', () => {
  const m = montarMensagens({ conversaInicial: ini, turnosAnteriores: turnos, promptAtual: 'x', K: 2 });
  assert.deepEqual(m.map(x => x.content), ['ctx', 'p2', 'r2', 'p3', 'r3', 'x']);
  assert.deepEqual(m.map(x => x.role), ['user', 'user', 'assistant', 'user', 'assistant', 'user']);
});
test('montarMensagens não muta as entradas', () => {
  montarMensagens({ conversaInicial: ini, turnosAnteriores: turnos, promptAtual: 'x', K: 5 });
  assert.equal(ini.length, 1); assert.equal(turnos.length, 3);
});
