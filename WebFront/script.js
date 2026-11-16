const canvas = document.getElementById('graph-canvas');
const ctx = canvas.getContext('2d');
let W = canvas.parentElement.clientWidth || 800;
let H = canvas.parentElement.clientHeight || 600;
canvas.width = W;
canvas.height = H;
let sessionId = 0;

// Elementos do DOM consultados com frequência — resolvidos uma única vez
// (o <script> já roda no fim do <body>, então todos já existem no DOM).
const el = {
  inputMeio: document.getElementById('input-meio'),
  confirmBtn: document.getElementById('confirm-btn'),
  skipBtn: document.getElementById('skip-btn'),
  doneMsg: document.getElementById('done-msg'),
  completeMsg: document.getElementById('complete-msg'),
  stopBtn: document.getElementById('stop-btn'),
  pairPrompt: document.getElementById('pair-prompt'),
  finishedMsg: document.getElementById('finished-msg'),
  alreadyConnectedMsg: document.getElementById('already-connected-msg'),
  aiHint: document.getElementById('ai-hint'),
  phase1Panel: document.getElementById('phase1-panel'),
  phase2Panel: document.getElementById('phase2-panel'),
  inputTeto: document.getElementById('input-teto'),
  inputRel: document.getElementById('input-rel'),
  inputPiso: document.getElementById('input-piso'),
  progressBar: document.getElementById('progress-bar'),
  pairCounter: document.getElementById('pair-counter'),
  importJsonInput: document.getElementById('import-json-input'),
  metricsBtn: document.getElementById('metrics-btn'),
  metricsPanel: document.getElementById('metrics-panel'),
  promptInicial: document.getElementById('prompt-inicial'),
  enviarInicialBtn: document.getElementById('enviar-inicial-btn'),
  conversaLista: document.getElementById('conversa-lista'),
  conversaErro: document.getElementById('conversa-erro'),
  selecaoTexto: document.getElementById('selecao-texto'),
  selecaoAcoes: document.getElementById('selecao-acoes'),
  naturezaEscolha: document.getElementById('natureza-escolha'),
  tipoAofEscolha: document.getElementById('input-tipo-aof'),
  repeticaoAcoes: document.getElementById('repeticao-acoes'),
  meioDetalhes: document.getElementById('meio-detalhes'),
  promptCard: document.getElementById('prompt-par'),
  promptPar: document.getElementById('prompt-par-texto'),
  enviarBtn: document.getElementById('enviar-btn'),
  iaSugestao: document.getElementById('ia-sugestao'),
  relacaoManualBox: document.getElementById('ia-relacao-manual-box'),
  relacaoManual: document.getElementById('ia-relacao-manual'),
  tipoAofDestino: document.getElementById('input-tipo-aof-destino'),
  tipoOrigemLabel: document.getElementById('tipo-origem-label'),
  tipoDestinoLabel: document.getElementById('tipo-destino-label'),
  tipoForcadoAviso: document.getElementById('tipo-forcado-aviso'),
  historicoLista: document.getElementById('historico-lista'),
  historicoAviso: document.getElementById('historico-aviso'),
  cfgK: document.getElementById('cfg-k'),
  cfgAuto: document.getElementById('cfg-auto'),
};

window.addEventListener('resize', () => {   
  const oldW = W, oldH = H;   
  W = canvas.parentElement.clientWidth;   
  H = canvas.parentElement.clientHeight;   
  canvas.width = W;   
  canvas.height = H;   
  rescaleNodesToCanvas(oldW, oldH);   
  draw(); 
});

function rescaleNodesToCanvas(oldW, oldH) {   
  if (!oldW || !oldH || !W || !H) return;   
  if (oldW === W && oldH === H) return;   
  nodes.forEach(nd => {     
    nd.x = nd.x / oldW * W;     
    nd.y = nd.y / oldH * H;   
  });   
  clampNodesToCanvas(); 
}

function clampNodesToCanvas() {   
  nodes.forEach(nd => {     
    const hw = (nd.w || 64) / 2;     
    const hh = (nd.h || 30) / 2;     
    if (W > hw * 2 + 8) {       
      nd.x = Math.max(hw + 4, Math.min(W - hw - 4, nd.x));     
    }     
    if (H > hh * 2 + 8) {       
      nd.y = Math.max(hh + 4, Math.min(H - hh - 4, nd.y));     
    }   
  }); 
}

window.addEventListener('load', () => {   
  const oldW = W, oldH = H;   
  const freshW = canvas.parentElement.clientWidth;   
  const freshH = canvas.parentElement.clientHeight;   
  if (freshW && freshH && (freshW !== W || freshH !== H)) {     
    W = freshW; H = freshH;     
    canvas.width = W;     
    canvas.height = H;     
    rescaleNodesToCanvas(oldW, oldH);     
    draw(); 
  }
});

let nodes = [], edges = [], selected = null, dragging = null;
let showEdgeLabels = localStorage.getItem('sphere-show-edge-labels') !== '0';
let dragOff = { x: 0, y: 0 }, nextId = 0, animFrame = null;
let ctrlSelectedNodes = [];

// Câmera do canvas (zoom/pan). node.x/node.y continuam em coordenadas de
// mundo — a física em simulateStep() nunca precisa saber que a câmera existe.
// camX/camY deslocam a origem, camScale escala tudo; draw() aplica os dois
// via ctx.translate/ctx.scale, e screenToWorld/worldToScreen convertem entre
// pixel do canvas e coordenada de mundo nos dois sentidos.
let camX = 0, camY = 0, camScale = 1;

function screenToWorld(x, y) {
  return { x: (x - camX) / camScale, y: (y - camY) / camScale };
}

function worldToScreen(x, y) {
  return { x: x * camScale + camX, y: y * camScale + camY };
}

// Estado do pan (arrastar com o botão do meio, ou espaço + botão esquerdo).
let isPanning = false;
let panStart = { x: 0, y: 0 };
let camStart = { x: 0, y: 0 };
let spacePressed = false;

function clientDeltaToCanvasDelta(dxClient, dyClient) {
  const rect = canvas.getBoundingClientRect();
  return { x: dxClient * (W / rect.width), y: dyClient * (H / rect.height) };
}

let E = new Set();
let G = new Set(); 
let tempG = new Set(); 
let GE = []; 
let seenPairs = new Set(); 
let pairIdx = 0; 
let round = 1; 
let finished = false; 
let _aiLastHasRelation = null;   // true | false | null (IA não seguiu a convenção e o usuário não marcou)

const GROUP_COLORS = {
  teto: { fill: '#f3cebf', stroke: '#d13f05', text: '#7b280a' },
  piso: { fill: '#c0d0f2', stroke: '#0c51c0', text: '#0d3277' },
  relacionado: { fill: '#c0edd2', stroke: '#0d823a', text: '#0a5c29' },
  meio: { fill: '#dac2f5', stroke: '#710dd3', text: '#4c0e8b' }
};

function findNode(label) {
  return nodes.find(n => n.label.toLowerCase() === label.toLowerCase().trim());
}

function getNodeById(id) {
  return nodes.find(n => n.id === id);
}

// Atributos de um nó: lista de linhas {nome, valor}, como uma tabela.
// Normaliza o que vier (editor, JSON importado): tira espaços das pontas
// e descarta linhas sem nome. Usado na importação, na exportação e no OK
// do editor, para o formato ser sempre o mesmo.
function normalizarAtributos(lista) {
  if (!Array.isArray(lista)) return [];
  return lista
    .map(a => ({ nome: String(a?.nome ?? '').trim(), valor: String(a?.valor ?? '').trim() }))
    .filter(a => a.nome);
}

function createNode(label, group, x, y) {   
  const id = nextId++;   
  const node = {     
    id, label: label.trim(), group,     
    x: x !== undefined ? x : W / 2 + (Math.random() - 0.5) * 100,     
    y: y !== undefined ? y : H / 2 + (Math.random() - 0.5) * 100,     
    vx: 0, vy: 0,     
    w: 64, h: 30,        
    highlight: false, pulse: 0,     
    linkedToCeiling: false,     
    linkedToFloor: false,     
    tagNatureza: null,
    tagCaminho: null,
    tagCaminhoManual: false,
    // Atributos do conceito (anotação tipo linha de tabela: {nome, valor}).
    // Só descrevem o nó: não entram em E/G, arestas, seenPairs nem métricas.
    atributos: [],
    // Filtro visual (Alt+clique) — nunca lido por buildSessionExport(),
    // importSessionFromObject(), auditTags() ou qualquer coisa que vá pro
    // Python: some do desenho/física/clique, mas o nó continua no grafo.
    hidden: false,
    // true só quando `hidden` foi ligado pela poda automática (não por
    // Alt+clique direto) — usado só pro contador e pra saber o que a poda
    // pode desfazer no próximo recálculo.
    podado: false,
  };
  nodes.push(node);
  return node;
}

// Filtro visual de nós (Alt+clique pra esconder, botão "mostrar todos" pra
// reverter). Só mexe em nd.hidden — nunca em nodes/edges/E/G/seenPairs —
// então buildSessionExport(), importSessionFromObject() e auditTags()
// continuam vendo o grafo completo, sem exceção.
function esconderNo(node) {
  node.hidden = true;
  node.podado = false; // escondido por mim, não pela poda
  if (selected === node) selected = null;
  if (dragging === node) dragging = null;
  const idx = ctrlSelectedNodes.indexOf(node);
  if (idx > -1) ctrlSelectedNodes.splice(idx, 1);
  podarNosDoMeio();
}

// Alt+clique num nó já escondido reexibe só ele. Se ele tinha sido
// escondido manualmente, a poda recalcula sem ele no recálculo seguinte —
// o que só estava podado por causa dele volta junto (grau sobe de novo).
// Se ele mesmo era um nó podado, o recálculo tende a escondê-lo de novo na
// mesma hora (nada mudou nos vizinhos dele) — ver explicação em
// podarNosDoMeio().
function reexibirNo(node) {
  node.hidden = false;
  node.podado = false;
  podarNosDoMeio();
}

// Poda em cascata: some com nós do meio (nunca teto/piso/relacionado) que
// ficaram com grau ≤1 considerando só arestas entre nós visíveis — inclui
// grau 0 de propósito (nó do meio sem nenhuma ligação visível não passa
// informação nenhuma, ainda menos que um com 1 ligação).
//
// Recalcula do zero a cada chamada: primeiro desfaz toda poda anterior,
// depois refaz com o conjunto atual de nós escondidos manualmente. Isso
// evita ter que rastrear "quem foi podado por causa de quem" — se um nó
// escondido manualmente volta a aparecer, o que só estava podado por causa
// dele volta sozinho no recálculo, porque o grau dele sobe de novo.
//
// Não roda com seleção direta ativa (pathSelectedNodes) — nesse modo a
// visibilidade já é 100% controlada pela seleção; poda por grau não se
// aplica em cima disso.
function podarNosDoMeio() {
  if (pathSelectedNodes.length > 0) {
    atualizarBotaoEscondidos();
    draw();
    return;
  }
  nodes.forEach(nd => {
    if (nd.podado) { nd.hidden = false; nd.podado = false; }
  });

  const vizinhos = new Map(nodes.map(nd => [nd.id, []]));
  edges.forEach(e => {
    vizinhos.get(e.from)?.push(e.to);
    vizinhos.get(e.to)?.push(e.from);
  });

  let mudou = true;
  while (mudou) {
    mudou = false;
    for (const nd of nodes) {
      if (nd.hidden || nd.group !== 'meio') continue;
      const grauVisivel = vizinhos.get(nd.id).filter(id => !getNodeById(id).hidden).length;
      if (grauVisivel <= 1) {
        nd.hidden = true;
        nd.podado = true;
        mudou = true;
      }
    }
  }
  atualizarBotaoEscondidos();
  draw();
}

function contarNosEscondidos() {
  return nodes.filter(nd => nd.hidden).length;
}

function mostrarTodosOsNos() {
  nodes.forEach(nd => { nd.hidden = false; nd.podado = false; });
  pathSelectedNodes = [];
  avisoFiltroCaminho(null);
  atualizarStatusCaminho();
  atualizarBotaoEscondidos();
  draw();
}

function atualizarBotaoEscondidos() {
  const btn = document.getElementById('show-hidden-btn');
  const count = document.getElementById('hidden-count');
  if (!btn || !count) return;
  const manuais = nodes.filter(nd => nd.hidden && !nd.podado).length;
  const podados = nodes.filter(nd => nd.hidden && nd.podado).length;
  btn.style.display = (manuais + podados) > 0 ? 'flex' : 'none';
  count.textContent = podados > 0
    ? `${manuais} escondido${manuais === 1 ? '' : 's'}, ${podados} podado${podados === 1 ? '' : 's'}`
    : `${manuais}`;
}

// ── Seleção direta (Shift+clique, em ordem, em 1+ nós) ──
// Mostra só os nós escolhidos e as arestas entre eles (subgrafo induzido).
// Não calcula caminho — isso é opcional, via o botão "incluir nós que
// ligam" (reaproveita caminhoMaisCurto sob demanda). Reaproveita nd.hidden
// — mesma garantia de antes: só visual, nunca toca em
// nodes/edges/E/G/seenPairs, então métricas/exportação/importação
// continuam vendo o grafo completo.
let pathSelectedNodes = [];

function caminhoMaisCurto(startId, endId) {
  if (startId === endId) return [startId];
  // Adjacência não-direcionada (a busca ignora o sentido da aresta).
  // Vizinhos sempre ordenados por id crescente antes de explorar — é isso
  // que torna o desempate determinístico: havendo dois caminhos do mesmo
  // tamanho, o BFS sempre "trava" no mesmo primeiro encontrado, porque
  // sempre visita os vizinhos na mesma ordem pro mesmo grafo.
  const vizinhos = new Map();
  const addViz = (a, b) => {
    if (!vizinhos.has(a)) vizinhos.set(a, []);
    vizinhos.get(a).push(b);
  };
  edges.forEach(e => { addViz(e.from, e.to); addViz(e.to, e.from); });
  vizinhos.forEach(lista => lista.sort((a, b) => a - b));

  const visitado = new Set([startId]);
  const anterior = new Map();
  const fila = [startId];
  while (fila.length) {
    const atual = fila.shift();
    if (atual === endId) break;
    for (const viz of (vizinhos.get(atual) || [])) {
      if (!visitado.has(viz)) {
        visitado.add(viz);
        anterior.set(viz, atual);
        fila.push(viz);
      }
    }
  }
  if (!visitado.has(endId)) return null;
  const caminho = [endId];
  let cursor = endId;
  while (cursor !== startId) {
    cursor = anterior.get(cursor);
    caminho.push(cursor);
  }
  caminho.reverse();
  return caminho;
}

function avisoFiltroCaminho(texto) {
  const el = document.getElementById('path-filter-warning');
  if (!el) return;
  el.textContent = texto || '';
  el.style.display = texto ? 'flex' : 'none';
}

// Conexões do subgrafo induzido: arestas com as DUAS pontas selecionadas.
function contarConexoesVisiveis(idsSet) {
  return edges.filter(e => idsSet.has(e.from) && idsSet.has(e.to)).length;
}

function atualizarStatusCaminho() {
  const bar = document.getElementById('path-status');
  const texto = document.getElementById('path-status-text');
  const btnIncluir = document.getElementById('path-include-connectors-btn');
  if (!bar || !texto) return;
  if (!pathSelectedNodes.length) {
    bar.style.display = 'none';
    return;
  }
  bar.style.display = 'flex';
  const idsSet = new Set(pathSelectedNodes.map(nd => nd.id));
  const nSel = pathSelectedNodes.length;
  const nCon = contarConexoesVisiveis(idsSet);
  const txtSel = nSel === 1 ? '1 selecionado' : `${nSel} selecionados`;
  const txtCon = nCon === 1 ? '1 conexão visível' : `${nCon} conexões visíveis`;
  texto.textContent = `${txtSel}, ${txtCon}`;
  if (btnIncluir) btnIncluir.style.display = nSel >= 2 ? 'inline-flex' : 'none';
}

// Mostra só os nós selecionados (e as arestas entre eles) — sem calcular
// caminho nenhum. "Incluir nós que ligam" (abaixo) é o atalho opcional que
// usa caminhoMaisCurto pra completar a seleção sob demanda.
function aplicarSelecaoDireta() {
  if (!pathSelectedNodes.length) {
    nodes.forEach(nd => { nd.hidden = false; nd.podado = false; });
    avisoFiltroCaminho(null);
    atualizarBotaoEscondidos();
    draw();
    return;
  }
  // Seleção direta manda: nenhum nó fica "podado" enquanto ela estiver
  // ativa (ver podarNosDoMeio) — limpa a flag pra não sobrar estado velho
  // num nó que a seleção reexibiu.
  const idsSet = new Set(pathSelectedNodes.map(nd => nd.id));
  nodes.forEach(nd => { nd.hidden = !idsSet.has(nd.id); if (!nd.hidden) nd.podado = false; });
  if (pathSelectedNodes.length >= 2 && contarConexoesVisiveis(idsSet) === 0) {
    avisoFiltroCaminho('⚠ nenhuma conexão direta entre os nós selecionados — use "incluir nós que ligam".');
  } else {
    avisoFiltroCaminho(null);
  }
  atualizarBotaoEscondidos();
  draw();
}

// Atalho opcional: acrescenta à seleção os nós do caminho mais curto entre
// cada par consecutivo (mesma busca de antes, sob demanda). Tudo ou nada —
// se algum par não tiver caminho, nada é acrescentado.
function incluirNosQueLigam() {
  if (pathSelectedNodes.length < 2) return;
  const idsAcrescentar = [];
  for (let i = 0; i < pathSelectedNodes.length - 1; i++) {
    const a = pathSelectedNodes[i], b = pathSelectedNodes[i + 1];
    const trecho = caminhoMaisCurto(a.id, b.id);
    if (!trecho) {
      avisoFiltroCaminho(`⚠ Não há caminho entre "${a.label}" e "${b.label}" — nada foi acrescentado.`);
      return;
    }
    trecho.forEach(id => { if (!idsAcrescentar.includes(id)) idsAcrescentar.push(id); });
  }
  idsAcrescentar.forEach(id => {
    if (!pathSelectedNodes.some(nd => nd.id === id)) pathSelectedNodes.push(getNodeById(id));
  });
  atualizarStatusCaminho();
  aplicarSelecaoDireta();
}

function limparSelecaoCaminho() {
  pathSelectedNodes = [];
  atualizarStatusCaminho();
  mostrarTodosOsNos();
}

function tipoRelacaoPorNatureza(nodeA, nodeB) {
  const a = nodeA?.tagNatureza, b = nodeB?.tagNatureza;   
  if (!a || !b) return null;   
  if (a === 'Classe' && b === 'Classe') return 'é-um';   
  if ((a === 'Classe' && b === 'Objeto') || (a === 'Objeto' && b === 'Classe')) return 'é-um';   
  return null; 
}

function reavaliarTiposDeArestas() {   
  edges.forEach(e => {     
    if (e.tipoManual) return;     
    const a = getNodeById(e.from);
    const b = getNodeById(e.to);
    const forcado = tipoRelacaoPorNatureza(a, b);
    if (forcado) e.tipo = forcado;   
  }); 
}

function getOrCreateEdge(idA, idB, tipoSugerido) {   
  const nodeA = getNodeById(idA);
  const nodeB = getNodeById(idB);
  const tipoForcado = tipoRelacaoPorNatureza(nodeA, nodeB);   
  const tipo = tipoForcado || tipoSugerido || null;   
  const exists = edges.find(e => e.from === idA && e.to === idB);   
  if (exists) {     
    if (exists.tipoManual) return exists;     
    if (tipoForcado) exists.tipo = tipoForcado;     
    else if (!exists.tipo && tipo) exists.tipo = tipo;     
    return exists;   
  }
  const edge = { from: idA, to: idB, tipo, tipoManual: false, showFOA: false };   
  edges.push(edge);   
  return edge; 
}

function removeEdge(idA, idB) {   
  edges = edges.filter(e =>     
    !((e.from === idA && e.to === idB) || (e.from === idB && e.to === idA))); 
}

function edgeExists(idA, idB) {   
  return edges.some(e =>     
    (e.from === idA && e.to === idB) || (e.from === idB && e.to === idA)); 
}

// Marcas de teto/piso a partir das arestas dadas (puro: não mexe nos nós).
function calcularMarcas(arestas = edges) {
  const saindo = new Map(), entrando = new Map();
  const add = (m, k, v) => (m.get(k) ?? m.set(k, []).get(k)).push(v);
  arestas.forEach(e => { add(saindo, e.from, e.to); add(entrando, e.to, e.from); });
  const alcancar = (grupo, adj) => {
    const fila = nodes.filter(n => n.group === grupo).map(n => n.id);
    const vistos = new Set(fila);
    for (let i = 0; i < fila.length; i++) {
      for (const v of adj.get(fila[i]) || []) {
        if (!vistos.has(v)) { vistos.add(v); fila.push(v); }
      }
    }
    return vistos;
  };
  return { ceiling: alcancar('teto', saindo), floor: alcancar('piso', entrando) };
}

// Zera e recalcula as marcas: depois de remover ou editar uma aresta, marcas
// que deixaram de valer somem.
function recalcularMarcas() {
  const { ceiling, floor } = calcularMarcas();
  nodes.forEach(n => { n.linkedToCeiling = ceiling.has(n.id); n.linkedToFloor = floor.has(n.id); });
}

// Nós que tinham caminho a teto E piso e deixariam de ter com as arestas hipotéticas.
function nosPerdidos(arestasDepois, ignorar = new Set()) {
  const antes = calcularMarcas(), depois = calcularMarcas(arestasDepois);
  const ok = (m, id) => m.ceiling.has(id) && m.floor.has(id);
  return nodes.filter(n => !ignorar.has(n.id) && ok(antes, n.id) && !ok(depois, n.id));
}

// Valida trocar os extremos de uma aresta: erro bloqueia, aviso não.
function validarLigacao(edge, de, para) {
  if (de === para) return { erro: 'De e Para precisam ser nós diferentes.' };
  if (edges.some(e => e !== edge && ((e.from === de && e.to === para) || (e.from === para && e.to === de)))) {
    return { erro: 'Já existe uma ligação entre esses dois nós.' };
  }
  const perdidos = nosPerdidos(edges.map(e => e === edge ? { from: de, to: para } : e));
  return perdidos.length ? { aviso: 'Ficam sem caminho a teto ou piso: ' + perdidos.map(n => n.label).join(', ') + '.' } : {};
}

// Arestas como ficariam se a decisão `id` passasse a ligar gi → meios → ei.
function arestasHipoteticas(id, gi, ei, labels) {
  const direta = e => (e.from === gi && e.to === ei) || (e.from === ei && e.to === gi);
  const mantidas = edges.filter(e => !(e.por?.size === 1 && e.por.has(id)) && !direta(e));
  const novas = labels.flatMap(l => {
    const m = findNode(l)?.id ?? 'novo:' + l;
    return [{ from: gi, to: m }, { from: m, to: ei }];
  });
  return [...mantidas, ...novas];
}

function combineCaminho(atual, novo) {   
  if (!novo) return atual;   
  if (!atual) return novo;   
  if (atual === novo) return atual;   
  return 'ambos'; 
}

function _nosQueAlcancam(targetId) {   
  const alcancam = new Set();   
  let fronteira = [targetId];   
  while (fronteira.length) {     
    const proxima = [];     
    for (const atual of fronteira) {       
      const predecessores = edges.filter(e => e.to === atual).map(e => e.from);       
      for (const p of predecessores) {         
        if (!alcancam.has(p)) {           
          alcancam.add(p);           
          proxima.push(p);         
        }       
      }     
    }     
    fronteira = proxima;   
  }
  return alcancam; 
}

function propagatePathTag() {   
  const sementes = nodes.filter(nd =>     
    nd.tagCaminhoManual && (nd.tagCaminho === 'positivo' || nd.tagCaminho === 'negativo')   
  );   
  const calculado = new Map();   
  sementes.forEach(semente => {     
    const alcancaveis = _nosQueAlcancam(semente.id);     
    alcancaveis.forEach(id => {       
      const atual = calculado.get(id) || null;       
      calculado.set(id, combineCaminho(atual, semente.tagCaminho));     
    });   
  });   
  nodes.forEach(nd => {     
    if (nd.tagCaminhoManual) return;     
    nd.tagCaminho = calculado.get(nd.id) || null;   
  }); 
}

function executePoda() {   
  let changed = true;   
  while (changed) {     
    recalcularMarcas();     
    const toRemove = nodes       
      .filter(nd =>         
        nd.group !== 'teto' &&         
        nd.group !== 'piso' &&         
        !(nd.linkedToCeiling && nd.linkedToFloor)       
      )       
      .map(nd => nd.id);     
    if (!toRemove.length) { changed = false; break; }     
    edges = edges.filter(e => !toRemove.includes(e.from) && !toRemove.includes(e.to));     
    nodes = nodes.filter(nd => !toRemove.includes(nd.id));     
    nodes.forEach(nd => {       
      if (nd.group !== 'teto') nd.linkedToCeiling = false;       
      if (nd.group !== 'piso') nd.linkedToFloor = false;     
    }); 
  }
}

function isGraphComplete() {   
  return nodes.every(nd => nd.linkedToCeiling && nd.linkedToFloor); 
}

const NATUREZAS = ['Classe', 'Objeto', 'Atributo', 'Instância']; 
const SIMBOLOS_NATUREZA = { Classe: '(C)', Objeto: '(O)', Atributo: '(A)', 'Instância': '(I)' }; 

function auditTags() {   
  const contagem = { positivo: 0, negativo: 0, ambos: 0, semTag: 0 };   
  const ambosPorNatureza = { semNatureza: [] };   
  NATUREZAS.forEach(nat => { ambosPorNatureza[nat] = []; });   
  nodes.forEach(nd => {     
    if (nd.tagCaminho === 'positivo') contagem.positivo++;     
    else if (nd.tagCaminho === 'negativo') contagem.negativo++;     
    else if (nd.tagCaminho === 'ambos') contagem.ambos++;     
    else contagem.semTag++;     
    if (nd.tagCaminho === 'ambos') {       
      const chave = nd.tagNatureza || 'semNatureza';       
      ambosPorNatureza[chave].push(nd.label);     
    }   
  });   
  const { positivo, negativo } = contagem;   
  const desequilibrio = (positivo + negativo) > 0     
    ? Math.abs(positivo - negativo) / (positivo + negativo)     
    : null;   
  return { contagem, desequilibrio, ambosPorNatureza }; 
}

function renderAuditPanel() {
  const el = document.getElementById('tag-audit-panel');
  if (!el) return;
  const { contagem, desequilibrio, ambosPorNatureza } = auditTags();
  const totalMarcados = contagem.positivo + contagem.negativo + contagem.ambos;
  const contadorEl = document.getElementById('tag-audit-count');
  if (contadorEl) contadorEl.textContent = totalMarcados ? ` · ${totalMarcados}` : '';
  if (!totalMarcados) {
    el.innerHTML = `<div class="audit-empty">nenhum nó com tag de caminho ainda (duplo clique num nó pra marcar)</div>`;     
    return;   
  }
  const desqStr = desequilibrio === null ? '-' : desequilibrio.toFixed(2);   
  const desqAlerta = desequilibrio !== null && desequilibrio > 0.4;   
  let html = `     
    <div class="audit-row"><span class="audit-dot" style="background:${COR_CAMINHO.positivo}"></span>positivo: <b>${contagem.positivo}</b></div>     
    <div class="audit-row"><span class="audit-dot" style="background:${COR_CAMINHO.negativo}"></span>negativo: <b>${contagem.negativo}</b></div>     
    <div class="audit-row"><span class="audit-dot" style="background:${COR_CAMINHO.ambos}"></span>ambos: <b>${contagem.ambos}</b></div>     
    <div class="audit-row audit-desq${desqAlerta ? ' audit-desq-alert' : ''}">       
      desequilíbrio pos/neg: <b>${desqStr}</b>${desqAlerta ? ' (possível viés)' : ''}     
    </div>`;   
  NATUREZAS.concat('semNatureza').forEach(nat => {     
    const lista = ambosPorNatureza[nat];     
    if (!lista.length) return;     
    const rotulo = nat === 'semNatureza' ? 'nós sem natureza definida' : `${nat.toLowerCase()}s`;     
    html += `<div class="audit-row audit-list">       
      <span>${rotulo} marcados "ambos" (revisar se é papel duplo real):</span>       
      <ul>${lista.map(l => `<li>${l}</li>`).join('')}</ul>     
    </div>`;   
  });   
  el.innerHTML = html; 
}

function buildGE() {   
  const result = [];   
  for (const gi of G) {     
    for (const ei of E) {       
      if (gi === ei) continue;       
      const key = [gi, ei].sort().join('|||');       
      if (seenPairs.has(key)) continue;       
      result.push([gi, ei]);       
      seenPairs.add(key);     
    }   
  }
  return result; 
}

function buildGEforContinue() {   
  seenPairs = new Set();   
  G = new Set(E);   
  return buildGE(); 
}

const REPULSION = 28000, SPRING_LEN = 220, SPRING_K = 0.04, DAMPING = 0.82, CENTER_K = 0.008; 
const GROUP_TARGET_Y = { teto: 0.10, piso: 0.90, relacionado: 0.50, meio: 0.50 }; 
const GROUP_Y_K = { teto: 0.06, piso: 0.06, relacionado: 0.04, meio: 0.035 }; 
const GROUP_X_K = { teto: 0.02, piso: 0.02, relacionado: 0.02, meio: 0.0 }; 
let simSteps = 0; 

function simulateStep() {
  // Nós escondidos (filtro visual, Alt+clique) ficam de fora da física
  // inteira — não empurram os visíveis, e ficam congelados na posição
  // onde estavam ao sumir.
  const visiveis = nodes.filter(nd => !nd.hidden);
  const n = visiveis.length;
  if (!n) return;
  visiveis.forEach(nd => { nd.fx = 0; nd.fy = 0; });
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = visiveis[i], b = visiveis[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 0.1;
      const force = REPULSION / (dist * dist);
      const fx = (dx / dist) * force, fy = (dy / dist) * force;
      a.fx -= fx; a.fy -= fy; b.fx += fx; b.fy += fy;
    }
  }
  edges.forEach(e => {
    const a = getNodeById(e.from), b = getNodeById(e.to);
    if (!a || !b) return;
    if (a.hidden || b.hidden) return;
    const dx = b.x - a.x, dy = b.y - a.y;
    const dist = Math.sqrt(dx * dx + dy * dy) || 0.1;
    const force = SPRING_K * (dist - SPRING_LEN);
    const fx = (dx / dist) * force, fy = (dy / dist) * force;
    a.fx += fx; a.fy += fy; b.fx -= fx; b.fy -= fy;
  });
  visiveis.forEach(nd => {
    const targetY = (GROUP_TARGET_Y[nd.group] ?? 0.5) * H;
    const yK = GROUP_Y_K[nd.group] ?? CENTER_K;
    nd.fy += (targetY - nd.y) * yK;
    const xK = GROUP_X_K[nd.group] ?? 0;
    nd.fx += (W / 2 - nd.x) * xK;
  });
  const meioNodes = visiveis.filter(nd => nd.group === 'meio');
  if (meioNodes.length > 1) {     
    const sorted = [...meioNodes].sort((a, b) => a.id - b.id);     
    const spacing = Math.min(140, (W * 0.6) / sorted.length);     
    const totalW = spacing * (sorted.length - 1);     
    sorted.forEach((nd, i) => {       
      const targetX = W / 2 - totalW / 2 + i * spacing;       
      nd.fx += (targetX - nd.x) * 0.025;     
    });   
  } else if (meioNodes.length === 1) {     
    meioNodes[0].fx += (W / 2 - meioNodes[0].x) * 0.025;   
  }
  visiveis.forEach(nd => {
    if (dragging && dragging.id === nd.id) return;
    if (nd.fixed) return;
    nd.vx = (nd.vx + nd.fx) * DAMPING;
    nd.vy = (nd.vy + nd.fy) * DAMPING;
    nd.x = Math.max(nd.w / 2 + 4, Math.min(W - nd.w / 2 - 4, nd.x + nd.vx));
    nd.y = Math.max(nd.h / 2 + 4, Math.min(H - nd.h / 2 - 4, nd.y + nd.vy));
  });
}

function startSim(steps = 300) {   
  simSteps = steps;   
  if (animFrame) return;   
  function loop() {     
    if (simSteps > 0 || dragging) {       
      simulateStep();       
      if (simSteps > 0) simSteps--;       
      nodes.forEach(nd => { if (nd.highlight) nd.pulse = (nd.pulse || 0) + 0.07; });       
      draw();       
      animFrame = requestAnimationFrame(loop);     
    } else {       
      draw();       
      animFrame = null;     
    }   
  }
  animFrame = requestAnimationFrame(loop); 
}

// Fora de draw() porque draw() roda a cada frame de animação — não usa
// nada do escopo de draw(), então não precisa ser recriada a cada chamada.
function roundRect(rx, ry, rw, rh, radii) {
  ctx.beginPath();
  if (ctx.roundRect) {
    ctx.roundRect(rx, ry, rw, rh, radii);
  } else {
    const r = Array.isArray(radii) ? radii : [radii, radii, radii, radii];
    ctx.moveTo(rx + r[0], ry);
    ctx.lineTo(rx + rw - r[1], ry);
    ctx.quadraticCurveTo(rx + rw, ry,      rx + rw,      ry + r[1]);
    ctx.lineTo(rx + rw,      ry + rh - r[2]);
    ctx.quadraticCurveTo(rx + rw, ry + rh, rx + rw - r[2], ry + rh);
    ctx.lineTo(rx + r[3],      ry + rh);
    ctx.quadraticCurveTo(rx,      ry + rh, rx,            ry + rh - r[3]);
    ctx.lineTo(rx,            ry + r[0]);
    ctx.quadraticCurveTo(rx,      ry,      rx + r[0],     ry);
  }
  ctx.closePath();
}

function draw() {
  clampNodesToCanvas();
  propagatePathTag();
  ctx.clearRect(0, 0, W, H);
  const cssVar = (name, fallback) =>
    getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
  const corPontosFundo  = cssVar('--canvas-dot', 'rgba(0,0,0,0.06)');
  const corArestaPadrao = cssVar('--edge-color-strong', 'rgba(0,0,0,0.55)');
  const corRotuloFundo  = cssVar('--surface', '#faf9f6');
  const corAccent       = cssVar('--accent', '#6d1fc2');
  ctx.fillStyle = corPontosFundo;
  for (let x = 30; x < W; x += 30)
    for (let y = 30; y < H; y += 30) {
      ctx.beginPath(); ctx.arc(x, y, 1, 0, Math.PI * 2); ctx.fill();
    }
  // Câmera: tudo dentro deste save()/restore() é desenhado em coordenadas
  // de mundo (node.x/node.y) — a grade de pontos acima e a mensagem de
  // "sem nós" abaixo ficam de fora de propósito, fixas na tela.
  ctx.save();
  ctx.translate(camX, camY);
  ctx.scale(camScale, camScale);
  const LABEL_FONT = '500 12px "Geist Mono", ui-monospace, monospace';
  ctx.font = LABEL_FONT;
  const NODE_R     = 5;
  const ACCENT_H   = 3;
  const LABEL_ZONE = 30;
  const BADGE_ZONE = 20;
  const BADGE_W    = 22;
  const BADGE_H    = 13;
  const BADGE_R    = 3;
  nodes.forEach(nd => {
    const textW = ctx.measureText(nd.label).width;
    nd.w = Math.max(textW + 28 + (nd.tagNatureza ? 18 : 0), 64);
    nd.hasBadges = nd.linkedToCeiling || nd.linkedToFloor;
    nd.h = LABEL_ZONE + (nd.hasBadges ? BADGE_ZONE : 0);
  });
  edges.forEach(e => {
    const a = getNodeById(e.from), b = getNodeById(e.to);
    if (!a || !b) return;
    if (a.hidden || b.hidden) return;
    ctx.save();
    const tagA = a.tagCaminho, tagB = b.tagCaminho;
    let edgeColor = corArestaPadrao;
    let edgeWidth = 2.4;
    if (tagA && tagB && tagA !== tagB) {       
      edgeColor = COR_CAMINHO.ambos;       
      edgeWidth = 3.2;     
    } else if (tagA || tagB) {       
      edgeColor = COR_CAMINHO[tagA || tagB];       
      edgeWidth = 3.2;     
    }     
    const dx = b.x - a.x, dy = b.y - a.y;     
    const dist = Math.sqrt(dx * dx + dy * dy) || 0.1;     
    const ux = dx / dist, uy = dy / dist;     
    const rx = (b.w || 64) / 2, ry = (b.h || 30) / 2;     
    const denom = Math.sqrt((ux * ux) / (rx * rx) + (uy * uy) / (ry * ry)) || 1;     
    const tipX = b.x - ux / denom, tipY = b.y - uy / denom;     
    ctx.strokeStyle = edgeColor;     
    ctx.lineWidth = edgeWidth;     
    ctx.beginPath();     
    ctx.moveTo(a.x, a.y);     
    ctx.lineTo(tipX, tipY);     
    ctx.stroke();     
    const ARROW_LEN = 9, ARROW_W = 6;     
    const backX = tipX - ux * ARROW_LEN, backY = tipY - uy * ARROW_LEN;     
    const perpX = -uy, perpY = ux;     
    ctx.beginPath();     
    ctx.moveTo(tipX, tipY);     
    ctx.lineTo(backX + perpX * ARROW_W / 2, backY + perpY * ARROW_W / 2);     
    ctx.lineTo(backX - perpX * ARROW_W / 2, backY - perpY * ARROW_W / 2);     
    ctx.closePath();     
    ctx.fillStyle = edgeColor;     
    ctx.fill();     
    const isSelectedEdge = e.showFOA;          
    if ((showEdgeLabels || isSelectedEdge) && e.tipo) {       
      const midX = (a.x + tipX) / 2, midY = (a.y + tipY) / 2;       
      ctx.save();       
      ctx.font = '700 11px "Geist Mono", ui-monospace, monospace';       
      const textW = ctx.measureText(e.tipo).width;       
      const padX = 5, padY = 3;       
      roundRect(midX - textW / 2 - padX, midY - 7.5 - padY, textW + padX * 2, 15 + padY * 2, 5);       
      ctx.fillStyle = corRotuloFundo;
      ctx.globalAlpha = 0.97;       
      ctx.fill();       
      ctx.globalAlpha = 1;       
      ctx.strokeStyle = edgeColor;       
      ctx.lineWidth = 2;       
      if (e.tipoManual) ctx.setLineDash([2, 2]);       
      ctx.stroke();       
      ctx.setLineDash([]);       
      ctx.fillStyle = edgeColor;       
      ctx.textAlign = 'center';       
      ctx.textBaseline = 'middle';       
      ctx.fillText(e.tipo, midX, midY);       
      ctx.restore();     
    }     
    ctx.restore();   
  });   
  nodes.forEach(nd => {
    if (nd.hidden) return;
    const c   = GROUP_COLORS[nd.group] || GROUP_COLORS.meio;
    const isSel = selected && selected.id === nd.id;
    const nx  = nd.x - nd.w / 2;
    const ny  = nd.y - nd.h / 2;
    const nw  = nd.w;
    const nh  = nd.h;
    if (nd.highlight) {       
      const pulse = Math.sin(nd.pulse || 0);       
      const ring  = 5 + 3 * pulse;       
      ctx.save();       
      roundRect(nx - ring, ny - ring, nw + ring * 2, nh + ring * 2, NODE_R + ring);       
      ctx.strokeStyle = c.stroke;       
      ctx.lineWidth   = 2;       
      ctx.globalAlpha = 0.18 + 0.12 * pulse;       
      ctx.stroke();       
      ctx.restore();     
    }          
    if (ctrlSelectedNodes.includes(nd)) {
      ctx.save();
      roundRect(nx - 4, ny - 4, nw + 8, nh + 8, NODE_R + 4);
      ctx.strokeStyle = corAccent;
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }
    const ordemCaminho = pathSelectedNodes.indexOf(nd);
    if (ordemCaminho > -1) {
      ctx.save();
      roundRect(nx - 4, ny - 4, nw + 8, nh + 8, NODE_R + 4);
      ctx.strokeStyle = corAccent;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
      ctx.save();
      ctx.font = '700 9px "Geist Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = corAccent;
      ctx.fillText(String(ordemCaminho + 1), nd.x, ny - 8);
      ctx.restore();
    }
    ctx.save();     
    ctx.shadowColor   = isSel ? c.stroke : 'rgba(0,0,0,0.15)';     
    ctx.shadowBlur    = isSel ? 18 : 7;     
    ctx.shadowOffsetX = 0;     
    ctx.shadowOffsetY = isSel ? 0 : 3;     
    roundRect(nx, ny, nw, nh, NODE_R);     
    ctx.fillStyle = c.fill;     
    ctx.fill();     
    ctx.restore();     
    ctx.save();     
    roundRect(nx, ny, nw, nh, NODE_R);     
    const corBordaTag = COR_CAMINHO[nd.tagCaminho];     
    ctx.strokeStyle = corBordaTag || c.stroke;     
    ctx.lineWidth   = corBordaTag ? 3 : (isSel ? 2.2 : 1.3);     
    ctx.stroke();     
    ctx.restore();     
    ctx.save();     
    roundRect(nx, ny, nw, ACCENT_H, [NODE_R, NODE_R, 0, 0]);     
    ctx.fillStyle = c.stroke;     
    ctx.fill();     
    ctx.restore();     
    if (nd.hasBadges) {       
      ctx.save();       
      ctx.strokeStyle = c.stroke;       
      ctx.globalAlpha = 0.18;       
      ctx.lineWidth   = 1;       
      ctx.beginPath();       
      ctx.moveTo(nx + 6, ny + LABEL_ZONE);       
      ctx.lineTo(nx + nw - 6, ny + LABEL_ZONE);       
      ctx.stroke();       
      ctx.restore();     
    }     
    ctx.save();     
    ctx.font         = LABEL_FONT;     
    ctx.textAlign    = 'center';     
    ctx.textBaseline = 'middle';     
    ctx.fillStyle    = c.text;     
    ctx.fillText(nd.label, nd.x, ny + ACCENT_H + (LABEL_ZONE - ACCENT_H) / 2);     
    ctx.restore();     
    if (nd.hasBadges) {       
      const badges = [];       
      if (nd.linkedToCeiling) badges.push({ label: 'C', stroke: '#d4450c', fill: '#fdeee8', text: '#b03308' });       
      if (nd.linkedToFloor)   badges.push({ label: 'F', stroke: '#1d5bbf', fill: '#e8effe', text: '#0e3275' });       
      const gap        = 5;       
      const totalBadge = badges.length * BADGE_W + (badges.length - 1) * gap;       
      let bx           = nd.x - totalBadge / 2;       
      const by         = ny + LABEL_ZONE + BADGE_ZONE / 2;       
      badges.forEach(b => {         
        ctx.save();         
        roundRect(bx, by - BADGE_H / 2, BADGE_W, BADGE_H, BADGE_R);         
        ctx.fillStyle   = b.fill;         
        ctx.fill();         
        ctx.strokeStyle = b.stroke;         
        ctx.lineWidth   = 1;         
        ctx.stroke();         
        ctx.font         = '600 8px "Geist Mono", ui-monospace, monospace';         
        ctx.textAlign    = 'center';         
        ctx.textBaseline = 'middle';         
        ctx.fillStyle    = b.text;         
        ctx.fillText(b.label, bx + BADGE_W / 2, by);         
        ctx.restore();         
        bx += BADGE_W + gap;       
      });     
    }     
    if (nd.tagNatureza) {       
      ctx.save();       
      ctx.font = '600 10px "Geist Mono", ui-monospace, monospace';       
      ctx.textAlign = 'center';       
      ctx.textBaseline = 'middle';       
      ctx.fillStyle = c.stroke;       
      const simbolo = SIMBOLOS_NATUREZA[nd.tagNatureza] || '';       
      ctx.fillText(simbolo, nx + nw - 10, ny + 10);       
      ctx.restore();
    }
    if (nd.atributos && nd.atributos.length) {
      ctx.save();
      ctx.font = '600 9px "Geist Mono", ui-monospace, monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = c.stroke;
      ctx.fillText(`≡${nd.atributos.length}`, nx + nw - 5, ny + nh - 4);
      ctx.restore();
    }
  });
  ctx.restore(); // fecha o save() da câmera — daqui pra baixo é tela, não mundo
  if (!nodes.length) {
    ctx.save();
    ctx.font = '14px sans-serif';
    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--text-muted').trim() || 'rgba(0,0,0,0.18)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Preencha os grupos acima para começar', W / 2, H / 2);
    ctx.restore();
  }
}

function parseList(str) {   
  return str.split(',').map(s => s.trim()).filter(Boolean); 
}

document.getElementById('start-btn').addEventListener('click', () => {   
  const tetos = parseList(el.inputTeto.value);   
  const pisos = parseList(el.inputPiso.value);   
  const rels = parseList(el.inputRel.value);
  if (!tetos.length || !pisos.length) {     
    ['input-teto', 'input-piso'].forEach(id => {       
      const el = document.getElementById(id);       
      if (!parseList(el.value).length) {         
        el.style.borderColor = '#E24B4A';         
        setTimeout(() => el.style.borderColor = '', 1200);       
      }     
    });     
    return;   
  }
  nodes = []; edges = []; selected = null; nextId = 0;
  E = new Set(); G = new Set(); tempG = new Set();
  Reg.reiniciar();
  seenPairs = new Set(); pairIdx = 0; round = 1; finished = false;
  if (animFrame) { cancelAnimationFrame(animFrame); animFrame = null; }
  atualizarBotaoEscondidos();
  ctrlSelectedNodes = [];   
  tetos.forEach(l => {     
    const n = createNode(l, 'teto');     
    n.linkedToCeiling = true;     
    E.add(l); G.add(l);   
  });   
  pisos.forEach(l => {     
    const n = createNode(l, 'piso');     
    n.linkedToFloor = true;     
    E.add(l); G.add(l);   
  });   
  rels.forEach((l, i) => {     
    const n = createNode(l, 'relacionado');     
    n.relIdx = i;     
    E.add(l); G.add(l);   
  });   
  nodes.forEach(nd => {     
    const targetY = (GROUP_TARGET_Y[nd.group] ?? 0.5) * H;     
    nd.x = W / 2 + (Math.random() - 0.5) * W * 0.5;     
    nd.y = targetY + (Math.random() - 0.5) * 40;     
    nd.vx = 0; nd.vy = 0;   
  });   
  GE = buildGE();   
  pairIdx = 0;   
  Reg.iniciarRodada(round, E.size);
  el.phase1Panel.style.display = 'none';   
  el.phase2Panel.style.display = 'block';   
  updatePairUI();   
  startSim(400); 
});

function pathToString(startId, endId) {   
  if (startId === endId) return getNodeById(startId)?.label ?? '';
  const visited = new Set([startId]);   
  const queue = [[startId, [startId]]];   
  while (queue.length) {     
    const [cur, path] = queue.shift();     
    const neighbors = edges       
      .filter(e => e.from === cur || e.to === cur)       
      .map(e => e.from === cur ? e.to : e.from);     
    for (const nb of neighbors) {       
      if (nb === endId) {         
        return [...path, nb].map(id => getNodeById(id)?.label ?? '?').join('   ');
      }       
      if (!visited.has(nb)) { visited.add(nb); queue.push([nb, [...path, nb]]); }     
    }   
  }
  return null; 
}

let _aiCurrentPair = null; 
let _aiLastMeio = null; 
let _conv = null;               // convenções lidas da última resposta (null = sem resposta exibida)
let _aiRelacaoManual = false;
let _trocasPar = [];            // trocas (prompt/resposta) do par atual
let kContexto = 0;              // últimos K pares enviados como contexto
let autoEnvio = false;

// Fase 1: todas as trocas com a IA; vão como contexto nos prompts dos pares.
let conversaInicial = [];
// Natureza escolhida para o meio do par atual: 'Classe' | 'Objeto' | null.
let naturezaEscolhida = null;

// Chave de comparação para detectar conceito repetido: minúsculas, sem
// acento, sem pontuação e com um plural simples cortado ("prontuários" =
// "prontuário"). É uma aproximação: não pega sinônimos.
function normalizarTermo(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim().split(' ')
    .map(w => (w.length > 3 && w.endsWith('s')) ? w.slice(0, -1) : w)
    .join(' ');
}
function conceitoExistente(label) {
  const k = normalizarTermo(label);
  if (!k) return null;
  return nodes.find(nd => normalizarTermo(nd.label) === k) || null;
}
function normalizarNatureza(s) {
  if (/^classe/i.test(s || '')) return 'Classe';
  if (/^objeto/i.test(s || '')) return 'Objeto';
  return null;
}
function renderNaturezaEscolha() {
  el.naturezaEscolha?.querySelectorAll('button[data-natureza]').forEach(b =>
    b.setAttribute('aria-checked', String(b.dataset.natureza === naturezaEscolhida)));
}
function resetarCartaoMeio() {
  naturezaEscolhida = null;
  renderNaturezaEscolha();
  el.tipoAofEscolha.value = '';
  el.tipoAofDestino.value = '';
  el.tipoForcadoAviso.hidden = true;
  el.relacaoManualBox.style.display = 'none';
  el.iaSugestao.replaceChildren();
  el.repeticaoAcoes.style.display = 'none';
}
function mostrarAcoesRepeticao(label) {
  const b = document.getElementById('reaproveitar-btn');
  if (!b || !el.repeticaoAcoes) return;
  b.textContent = `Reaproveitar "${label}"`;
  b.dataset.label = label;
  el.repeticaoAcoes.style.display = 'flex';
}

function preencherTipos(sel) {
  [['', 'sem tipo'], ...TIPOS_AOF.map(x => [x, x])].forEach(([v, rotulo]) => sel.add(new Option(rotulo, v)));
  return sel;
}

const TIPOS_AOF = ['é-um', 'é-parte-de', 'é-composto-por', 'é-uma-variação-de', 'é-um-atributo-de', 'é-um-componente-de', 'é-um-elemento-de', 'é-caracterizado-por'];

function showAIIdle() {   
  _setAIState('idle');   
  el.aiHint.style.display = 'none'; 
}

function showAILoading() {   
  _setAIState('loading');
  _conv = null;
  el.aiHint.style.display = 'none'; 
}

function showAIError() {   
  _setAIState('error');   
  _conv = null;
  el.aiHint.style.display = 'none'; 
}


// Resposta da IA: markdown simples (tabela, título, lista, **negrito**, *itálico*, <br>)
// desenhado em elementos; cada palavra continua clicável.
function palavrasClicaveis(pai, texto, raiz) {
  texto.split(/(\s+)/).forEach(token => {
    if (!token) return;
    const m = /^\s+$/.test(token) ? null : token.match(/^([^\p{L}\p{N}]*)([\p{L}\p{N}][\p{L}\p{N}-]*)?([^\p{L}\p{N}]*)$/u);
    if (!m || !m[2]) { pai.appendChild(document.createTextNode(token)); return; }
    const [, pre, word, pos] = m;
    if (pre) pai.appendChild(document.createTextNode(pre));
    const span = document.createElement('span');
    span.className = 'ai-word';
    span.textContent = word;
    const idx = raiz._palavras.length;
    raiz._palavras.push(word);
    span.addEventListener('click', () => toggleAIWord(raiz, idx, span));
    pai.appendChild(span);
    if (pos) pai.appendChild(document.createTextNode(pos));
  });
}

function inlineMd(pai, texto, raiz) {
  texto.split(/(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|<br\s*\/?>)/i).forEach(parte => {
    if (!parte) return;
    if (/^<br/i.test(parte)) { pai.appendChild(document.createElement('br')); return; }
    const negrito = parte.match(/^\*\*(.+)\*\*$/), italico = parte.match(/^\*(.+)\*$/);
    const alvo = negrito ? pai.appendChild(document.createElement('strong'))
      : italico ? pai.appendChild(document.createElement('em')) : pai;
    palavrasClicaveis(alvo, negrito ? negrito[1] : italico ? italico[1] : parte, raiz);
  });
}

const celulasMd = linha => linha.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());

// Desenha `text` em `container`; clicar em palavras chama aoSelecionar(textoSelecionado, container).
function renderClickableJustificativa(text, container = document.getElementById('ai-result-text'), aoSelecionar = escolherMeio) {
  container.replaceChildren();
  Object.assign(container, { _palavras: [], _selecao: new Set(), _aoSelecionar: aoSelecionar });
  const linhas = text.split('\n');
  const novo = (tag, pai = container) => pai.appendChild(document.createElement(tag));
  for (let n = 0; n < linhas.length; n++) {
    const l = linhas[n].trim();
    if (!l) continue;
    if (l.startsWith('|')) {
      const bloco = [];
      while (n < linhas.length && linhas[n].trim().startsWith('|')) bloco.push(linhas[n++].trim());
      n--;
      const sep = bloco.findIndex(b => /^\|?[\s:|-]+\|?$/.test(b) && b.includes('-'));
      const tabela = novo('table');
      bloco.forEach((b, k) => {
        if (k === sep) return;
        const tr = novo('tr', tabela);
        celulasMd(b).forEach(c => inlineMd(novo(sep > 0 && k < sep ? 'th' : 'td', tr), c, container));
      });
    } else if (/^(#{1,6})\s+/.test(l)) {
      inlineMd(novo('h4'), l.replace(/^#{1,6}\s+/, ''), container);
    } else if (/^([-*•]|\d+[.)])\s+/.test(l)) {
      const ordenada = /^\d/.test(l);
      const lista = novo(ordenada ? 'ol' : 'ul');
      while (n < linhas.length && /^([-*•]|\d+[.)])\s+/.test(linhas[n].trim())) {
        inlineMd(novo('li', lista), linhas[n++].trim().replace(/^([-*•]|\d+[.)])\s+/, ''), container);
      }
      n--;
    } else {
      inlineMd(novo('p'), l, container);
    }
  }
}

function toggleAIWord(raiz, idx, span) {
  const sel = raiz._selecao;
  sel.has(idx) ? sel.delete(idx) : sel.add(idx);
  span.classList.toggle('selected', sel.has(idx));
  raiz._aoSelecionar([...sel].sort((a, b) => a - b).map(i => raiz._palavras[i]).join(' '), raiz);
}

function limparSelecao(raiz) {
  raiz._selecao.clear();
  raiz.querySelectorAll('.ai-word.selected').forEach(sp => sp.classList.remove('selected'));
}

// ── Fase 1: conversa inicial com a IA e chips de teto / piso / relacionados ──
let _selecaoFase1 = null;   // { texto, raiz } da última seleção numa resposta

function renderConversa() {
  el.conversaLista.replaceChildren();
  conversaInicial.forEach(m => {
    const div = document.createElement('div');
    div.className = 'msg ' + m.role;
    if (m.role === 'user') div.textContent = m.content;
    else renderClickableJustificativa(m.content, div, selecionarFase1);
    el.conversaLista.appendChild(div);
  });
  el.promptInicial.placeholder = conversaInicial.length
    ? 'Continuar a conversa (ex.: agora me dê termos mais específicos)'
    : 'Descreva a área e peça o contexto do domínio. Ex.: saúde materno-infantil; "natal" é o período do parto, não o feriado.';
  selecionarFase1('');
}

async function enviarConversa() {
  const texto = el.promptInicial.value.trim();
  if (!texto) return;
  const sessao = sessionId;
  el.enviarInicialBtn.disabled = true;
  el.conversaErro.hidden = true;
  const resposta = await Conversa.enviar([...conversaInicial, { role: 'user', content: texto }]);
  if (sessionId !== sessao) return;
  el.enviarInicialBtn.disabled = false;
  if (resposta === null) { el.conversaErro.hidden = false; return; }
  conversaInicial.push({ role: 'user', content: texto }, { role: 'assistant', content: resposta });
  el.promptInicial.value = '';
  renderConversa();
}

function selecionarFase1(texto, raiz) {
  if (_selecaoFase1 && _selecaoFase1.raiz !== raiz) limparSelecao(_selecaoFase1.raiz);
  _selecaoFase1 = texto ? { texto, raiz } : null;
  el.selecaoTexto.textContent = texto || 'clique nas palavras da resposta';
  el.selecaoAcoes.classList.toggle('vazia', !texto);
}

const GRUPOS = [['teto', 'inputTeto'], ['piso', 'inputPiso'], ['rel', 'inputRel']];

function setTermos(input, lista) {
  input.value = lista.join(', ');
  renderChips();
}

function addTermo(input, termo) {
  const lista = parseList(input.value);
  if (!lista.some(t => normalizarTermo(t) === normalizarTermo(termo))) lista.push(termo);
  setTermos(input, lista);
}

function renderChips() {
  GRUPOS.forEach(([g, campo], gi) => {
    const input = el[campo], box = document.getElementById('chips-' + g);
    const [proxGrupo, proxCampo] = GRUPOS[(gi + 1) % GRUPOS.length];
    box.replaceChildren();
    parseList(input.value).forEach((termo, i) => {
      const chip = document.createElement('span');
      chip.className = 'chip ' + g;
      chip.textContent = termo;
      const acao = (rotulo, titulo, fn) => {
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = rotulo; b.title = titulo;
        b.addEventListener('click', fn);
        chip.appendChild(b);
      };
      const semEste = () => parseList(input.value).filter((_, k) => k !== i);
      acao('⇄', 'mover para ' + proxGrupo, () => { setTermos(input, semEste()); addTermo(el[proxCampo], termo); });
      acao('×', 'remover', () => setTermos(input, semEste()));
      box.appendChild(chip);
    });
  });
}

el.enviarInicialBtn.addEventListener('click', enviarConversa);
el.promptInicial.addEventListener('keydown', e => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); enviarConversa(); }
});
el.selecaoAcoes.querySelectorAll('button[data-grupo]').forEach(b => b.addEventListener('click', () => {
  if (!_selecaoFase1) return;
  addTermo(el[GRUPOS.find(([g]) => g === b.dataset.grupo)[1]], _selecaoFase1.texto);
  limparSelecao(_selecaoFase1.raiz);
  selecionarFase1('');
}));
GRUPOS.forEach(([, campo]) => el[campo].addEventListener('input', renderChips));

function nosDoPar() {
  const [a, b] = GE[pairIdx] || [];
  const nA = nodes.find(n => n.label === a), nB = nodes.find(n => n.label === b);
  return nA && nB ? orientarPar(nA, nB) : null;
}

// Trocas de pares já decididos (contexto opcional dos próximos prompts).
function turnosAnteriores() {
  const atual = GE[pairIdx] && Reg.doPar(round, ...GE[pairIdx]);
  return Reg.todas().filter(d => d.ia && d !== atual)
    .map(d => ({ promptEnviado: d.ia.promptEnviado, resposta: d.ia.resposta }));
}

async function enviarPar() {
  const prompt = el.promptPar.value.trim();
  if (!prompt || !_aiCurrentPair) return;
  const sessao = sessionId, par = _aiCurrentPair;
  showAILoading();
  el.enviarBtn.disabled = true;
  const texto = await Conversa.enviar(Conversa.montarMensagens({
    conversaInicial, turnosAnteriores: turnosAnteriores(), promptAtual: prompt, K: kContexto,
  }));
  if (finished || sessionId !== sessao || par !== _aiCurrentPair) return;
  el.enviarBtn.disabled = false;
  if (texto === null) { showAIError(); return; }
  _trocasPar.push({ promptEnviado: prompt, resposta: texto });
  showAIResult(texto);
}

function escolherMeio(texto) {
  el.inputMeio.value = texto;
  avisarRepeticao();
  avisarTipoForcado();
}

// Avisa (sem bloquear) quando o meio digitado já existe no grafo com outra grafia.
function avisarRepeticao() {
  const dup = parseList(el.inputMeio.value).map(l => [l, conceitoExistente(l)]).find(([l, n]) => n && n.label !== l)?.[1];
  el.repeticaoAcoes.style.display = dup ? 'flex' : 'none';
  if (dup) mostrarAcoesRepeticao(dup.label);
  el.aiHint.textContent = dup
    ? `"${dup.label}" já está no grafo. Reaproveite o nó ou digite outro conceito.`
    : 'Clique nas palavras do texto (ou na sugestão da IA) para montar o conceito do meio.';
  el.aiHint.style.display = dup || _conv ? 'block' : 'none';
}

// Mostra no cartão quando a regra Classe/Objeto ⇒ é-um vai gravar um tipo diferente do escolhido.
function avisarTipoForcado() {
  const par = nosDoPar();
  const label = parseList(el.inputMeio.value)[0];
  const meio = { tagNatureza: findNode(label)?.tagNatureza || naturezaEscolhida };
  const linhas = !par || !label ? [] : [
    [tipoRelacaoPorNatureza(par[0], meio), el.tipoAofEscolha.value, `${par[0].label} → ${label}`],
    [tipoRelacaoPorNatureza(meio, par[1]), el.tipoAofDestino.value, `${label} → ${par[1].label}`],
  ].filter(([forcado, escolhido]) => forcado && forcado !== escolhido)
    .map(([forcado, escolhido, rotulo]) => `${rotulo}: será "${forcado}" (regra Classe/Objeto)${escolhido ? `, não "${escolhido}"` : ''}`);
  el.tipoForcadoAviso.textContent = linhas.join(' · ');
  el.tipoForcadoAviso.hidden = !linhas.length;
}

function showAIResult(texto) {
  _setAIState('result');
  _conv = Conversa.lerConvencoes(texto);
  _aiLastMeio = _conv.meioSugerido;
  _aiRelacaoManual = _conv.indicouRelacao === null;
  el.relacaoManualBox.style.display = _aiRelacaoManual ? 'flex' : 'none';
  el.relacaoManual.value = '';
  _aiLastHasRelation = _conv.indicouRelacao;
  renderClickableJustificativa(texto);
  const badge = document.getElementById('ai-relation-badge');
  badge.textContent = _conv.indicouRelacao === null ? '' : _conv.indicouRelacao ? 'Relação encontrada' : 'Sem relação';
  badge.className = _conv.indicouRelacao === null ? '' : _conv.indicouRelacao ? 'found' : 'not-found';
  el.iaSugestao.replaceChildren();
  if (_conv.meioSugerido) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip-sugestao';
    chip.textContent = `IA sugeriu: ${_conv.meioSugerido}`;
    chip.addEventListener('click', () => escolherMeio(_conv.meioSugerido));
    el.iaSugestao.appendChild(chip);
  }
  el.enviarBtn.textContent = 'Reenviar';
  avisarRepeticao();
}

function _setAIState(state) {   
  ['idle', 'loading', 'result', 'error'].forEach(s => {     
    const bloco = document.getElementById(`ai-${s}`);     
    if (bloco) bloco.style.display = s === state ? (state === 'result' ? 'block' : 'flex') : 'none';   
  }); 
}

async function updatePairUI() {   
  if (finished) return;   
  renderHistorico();
  nodes.forEach(n => { n.highlight = false; n.pulse = 0; });   
  if (pairIdx >= GE.length) {     
    recalcularMarcas();     
    renderAuditPanel();     
    G = new Set(tempG);     
    tempG = new Set();     
    el.pairPrompt.style.opacity = '0.4';     
    el.promptCard.style.display = 'none';
    el.inputMeio.disabled = true;     
    el.confirmBtn.disabled = true;     
    el.skipBtn.disabled = true;     
    el.alreadyConnectedMsg.style.display = 'none';     
    el.pairCounter.textContent = 'Rodada ' + round + ' concluída!';
    if (el.meioDetalhes) el.meioDetalhes.style.display = 'none';
    if (el.repeticaoAcoes) el.repeticaoAcoes.style.display = 'none';     
    el.progressBar.style.width = '100%';     
    showAIIdle();     
    const complete = isGraphComplete();     
    if (complete) {       
      el.doneMsg.style.display = 'none';       
      el.completeMsg.style.display = 'block';     
    } else if (G.size > 0) {       
      GE = buildGE();       
      document.getElementById('round-num').textContent = round;       
      el.doneMsg.style.display = GE.length ? 'flex' : 'none';       
      el.completeMsg.style.display = GE.length ? 'none' : 'block';       
      if (!GE.length) GE = buildGEforContinue();     
    } else {       
      GE = buildGEforContinue();       
      el.doneMsg.style.display = 'none';       
      el.completeMsg.style.display = 'block';     
    }     
    startSim(60);     
    return;   
  }
  const [labelA, labelB] = GE[pairIdx];   
  _aiCurrentPair = [labelA, labelB];   
  document.getElementById('node-a-label').textContent = labelA;   
  document.getElementById('node-b-label').textContent = labelB;   
  el.pairCounter.textContent = `Par ${pairIdx + 1} de ${GE.length} (Rodada ${round})`;
  if (el.meioDetalhes) el.meioDetalhes.style.display = '';   
  el.progressBar.style.width = `${(pairIdx / GE.length) * 100}%`;   
  el.inputMeio.value = '';   
  el.inputMeio.disabled = false;
  el.confirmBtn.disabled = false;
  el.skipBtn.disabled = false;
  el.promptCard.style.display = '';
  el.doneMsg.style.display = 'none';   
  el.completeMsg.style.display = 'none';   
  el.finishedMsg.style.display = 'none';   
  el.pairPrompt.style.opacity = '1';   
  const na = nodes.find(n => n.label === labelA);   
  const nb = nodes.find(n => n.label === labelB);   
  const pathStr = (na && nb) ? pathToString(na.id, nb.id) : null;   
  const msgEl = el.alreadyConnectedMsg;   
  const pathEl = document.getElementById('already-connected-path');   
  const inputEl = el.inputMeio;   
  if (pathStr) {     
    msgEl.style.display = 'flex';     
    pathEl.textContent = pathStr;     
    inputEl.placeholder = 'Mais nós do meio ou Pular';      
    inputEl.classList.add('is-extra');   
  } else {     
    msgEl.style.display = 'none';     
    inputEl.placeholder = 'Palavras extraídas do texto da IA';     
    inputEl.classList.remove('is-extra');   
  }
  if (na) na.highlight = true;   
  if (nb) nb.highlight = true;   
  startSim(200);   
  _aiLastHasRelation = null;
  _aiLastMeio = null;
  _aiRelacaoManual = false;
  _conv = null;
  _trocasPar = [];
  resetarCartaoMeio();
  const par = nosDoPar();
  el.tipoOrigemLabel.textContent = par ? `${par[0].label} → meio` : 'origem → meio';
  el.tipoDestinoLabel.textContent = par ? `meio → ${par[1].label}` : 'meio → destino';
  el.promptPar.value = Conversa.preencherTemplate(_aiCurrentPair);
  el.enviarBtn.textContent = 'Enviar';
  el.enviarBtn.disabled = false;
  showAIIdle();
  if (autoEnvio && !Reg.doPar(round, ...GE[pairIdx])) enviarPar();
}

// Teto/origem primeiro: a ordem do par pode ser invertida conforme as marcas.
function orientarPar(nA, nB) {
  const inverte = !(nA.linkedToCeiling && nB.linkedToFloor) &&
    ((nB.linkedToCeiling && nA.linkedToFloor) || (nB.linkedToCeiling && !nA.linkedToCeiling) || (nA.linkedToFloor && !nB.linkedToFloor));
  return inverte ? [nB, nA] : [nA, nB];
}

function dadosIA() {
  if (!_trocasPar.length) return null;
  const ult = _trocasPar[_trocasPar.length - 1];
  return {
    promptEnviado: ult.promptEnviado, resposta: ult.resposta, trocas: [..._trocasPar],
    indicouRelacao: _aiLastHasRelation, indicouRelacaoManual: _aiRelacaoManual, meioSugerido: _aiLastMeio,
  };
}

function registrarDecisao(status, meios = []) {
  const par = nosDoPar();
  if (!par) return;
  const existente = Reg.doPar(round, ...GE[pairIdx]);
  const ia = dadosIA() ?? existente?.ia ?? null;
  const dados = {
    rodada: round, par: [...GE[pairIdx]], status, gi: par[0].id, ei: par[1].id, meios, ia,
    modificado: !!ia?.meioSugerido && meios.map(m => m.label).join(', ').toLowerCase() !== ia.meioSugerido.toLowerCase(),
  };
  if (existente) Reg.editar(existente.id, dados);
  else Reg.registrar(dados);
}

function confirmPair() {
  if (finished) return;
  const labels = parseList(el.inputMeio.value);
  if (!labels.length || !nosDoPar()) { pularPar(); return; }
  const tipoOrigem = el.tipoAofEscolha.value || null;
  const tipoDestino = el.tipoAofDestino.value || null;
  registrarDecisao('aceito', labels.map(label => ({ label, tipoOrigem, tipoDestino, natureza: naturezaEscolhida })));
  advancePair();
}

// Pular um par já decidido (ao voltar a ele) só segue adiante; não desfaz a decisão.
function pularPar() {
  if (finished) return;
  if (!Reg.doPar(round, ...GE[pairIdx])) registrarDecisao('pulado');
  advancePair();
}

function advancePair() {
  if (finished) return;
  pairIdx++;
  while (pairIdx < GE.length && Reg.doPar(round, ...GE[pairIdx])) pairIdx++;
  updatePairUI();
  startSim(300);
}

// Reabre o cartão do par com o prompt e a resposta salvos (não chama a API).
function voltarPara(d) {
  const idx = GE.findIndex(p => d.par.every(l => p.includes(l)));
  if (finished || idx < 0) return;
  pairIdx = idx;
  updatePairUI();
  if (d.ia) {
    el.promptPar.value = d.ia.promptEnviado;
    _trocasPar = [...d.ia.trocas];
    showAIResult(d.ia.resposta);
    _aiLastHasRelation = d.ia.indicouRelacao;
    _aiRelacaoManual = d.ia.indicouRelacaoManual;
    _aiLastMeio = d.ia.meioSugerido;
    el.relacaoManualBox.style.display = _aiRelacaoManual ? 'flex' : 'none';
    el.relacaoManual.value = { true: 'sim', false: 'nao' }[d.ia.indicouRelacao] ?? '';
  }
  const m = d.meios[0];
  el.inputMeio.value = d.meios.map(x => x.label).join(', ');
  if (m) {
    naturezaEscolhida = m.natureza;
    renderNaturezaEscolha();
    el.tipoAofEscolha.value = m.tipoOrigem || '';
    el.tipoAofDestino.value = m.tipoDestino || '';
  }
  avisarRepeticao();
  avisarTipoForcado();
}

// ── Histórico (fase 2): decisões, mais recentes primeiro ──
function renderHistorico() {
  el.historicoLista.replaceChildren();
  const legado = Reg.legado();
  const antigos = legado ? legado.paresAceitos : 0;
  el.historicoAviso.hidden = !finished && !antigos;
  el.historicoAviso.textContent = [
    finished && 'Sessão encerrada: a poda é irreversível, então o histórico é somente leitura.',
    antigos && antigos + ' par(es) aceito(s) em sessão importada sem histórico: não editáveis.',
  ].filter(Boolean).join(' ');
  [...Reg.todas()].reverse().forEach(d => {
    const linha = document.createElement('div');
    linha.className = 'hist-item';
    const topo = document.createElement('div');
    topo.className = 'hist-topo';
    const texto = document.createElement('span');
    texto.className = 'hist-texto';
    texto.textContent = d.par[0] + ' ↔ ' + d.par[1] + ' → ' + (d.meios.map(m => m.label).join(', ') || '—');
    const chip = document.createElement('span');
    chip.className = 'hist-status ' + d.status;
    chip.textContent = d.status + ' · r' + d.rodada;
    topo.append(texto, chip);
    linha.appendChild(topo);
    if (!finished) {
      const acoes = document.createElement('div');
      acoes.className = 'hist-acoes';
      const botao = (rotulo, fn) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn-ghost';
        b.textContent = rotulo;
        b.addEventListener('click', fn);
        acoes.appendChild(b);
      };
      botao('Editar', () => abrirEditorDecisao(d, linha));
      if (GE.some(p => d.par.every(l => p.includes(l))) && d.rodada === round) botao('Voltar aqui', () => voltarPara(d));
      linha.appendChild(acoes);
    }
    el.historicoLista.appendChild(linha);
  });
}

function selectDeNos(idAtual) {
  const sel = document.createElement('select');
  nodes.forEach(n => sel.add(new Option(n.label, n.id)));
  sel.value = idAtual;
  return sel;
}

function abrirEditorDecisao(d, linha) {
  if (linha.querySelector('.hist-form')) { renderHistorico(); return; }
  const form = document.createElement('div');
  form.className = 'hist-form';
  const campo = (rotulo, ctrl) => {
    const l = document.createElement('label');
    l.append(rotulo, ctrl);
    form.appendChild(l);
    return ctrl;
  };
  const m0 = d.meios[0] || {};
  const inMeios = campo('meio(s), separados por vírgula', Object.assign(document.createElement('input'), { type: 'text', value: d.meios.map(m => m.label).join(', ') }));
  const selNat = campo('natureza do meio', document.createElement('select'));
  ['', 'Classe', 'Objeto'].forEach(v => selNat.add(new Option(v || '—', v)));
  selNat.value = m0.natureza || '';
  const selDe = campo('De', selectDeNos(d.gi));
  const selPara = campo('Para', selectDeNos(d.ei));
  const selOrigem = campo('tipo De → meio', preencherTipos(document.createElement('select')));
  const selDestino = campo('tipo meio → Para', preencherTipos(document.createElement('select')));
  selOrigem.value = m0.tipoOrigem || '';
  selDestino.value = m0.tipoDestino || '';
  const aviso = document.createElement('div');
  const ler = () => ({ gi: Number(selDe.value), ei: Number(selPara.value), labels: parseList(inMeios.value) });
  const validar = () => {
    const { gi, ei, labels } = ler();
    const extremos = [getNodeById(gi)?.label, getNodeById(ei)?.label].map(normalizarTermo);
    let r = {};
    if (!labels.length) r = { erro: 'Informe ao menos um meio.' };
    else if (gi === ei) r = { erro: 'De e Para precisam ser nós diferentes.' };
    else if (labels.some(l => extremos.includes(normalizarTermo(l)))) r = { erro: 'O meio não pode ser igual a De ou Para.' };
    else {
      const dele = new Set(nodes.filter(x => x.por?.size === 1 && x.por.has(d.id)).map(x => x.id));
      const perdidos = nosPerdidos(arestasHipoteticas(d.id, gi, ei, labels), dele);
      if (perdidos.length) r = { aviso: 'Ficam sem caminho a teto ou piso: ' + perdidos.map(x => x.label).join(', ') + '.' };
    }
    aviso.textContent = r.erro || r.aviso || '';
    aviso.className = 'hist-aviso' + (r.erro ? ' erro' : '');
    return !r.erro;
  };
  form.addEventListener('input', validar);
  form.addEventListener('change', validar);
  form.appendChild(aviso);
  const acoes = document.createElement('div');
  acoes.className = 'hist-acoes';
  const salvar = document.createElement('button');
  salvar.type = 'button';
  salvar.className = 'btn-primary';
  salvar.textContent = 'Salvar';
  salvar.addEventListener('click', () => {
    if (!validar()) return;
    const { gi, ei, labels } = ler();
    Reg.editar(d.id, {
      status: 'aceito', gi, ei,
      meios: labels.map(label => ({ label, tipoOrigem: selOrigem.value || null, tipoDestino: selDestino.value || null, natureza: selNat.value || null })),
      modificado: !!d.ia?.meioSugerido && labels.join(', ').toLowerCase() !== d.ia.meioSugerido.toLowerCase(),
    });
    renderAuditPanel();
    renderHistorico();
    startSim(300);
  });
  const cancelar = document.createElement('button');
  cancelar.type = 'button';
  cancelar.className = 'btn-ghost';
  cancelar.textContent = 'Cancelar';
  cancelar.addEventListener('click', renderHistorico);
  acoes.append(salvar, cancelar);
  form.appendChild(acoes);
  linha.appendChild(form);
  validar();
}

function encerrar() {
  if (finished) return;
  if (confirm('Encerrar apaga (poda) os nós sem caminho a teto e piso e não dá para desfazer. O histórico fica somente leitura. Continuar?')) finishLoop();
}

function _avancarRodada({ rebuildGE = false } = {}) {
  if (finished) return;
  round++;
  if (rebuildGE) GE = buildGEforContinue();
  pairIdx = 0;
  Reg.iniciarRodada(round, E.size);
  el.doneMsg.style.display = 'none';
  el.completeMsg.style.display = 'none';
  el.pairPrompt.style.opacity = '1';
  el.inputMeio.disabled = false;
  el.confirmBtn.disabled = false;
  el.skipBtn.disabled = false;
  el.stopBtn.disabled = false;
  updatePairUI();
  startSim(300);
}

function startNextRound() {
  _avancarRodada({ rebuildGE: false });
}

function continueLoop() {
  _avancarRodada({ rebuildGE: true });
}

function finishLoop() {
  if (el.meioDetalhes) el.meioDetalhes.style.display = 'none';
  if (el.repeticaoAcoes) el.repeticaoAcoes.style.display = 'none';   
  executePoda();      
  finished = true;   
  nodes.forEach(n => { n.highlight = false; n.pulse = 0; });   
  el.pairPrompt.style.opacity = '0.4';   
  el.promptCard.style.display = 'none';
  el.inputMeio.disabled = true;   
  el.confirmBtn.disabled = true;   
  el.skipBtn.disabled = true;   
  el.stopBtn.disabled = true;   
  el.doneMsg.style.display = 'none';   
  el.completeMsg.style.display = 'none';   
  el.alreadyConnectedMsg.style.display = 'none';   
  el.finishedMsg.style.display = 'flex';   
  renderHistorico();
  startSim(60); 
}

(function () {   
  const html = document.documentElement;   
  const btn = document.getElementById('theme-toggle');   
  const icon = document.getElementById('theme-icon');   
  const saved = localStorage.getItem('sphere-theme');   
  if (saved) html.setAttribute('data-theme', saved);   
  function sync() {     
    const dark = html.getAttribute('data-theme') === 'dark';     
    icon.textContent = dark ? '🌙' : '☀️';   
  }
  sync();   
  btn.addEventListener('click', () => {     
    const next = html.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';     
    html.setAttribute('data-theme', next);     
    localStorage.setItem('sphere-theme', next);     
    sync();     
    draw();   
  }); 
})(); 

el.confirmBtn.addEventListener('click', confirmPair); 
el.skipBtn.addEventListener('click', pularPar); 
el.stopBtn.addEventListener('click', encerrar); 
document.getElementById('finish-btn').addEventListener('click', encerrar); 
document.getElementById('next-round-btn').addEventListener('click', startNextRound); 
document.getElementById('continue-btn').addEventListener('click', continueLoop); 
document.getElementById('ai-retry-btn').addEventListener('click', enviarPar);
el.enviarBtn.addEventListener('click', enviarPar);

// ── Cartão do par: natureza e tipo AOF escolhidos na hora ──
[el.tipoAofEscolha, el.tipoAofDestino].forEach(sel => {
  preencherTipos(sel);
  sel.addEventListener('change', avisarTipoForcado);
  sel.addEventListener('keydown', e => {
    if (e.key === 'Enter')  { e.preventDefault(); confirmPair(); }
    if (e.key === 'Escape') { e.preventDefault(); pularPar(); }
  });
});
el.inputMeio.addEventListener('input', () => { avisarRepeticao(); avisarTipoForcado(); });
el.relacaoManual.addEventListener('change', () => {
  _aiLastHasRelation = { sim: true, nao: false }[el.relacaoManual.value] ?? null;
});
el.cfgK.addEventListener('change', () => { kContexto = Math.max(0, parseInt(el.cfgK.value, 10) || 0); el.cfgK.value = kContexto; });
el.cfgAuto.addEventListener('change', () => { autoEnvio = el.cfgAuto.checked; });
el.naturezaEscolha?.querySelectorAll('button[data-natureza]').forEach(btn => {
  btn.addEventListener('click', () => {
    naturezaEscolhida = naturezaEscolhida === btn.dataset.natureza ? null : btn.dataset.natureza;
    renderNaturezaEscolha();
    avisarTipoForcado();
  });
});
document.getElementById('reaproveitar-btn')?.addEventListener('click', e => {
  escolherMeio(e.currentTarget.dataset.label || '');
  el.inputMeio.focus();
});
document.getElementById('digitar-outro-btn')?.addEventListener('click', () => {
  escolherMeio('');
  el.inputMeio.focus();
});

// ── Ajuda do canvas: botão "?" abre/fecha o cartão de atalhos ──
(function () {
  const btn = document.getElementById('ajuda-btn');
  const card = document.getElementById('ajuda-card');
  if (!btn || !card) return;
  const fechar = () => { card.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
  btn.addEventListener('click', () => {
    const abrir = card.hidden;
    card.hidden = !abrir;
    btn.setAttribute('aria-expanded', String(abrir));
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !card.hidden) fechar(); });
  document.addEventListener('mousedown', e => {
    if (!card.hidden && !card.contains(e.target) && e.target !== btn) fechar();
  });
})();

el.inputMeio.addEventListener('keydown', e => {   
  if (e.key === 'Enter') confirmPair();   
  if (e.key === 'Escape') pularPar(); 
});

function resetAll() {   
  sessionId++;   
  nodes = []; edges = []; selected = null; nextId = 0;   
  E = new Set(); G = new Set(); tempG = new Set();   
  GE = []; seenPairs = new Set(); pairIdx = 0; round = 1; finished = false;   
  ctrlSelectedNodes = [];  
  _aiLastHasRelation = null;
  _trocasPar = [];
  Reg.reiniciar();
  if (animFrame) { cancelAnimationFrame(animFrame); animFrame = null; }   
  el.phase1Panel.style.display = 'block';   
  el.phase2Panel.style.display = 'none';   
  el.finishedMsg.style.display = 'none';   
  el.completeMsg.style.display = 'none';   
  el.doneMsg.style.display = 'none';   
  el.stopBtn.disabled = false;   
  el.inputTeto.value = '';   
  el.inputPiso.value = '';   
  el.inputRel.value = '';
  conversaInicial = [];
  renderConversa();
  renderChips();
  renderAuditPanel();
  renderHistorico();
  atualizarBotaoEscondidos();
  draw();
}

document.getElementById('reset-btn').addEventListener('click', resetAll);
document.getElementById('reset-btn2').addEventListener('click', resetAll);

// ── Painel de "mais opções" (legenda, auditoria, ponte com Python, métricas) ──
(function () {
  const btn = document.getElementById('more-options-btn');
  const overlay = document.getElementById('more-options-overlay');
  const panel = document.getElementById('more-options-panel');
  const closeBtn = document.getElementById('more-options-close');
  if (!btn || !overlay || !panel) return;

  function abrir() {
    overlay.classList.add('open');
    btn.setAttribute('aria-expanded', 'true');
  }
  function fechar() {
    overlay.classList.remove('open');
    btn.setAttribute('aria-expanded', 'false');
  }

  btn.addEventListener('click', () => {
    overlay.classList.contains('open') ? fechar() : abrir();
  });
  closeBtn?.addEventListener('click', fechar);
  overlay.addEventListener('mousedown', e => {
    if (!panel.contains(e.target)) fechar();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && overlay.classList.contains('open')) fechar();
  });
})();

(function () {
  const sections = [
    { id: 'legend', toggleId: 'legend-toggle', storageKey: 'sphere-legend-collapsed' },     
    { id: 'tag-audit', toggleId: 'tag-audit-toggle', storageKey: 'sphere-tag-audit-collapsed' },     
    { id: 'export-section', toggleId: 'export-toggle', storageKey: 'sphere-export-collapsed' },
    { id: 'metrics-hint-section', toggleId: 'metrics-hint-toggle', storageKey: 'sphere-metrics-hint-collapsed' },
    { id: 'export-hint-section', toggleId: 'export-hint-toggle', storageKey: 'sphere-export-hint-collapsed' },
    { id: 'import-hint-section', toggleId: 'import-hint-toggle', storageKey: 'sphere-import-hint-collapsed' },
  ];
  sections.forEach(({ id, toggleId, storageKey }) => {     
    const section = document.getElementById(id);     
    const toggleBtn = document.getElementById(toggleId);     
    if (!section || !toggleBtn) return;
    // Recolhida por padrão (só fica aberta se o usuário já expandiu antes).
    const collapsed = localStorage.getItem(storageKey) !== '0';
    if (collapsed) {
      section.classList.add('collapsed');       
      toggleBtn.setAttribute('aria-expanded', 'false');     
    }     
    toggleBtn.addEventListener('click', () => {       
      const nowCollapsed = section.classList.toggle('collapsed');       
      toggleBtn.setAttribute('aria-expanded', nowCollapsed ? 'false' : 'true');       
      localStorage.setItem(storageKey, nowCollapsed ? '1' : '0');     
    });   
  }); 
})(); 

(function () {
  const btn = document.getElementById('toggle-edge-labels-btn');
  // O ícone fica fixo (🏷️, definido no HTML) — só o estado visual (opacidade,
  // via aria-pressed no CSS) e o title mudam. Antes o texto "Mostrar"/"Ocultar"
  // substituía o ícone e estourava a largura fixa do círculo do botão.
  function applyState() {
    if (btn) btn.setAttribute('aria-pressed', showEdgeLabels ? 'true' : 'false');
    if (btn) btn.title = showEdgeLabels
      ? 'Ocultar rótulos das relações'
      : 'Mostrar rótulos das relações';
  }
  function toggleEdgeLabels() {     
    showEdgeLabels = !showEdgeLabels;     
    localStorage.setItem('sphere-show-edge-labels', showEdgeLabels ? '1' : '0');     
    applyState();     
    draw();   
  }
  applyState();
  btn?.addEventListener('click', toggleEdgeLabels);
})();

document.getElementById('reset-view-btn')?.addEventListener('click', () => {
  camX = 0;
  camY = 0;
  camScale = 1;
  draw();
});

document.getElementById('show-hidden-btn')?.addEventListener('click', mostrarTodosOsNos);
document.getElementById('path-status-clear')?.addEventListener('click', limparSelecaoCaminho);
document.getElementById('path-include-connectors-btn')?.addEventListener('click', incluirNosQueLigam);

function buildSessionExport() {
  return {     
    sphereM: {       
      version: 1,
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      templateVersao: Conversa.TEMPLATE_VERSAO,
      K: kContexto,
      modelo: Conversa.MODELO,
      temperatura: Conversa.TEMPERATURA,
      conversaInicial,
      round,       
      finished,       
      domain: {         
        ceiling: nodes.filter(n => n.group === 'teto').map(n => n.label),         
        floor: nodes.filter(n => n.group === 'piso').map(n => n.label),         
        relevant: nodes.filter(n => n.group === 'relacionado').map(n => n.label),       
      },       
      nodes: nodes.map(n => ({         
        id: n.id,         
        label: n.label,         
        group: n.group,         
        tagNatureza: n.tagNatureza || null,         
        tagCaminho: n.tagCaminho || null,
        atributos: normalizarAtributos(n.atributos),       
      })),       
      edges: edges.map(e => ({ from: e.from, to: e.to, tipoAof: e.tipo || null })),  
      paresAvaliados: [...seenPairs],
      ...Reg.contadores(),
      legado: Reg.legado(),
      decisoes: Reg.serializar(),   
    },   
  }; 
}

function exportSessionJSON() {   
  const payload = buildSessionExport();   
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });   
  const url = URL.createObjectURL(blob);   
  const a = document.createElement('a');   
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');   
  a.href = url;   
  a.download = `sphere-m-sessao-${stamp}.json`;   
  document.body.appendChild(a);   
  a.click();   
  a.remove();   
  URL.revokeObjectURL(url); 
}

document.getElementById('export-json-btn').addEventListener('click', exportSessionJSON);

// ── Métricas — chama o servidor Python local (server.py), sem recalcular nada aqui ──

const METRICS_API_URL = 'http://localhost:5001/metricas';

function formatarMetrica(v) {
  return (v === null || v === undefined) ? 'n/a' : v;
}

function renderMetricsPanel(m) {
  const linhas = [
    ['Estado da esfera', m.esfera_fechada ? 'FECHADA' : 'aberta'],
    ['Nós na esfera', m.total_elementos],
    ['Iterações', m.num_iteracoes],
    ['Raio', formatarMetrica(m.raio)],
    ['Densidade', m.densidade],
    ['Produtividade', formatarMetrica(m.produtividade)],
    ['Cobertura global', m.cobertura_global],
    ['Precisão da IA', formatarMetrica(m.alpha_ia)],
    ['Riqueza do domínio', formatarMetrica(m.alpha_dominio)],
    ['Lacuna da IA', formatarMetrica(m.lacuna_ia)],
    ['Intervenção humana', formatarMetrica(m.tau_hitl)],
    ['Autonomia da IA', formatarMetrica(m.tau_ia)],
    ['Delta', formatarMetrica(m.delta)],
  ];
  el.metricsPanel.innerHTML = linhas
    .map(([label, valor]) => `<div class="audit-row"><span>${label}</span><b>${valor}</b></div>`)
    .join('');
}

function renderMetricsError(mensagem) {
  el.metricsPanel.innerHTML = `<div class="metrics-error">${mensagem}</div>`;
}

async function calcularMetricas() {
  el.metricsBtn.disabled = true;
  el.metricsPanel.innerHTML = `<div class="audit-empty">calculando…</div>`;
  const payload = buildSessionExport();
  try {
    const resp = await fetch(METRICS_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await resp.json();
    if (!resp.ok) {
      renderMetricsError(data.erro || 'Erro ao calcular as métricas.');
      return;
    }
    renderMetricsPanel(data);
  } catch (err) {
    renderMetricsError(
      'Não consegui falar com o servidor de métricas — ele está rodando? ' +
      '(<code>python "Python code/server.py"</code>, porta 5001)'
    );
  } finally {
    el.metricsBtn.disabled = false;
  }
}

el.metricsBtn.addEventListener('click', calcularMetricas);

// ── Importação de sessão (JSON) — drag-and-drop no canvas ou botão ──

function resetImportState() {
  nodes = []; edges = []; selected = null; dragging = null; nextId = 0;
  ctrlSelectedNodes = [];
  E = new Set(); G = new Set(); tempG = new Set(); GE = []; seenPairs = new Set();
  Reg.reiniciar();
  // Zera os contadores de IA/HITL usados pelas métricas — sem isso, uma
  // sessão importada herdaria valores de qualquer sessão anterior aberta
  // nesta aba, em vez de refletir só o que está no arquivo importado.
  if (animFrame) { cancelAnimationFrame(animFrame); animFrame = null; }
  sessionId++;
  atualizarBotaoEscondidos();
}

function importSessionFromObject(raw) {
  const data = (raw && raw.sphereM) ? raw.sphereM : raw;   
  if (!data || !Array.isArray(data.nodes)) {     
    alert('JSON inválido: não encontrei "nodes" no formato esperado (sphereM.nodes).');     
    return false;   
  }
  
  resetImportState();
  // Sessões antigas tinham um campo "contexto": vira a primeira mensagem da conversa.
  conversaInicial = Array.isArray(data.conversaInicial) ? data.conversaInicial
    : (typeof data.contexto === 'string' && data.contexto) ? [{ role: 'user', content: data.contexto }] : [];
  renderConversa();
  
  const idMap = new Map();   
  data.nodes.forEach(n => {     
    const group = ['teto', 'piso', 'relacionado', 'meio'].includes(n.group) ? n.group : 'relacionado';     
    const node = createNode(String(n.label ?? ''), group);     
    node.tagNatureza = n.tagNatureza || null;
    node.atributos = normalizarAtributos(n.atributos);     
    const tagCaminho = n.tagCaminho || null;     
    node.tagCaminho = tagCaminho;     
    // Só tratamos positivo/negativo como "semente manual" — "ambos" é sempre
    // recalculado por propagação (mesma regra usada durante a sessão original).     
    node.tagCaminhoManual = tagCaminho === 'positivo' || tagCaminho === 'negativo';     
    if (n.id !== undefined) idMap.set(n.id, node);   
  });   
  
  (data.edges || []).forEach(e => {     
    const a = idMap.get(e.from);     
    const b = idMap.get(e.to);     
    if (!a || !b) return;     
    const tipo = e.tipoAof || null;     
    edges.push({ from: a.id, to: b.id, tipo, tipoManual: !!tipo, showFOA: false });   
  });   
  
  nodes.forEach(nd => {     
    if (nd.group === 'teto') nd.linkedToCeiling = true;     
    if (nd.group === 'piso') nd.linkedToFloor = true;     
    if (nd.group !== 'meio') { E.add(nd.label); G.add(nd.label); }     
    const targetY = (GROUP_TARGET_Y[nd.group] ?? 0.5) * H;     
    nd.x = W / 2 + (Math.random() - 0.5) * W * 0.5;     
    nd.y = targetY + (Math.random() - 0.5) * 40;     
    nd.vx = 0; nd.vy = 0;   
  });   
  recalcularMarcas();   
  
  // Marca como "já perguntados" os pares que já chegaram a uma conexão via nó
  // do meio (teto -> meio -> piso), pra não repetir esses pares se a rodada continuar.
  // Obs.: pares que foram "pulados" sem gerar conexão não ficam no .json, então
  // não tem como recuperar esse histórico — só o que virou aresta.   
  nodes.filter(nd => nd.group === 'meio').forEach(meio => {
    const gis = edges.filter(e => e.to === meio.id).map(e => getNodeById(e.from)?.label).filter(Boolean);
    const eis = edges.filter(e => e.from === meio.id).map(e => getNodeById(e.to)?.label).filter(Boolean);
    gis.forEach(gi => eis.forEach(ei => {
      if (gi === ei) return;
      seenPairs.add([gi, ei].sort().join('|||'));
    }));
  });

  // Restaura do próprio arquivo os pares avaliados de verdade (inclui pares
  // pulados/rejeitados, que a heurística acima não enxerga) e os contadores
  // de IA/HITL — sem isso, as métricas calculadas depois do import misturam
  // dados reais do arquivo com o que sobrou de uma sessão anterior no navegador.
  if (Array.isArray(data.paresAvaliados)) {
    data.paresAvaliados.forEach(p => seenPairs.add(p));
  }
  // Com decisões, o histórico é editável; sem elas (arquivo antigo) os contadores viram "legado".
  Reg.carregar(Array.isArray(data.decisoes)
    ? { lista: data.decisoes, legadoDe: data.legado || null, novoId: id => idMap.get(id)?.id ?? id }
    : {
      legadoDe: {
        paresAceitos: Number(data.paresAceitos) || 0,
        paresAceitosModificados: Number(data.paresAceitosModificados) || 0,
        paresIaSim: Number(data.paresIaSim) || 0,
        paresIaSimAceitos: Number(data.paresIaSimAceitos) || 0,
        historicoPorRodada: Array.isArray(data.historicoPorRodada) ? data.historicoPorRodada : [],
      },
    });

  round = Number(data.round) > 0 ? Number(data.round) : 1;   
  finished = !!data.finished;   
  
  const domain = data.domain || {};   
  el.inputTeto.value = (domain.ceiling || nodes.filter(n => n.group === 'teto').map(n => n.label)).join(', ');   
  el.inputPiso.value = (domain.floor || nodes.filter(n => n.group === 'piso').map(n => n.label)).join(', ');   
  el.inputRel.value = (domain.relevant || nodes.filter(n => n.group === 'relacionado').map(n => n.label)).join(', ');   
  renderChips();
  
  el.phase1Panel.style.display = 'none';   
  el.phase2Panel.style.display = 'block';   
  el.stopBtn.disabled = false;   
  
  if (finished) {     
    nodes.forEach(n => { n.highlight = false; n.pulse = 0; });     
    el.pairPrompt.style.opacity = '0.4';     
    el.inputMeio.disabled = true;     
    el.confirmBtn.disabled = true;     
    el.skipBtn.disabled = true;     
    el.stopBtn.disabled = true;     
    el.doneMsg.style.display = 'none';     
    el.completeMsg.style.display = 'none';     
    el.alreadyConnectedMsg.style.display = 'none';     
    el.finishedMsg.style.display = 'flex';   
  } else {
    el.finishedMsg.style.display = 'none';
    GE = buildGE();
    pairIdx = 0;
    Reg.iniciarRodada(round, E.size);
    updatePairUI();
  }
  
  renderAuditPanel();   
  renderHistorico();
  startSim(400);   
  return true; 
}

function parseAndImportFile(file) {   
  if (!file) return;   
  const reader = new FileReader();   
  reader.onload = () => {     
    let data;     
    try {       
      data = JSON.parse(reader.result);     
    } catch (err) {       
      alert('Não consegui ler esse arquivo como JSON.');       
      return;     
    }     
    importSessionFromObject(data);   
  };   
  reader.onerror = () => alert('Falha ao ler o arquivo.');   
  reader.readAsText(file); 
}

document.getElementById('import-json-btn').addEventListener('click', () => {   
  el.importJsonInput.click(); 
}); 
el.importJsonInput.addEventListener('change', (e) => {   
  const file = e.target.files && e.target.files[0];   
  parseAndImportFile(file);   
  e.target.value = ''; 
});

(function () {   
  const wrap = document.getElementById('canvas-wrap');   
  if (!wrap) return;   
  let dragCounter = 0;   
  wrap.addEventListener('dragover', (e) => {     
    e.preventDefault();     
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';   
  });   
  wrap.addEventListener('dragenter', (e) => {     
    e.preventDefault();     
    dragCounter++;     
    wrap.classList.add('dropzone-active');   
  });   
  wrap.addEventListener('dragleave', () => {     
    dragCounter = Math.max(0, dragCounter - 1);     
    if (dragCounter === 0) wrap.classList.remove('dropzone-active');   
  });   
  wrap.addEventListener('drop', (e) => {     
    e.preventDefault();     
    dragCounter = 0;     
    wrap.classList.remove('dropzone-active');     
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];     
    parseAndImportFile(file);   
  }); 
})();

// Mouse (Nova lógica do Ctrl + Click)
function nodeAt(x, y, includeHidden) {
  return nodes.slice().reverse().find(nd => {
    if (nd.hidden && !includeHidden) return false;
    const hw = (nd.w || 64) / 2;
    const hh = (nd.h || 30) / 2;
    return Math.abs(x - nd.x) <= hw && Math.abs(y - nd.y) <= hh;
  });
}

function clientToCanvas(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) * (W / rect.width),
    y: (e.clientY - rect.top) * (H / rect.height),
  };
}

function getPos(e) {
  const { x, y } = clientToCanvas(e);
  return screenToWorld(x, y);
}

// Zoom com o scroll do mouse, ancorado no cursor: o ponto de mundo sob o
// cursor fica parado na tela, o resto escala ao redor dele.
const ZOOM_MIN = 0.2, ZOOM_MAX = 3;

canvas.addEventListener('wheel', e => {
  e.preventDefault();
  const { x: canvasX, y: canvasY } = clientToCanvas(e);
  const worldSobCursor = screenToWorld(canvasX, canvasY);
  const fator = Math.exp(-e.deltaY * 0.001);
  camScale = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, camScale * fator));
  camX = canvasX - worldSobCursor.x * camScale;
  camY = canvasY - worldSobCursor.y * camScale;
  draw();
}, { passive: false });

// Espaço + arrastar também faz pan (além do botão do meio) — cobre quem
// não tem botão do meio disponível (ex: trackpad). Não ativa se o foco
// estiver num campo de texto, pra não atrapalhar quem está digitando.
document.addEventListener('keydown', e => {
  if (e.code !== 'Space' || spacePressed) return;
  const tag = document.activeElement.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  spacePressed = true;
  e.preventDefault();
  if (!isPanning) canvas.style.cursor = 'grab';
});

document.addEventListener('keyup', e => {
  if (e.code !== 'Space') return;
  spacePressed = false;
  if (!isPanning) canvas.style.cursor = 'default';
});

function startPan(e) {
  isPanning = true;
  panStart = { x: e.clientX, y: e.clientY };
  camStart = { x: camX, y: camY };
  canvas.style.cursor = 'grabbing';
}

canvas.addEventListener('mousedown', e => {
  if (e.button === 1 || (e.button === 0 && spacePressed)) {
    e.preventDefault();
    startPan(e);
    return;
  }
  const p = getPos(e), node = nodeAt(p.x, p.y);
  if (e.altKey) {
    // Nó escondido não é desenhado, então o clique também precisa
    // considerar nós escondidos aqui — sem isso não dá pra reexibir um só.
    const alvo = node || nodeAt(p.x, p.y, true);
    if (alvo) {
      if (alvo.hidden) reexibirNo(alvo);
      else esconderNo(alvo);
    }
    return;
  }
  if (e.shiftKey) {
    // Depois do 1º nó, a seleção já escondeu tudo que não está nela —
    // inclusive o próximo nó que o usuário ainda quer escolher. Por isso,
    // aqui (e só aqui) a busca também considera nós escondidos: sem isso,
    // seria impossível selecionar um nó que não estivesse visível.
    const alvo = node || nodeAt(p.x, p.y, true);
    if (alvo) {
      const idxCaminho = pathSelectedNodes.indexOf(alvo);
      if (idxCaminho > -1) {
        // Clicar de novo num nó já escolhido "rebobina" a seleção até ele —
        // dá pra corrigir sem precisar limpar tudo e recomeçar.
        pathSelectedNodes.splice(idxCaminho);
      } else {
        pathSelectedNodes.push(alvo);
      }
      atualizarStatusCaminho();
      aplicarSelecaoDireta();
    }
    return;
  }
  selected = node || null;
  if (node) {
    if (e.ctrlKey || e.metaKey) {
      // Se clicou no nó segurando Ctrl
      const idx = ctrlSelectedNodes.indexOf(node);       
      if (idx > -1) {         
        // Se já estava selecionado, desmarca
        ctrlSelectedNodes.splice(idx, 1);       
      } else {         
        // Marca o nó
        ctrlSelectedNodes.push(node);       
      }              
      // Se tiver dois nós selecionados com o Ctrl
      if (ctrlSelectedNodes.length === 2) {         
        const n1 = ctrlSelectedNodes[0];         
        const n2 = ctrlSelectedNodes[1];                  
        // Acha a aresta que liga esses dois nós
        const edge = edges.find(ed =>           
          (ed.from === n1.id && ed.to === n2.id) ||           
          (ed.from === n2.id && ed.to === n1.id)         
        );                  
        if (edge) {           
          // Inverte a visualização da legenda dessa aresta
          edge.showFOA = !edge.showFOA;         
        }                  
        // Limpa a seleção para poder selecionar a próxima aresta
        ctrlSelectedNodes = [];       
      }     
    } else {       
      // Clique normal (sem Ctrl)
      ctrlSelectedNodes = [];        
      dragging = node;       
      dragOff = { x: p.x - node.x, y: p.y - node.y };       
      canvas.style.cursor = 'grabbing';     
    }     
    startSim();   
  } else {     
    // Clique num espaço vazio
    ctrlSelectedNodes = [];     
    if (!(e.ctrlKey || e.metaKey)) {       
      // Se não segurou o Ctrl, limpa todas as arestas
      edges.forEach(ed => ed.showFOA = false);     
    }   
  }
  draw(); 
});

canvas.addEventListener('mousemove', e => {
  if (isPanning) {
    const delta = clientDeltaToCanvasDelta(e.clientX - panStart.x, e.clientY - panStart.y);
    camX = camStart.x + delta.x;
    camY = camStart.y + delta.y;
    draw();
    return;
  }
  const p = getPos(e);
  if (dragging) {
    dragging.x = Math.max(dragging.w / 2 + 4, Math.min(W - dragging.w / 2 - 4, p.x - dragOff.x));
    dragging.y = Math.max(dragging.h / 2 + 4, Math.min(H - dragging.h / 2 - 4, p.y - dragOff.y));
  } else {
    const hoveredNode = nodeAt(p.x, p.y);
    if (hoveredNode) canvas.style.cursor = 'grab';
    else canvas.style.cursor = edgeAt(p.x, p.y) ? 'pointer' : (spacePressed ? 'grab' : 'default');
  }
});

canvas.addEventListener('mouseup', () => {
  if (isPanning) {
    isPanning = false;
    canvas.style.cursor = spacePressed ? 'grab' : 'default';
    return;
  }
  if (dragging) {
    dragging.vx = 0; dragging.vy = 0;
    dragging.fixed = true;
  }
  dragging = null;
  canvas.style.cursor = 'default';
  startSim();
});

canvas.addEventListener('mouseleave', () => {
  dragging = null;
  if (isPanning) {
    isPanning = false;
    canvas.style.cursor = spacePressed ? 'grab' : 'default';
  }
});

// Edição inline de nós (duplo clique)
let editingNode = null; 
let nodeEditInput = null; 
let nodeTagPanel = null; 
const COR_CAMINHO = {   
  positivo: '#0a8f3c',   
  negativo: '#c1121f',   
  ambos: '#6a2ca5', 
};

function distToSegment(px, py, ax, ay, bx, by) {   
  const dx = bx - ax, dy = by - ay;   
  const lenSq = dx * dx + dy * dy;   
  let t = lenSq ? ((px - ax) * dx + (py - ay) * dy) / lenSq : 0;   
  t = Math.max(0, Math.min(1, t));   
  const cx = ax + t * dx, cy = ay + t * dy;   
  return Math.hypot(px - cx, py - cy); 
}

function edgeAt(x, y) {   
  const THRESH = 10;   
  let best = null, bestDist = THRESH;   
  edges.forEach(e => {
    const a = getNodeById(e.from), b = getNodeById(e.to);
    if (!a || !b) return;
    if (a.hidden || b.hidden) return;
    const d = distToSegment(x, y, a.x, a.y, b.x, b.y);
    if (d < bestDist) { bestDist = d; best = e; }
  });
  return best; 
}

let editingEdge = null; 
let edgeAofSelect = null; 
let edgeTagPanel = null; 

// Helpers reaproveitados pelos painéis flutuantes de edição (aresta e nó).
function criarPainelFlutuante(left, top, width) {
  const panel = document.createElement('div');
  panel.style.position = 'fixed';
  panel.style.left = left + 'px';
  panel.style.top  = top + 'px';
  panel.style.zIndex = '9999';
  panel.style.boxShadow = '0 4px 14px rgba(0,0,0,0.18)';
  panel.style.display = 'flex';
  panel.style.flexDirection = 'column';
  panel.style.gap = '6px';
  panel.style.padding = '8px';
  panel.style.width = width + 'px';
  panel.style.border = '1px solid var(--border2, #ccc7ba)';
  panel.style.borderRadius = 'var(--radius-sm, 8px)';
  panel.style.background = 'var(--surface, #faf9f6)';
  return panel;
}

// Depois que um painel flutuante entra no DOM, garante que ele caiba na
// janela. Se passar da borda de baixo, abre ACIMA do ponto `topoAcima`
// (ex: o topo do nó editado); se não couber nem assim, encosta na borda.
// Chamar de novo sempre que o painel crescer (ex: nova linha de atributo).
function manterPainelNaTela(panel, topoAcima) {
  const margem = 8;
  const r = panel.getBoundingClientRect();
  let top = r.top, left = r.left;
  if (r.bottom > window.innerHeight - margem) {
    top = (topoAcima !== undefined && topoAcima - r.height >= margem)
      ? topoAcima - r.height
      : window.innerHeight - margem - r.height;
  }
  if (r.right > window.innerWidth - margem) left = window.innerWidth - margem - r.width;
  panel.style.top  = Math.max(margem, top) + 'px';
  panel.style.left = Math.max(margem, left) + 'px';
}

function criarBotoesOkCancelar(onOk, onCancel) {
  const btnRow = document.createElement('div');
  btnRow.style.display = 'flex';
  btnRow.style.gap = '6px';
  const okBtn = document.createElement('button');
  okBtn.type = 'button';
  okBtn.textContent = 'OK';
  okBtn.style.cssText = `
    flex: 1; font: 600 11px "Geist Mono", ui-monospace, monospace;
    padding: 5px 6px; border-radius: 6px; border: none; cursor: pointer;
    background: var(--accent, #6d1fc2); color: #fff;
  `;
  okBtn.addEventListener('click', onOk);
  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.textContent = 'Cancelar';
  cancelBtn.style.cssText = `
    flex: 1; font: 500 11px "Geist Mono", ui-monospace, monospace;
    padding: 5px 6px; border-radius: 6px; cursor: pointer;
    border: 1px solid var(--border2, #ccc7ba);
    background: var(--surface2, #f3f1ec); color: var(--text-2, #4a463e);
  `;
  cancelBtn.addEventListener('click', onCancel);
  btnRow.appendChild(okBtn);
  btnRow.appendChild(cancelBtn);
  return btnRow;
}

function registrarFechamentoAoClicarFora(estaAtivo, obterElementos, onFechar) {
  const handler = ev => {
    if (!estaAtivo()) return;
    if (obterElementos().some(el => el?.contains(ev.target))) return;
    onFechar();
  };
  document.addEventListener('mousedown', handler, true);
  return () => document.removeEventListener('mousedown', handler, true);
}

function startEdgeEdit(edge, pos) {
  if (editingNode) commitNodeEdit();
  if (editingEdge) commitEdgeEdit(true);
  editingEdge = edge;
  const rect = canvas.getBoundingClientRect();
  const posTela = worldToScreen(pos.x, pos.y);
  edgeTagPanel = criarPainelFlutuante(
    rect.left + posTela.x * (rect.width / W) - 100,
    rect.top + posTela.y * (rect.height / H) - 10,
    230
  );
  edgeTagPanel.classList.add('fp');
  const novo = (tag, classe) => edgeTagPanel.appendChild(Object.assign(document.createElement(tag), { className: classe }));
  novo('div', 'fp-titulo').textContent = 'Editar ligação';
  const selDe = novo('select', 'fp-campo');
  const selPara = novo('select', 'fp-campo');
  [[selDe, edge.from, 'De'], [selPara, edge.to, 'Para']].forEach(([sel, id, rotulo]) => {
    nodes.forEach(n => sel.add(new Option(rotulo + ': ' + n.label, n.id)));
    sel.value = id;
  });
  const selTipo = novo('select', 'fp-campo');
  selTipo.title = 'Tipo de relação (AOF)';
  TIPOS_AOF.forEach(tipo => selTipo.add(new Option(tipo, tipo)));
  const inputManual = novo('input', 'fp-campo');
  inputManual.type = 'text';
  inputManual.placeholder = 'Ou digite outro FOA';
  if (TIPOS_AOF.includes(edge.tipo)) selTipo.value = edge.tipo;
  else { selTipo.value = ''; inputManual.value = edge.tipo || ''; }
  selTipo.addEventListener('change', () => { if (selTipo.value !== '') inputManual.value = ''; });
  inputManual.addEventListener('input', () => { if (inputManual.value.trim() !== '') selTipo.value = ''; });
  const aviso = novo('div', 'fp-aviso');
  const validar = () => {
    const r = validarLigacao(edge, Number(selDe.value), Number(selPara.value));
    aviso.textContent = r.erro || r.aviso || '';
    aviso.classList.toggle('erro', !!r.erro);
    return r;
  };
  selDe.addEventListener('change', validar);
  selPara.addEventListener('change', validar);
  edgeTagPanel.append(criarBotoesOkCancelar(() => commitEdgeEdit(), () => cancelEdgeEdit()));
  document.body.appendChild(edgeTagPanel);
  Object.assign(edgeTagPanel, { _selTipo: selTipo, _inputManual: inputManual, _selDe: selDe, _selPara: selPara, _validar: validar });
  edgeTagPanel.addEventListener('keydown', ev => {
    if (ev.key === 'Enter')  { ev.preventDefault(); commitEdgeEdit(); }
    if (ev.key === 'Escape') { ev.preventDefault(); cancelEdgeEdit(); }
  });
  validar();
  selTipo.focus();
  edgeTagPanel._cleanup = registrarFechamentoAoClicarFora(
    () => !!editingEdge,
    () => [edgeTagPanel],
    () => commitEdgeEdit(true)
  );
}

// descartar: clique fora ou outra edição; se a ligação for inválida, descarta em vez de prender o painel.
function commitEdgeEdit(descartar = false) {
  if (!editingEdge) return;
  const p = edgeTagPanel;
  if (p) {
    const de = Number(p._selDe.value), para = Number(p._selPara.value);
    if (p._validar().erro) {
      if (descartar) cancelEdgeEdit();
      return;
    }
    editingEdge.tipo = p._inputManual.value.trim() || p._selTipo.value || null;
    editingEdge.tipoManual = true;
    if (de !== editingEdge.from || para !== editingEdge.to) {
      Object.assign(editingEdge, { from: de, to: para });
      delete editingEdge.por;
      recalcularMarcas();
      renderAuditPanel();
      startSim(200);
    }
  }
  p?._cleanup?.();
  p?.remove();
  edgeTagPanel = null;
  editingEdge = null;
  draw();
}

function cancelEdgeEdit() {   
  edgeTagPanel?._cleanup?.();   
  edgeTagPanel?.remove();   
  edgeTagPanel = null;   
  editingEdge = null;   
  draw(); 
}

function startNodeEdit(node) {   
  if (editingNode) commitNodeEdit();   
  if (editingEdge) cancelEdgeEdit();   
  editingNode = node;   
  const rect = canvas.getBoundingClientRect();
  const scaleX = rect.width / W;
  const scaleY = rect.height / H;
  const topLeft = worldToScreen(node.x - node.w / 2, node.y - node.h / 2);
  nodeEditInput = document.createElement('input');
  nodeEditInput.type = 'text';
  nodeEditInput.value = node.label;
  nodeEditInput.style.position = 'fixed';
  nodeEditInput.style.left = (rect.left + topLeft.x * scaleX) + 'px';
  nodeEditInput.style.top  = (rect.top  + topLeft.y * scaleY) + 'px';
  nodeEditInput.style.width = (node.w * camScale * scaleX) + 'px';
  nodeEditInput.style.height = (26 * camScale) + 'px';
  nodeEditInput.style.font = '500 12px "Geist Mono", ui-monospace, monospace';   
  nodeEditInput.style.textAlign = 'center';   
  nodeEditInput.style.border = '2px solid ' + (GROUP_COLORS[node.group]?.stroke || '#888');   
  nodeEditInput.style.borderRadius = '4px';   
  nodeEditInput.style.background = GROUP_COLORS[node.group]?.fill || '#fff';   
  nodeEditInput.style.color = GROUP_COLORS[node.group]?.text || '#000';   
  nodeEditInput.style.outline = 'none';   
  nodeEditInput.style.padding = '0 4px';   
  nodeEditInput.style.boxSizing = 'border-box';   
  nodeEditInput.style.zIndex = '9999';   
  nodeEditInput.style.boxShadow = '0 2px 8px rgba(0,0,0,0.18)';   
  document.body.appendChild(nodeEditInput);   
  nodeEditInput.select();   
  nodeTagPanel = criarPainelFlutuante(
    rect.left + topLeft.x * scaleX,
    rect.top  + topLeft.y * scaleY + 30,
    Math.max(node.w * camScale * scaleX, 260)
  );
  const selectsRow = document.createElement('div');
  selectsRow.style.display = 'flex';   
  selectsRow.style.gap = '6px';   
  const selStyle = `     
    flex: 1; font: 500 11px "Geist Mono", ui-monospace, monospace;     
    padding: 4px 6px; border-radius: 6px;     
    border: 1px solid var(--border2, #ccc7ba);     
    background: var(--surface2, #f3f1ec); color: var(--text, #1c1a17);     
    cursor: pointer; outline: none;   
  `;   
  const selNatureza = document.createElement('select');   
  selNatureza.title = 'Tag de natureza';   
  selNatureza.style.cssText = selStyle;   
  [['', 'Natureza'], ...NATUREZAS.map(n => [n, n])].forEach(([v, t]) => {     
    const opt = document.createElement('option');     
    opt.value = v; opt.textContent = t;     
    if (node.tagNatureza === v || (!node.tagNatureza && v === '')) opt.selected = true;     
    selNatureza.appendChild(opt);   
  });   
  const selCaminho = document.createElement('select');   
  selCaminho.title = 'Tag de caminho';   
  selCaminho.style.cssText = selStyle;   
  [['', 'Caminho'], ['positivo', 'positivo'], ['negativo', 'negativo'], ['ambos', 'ambos']].forEach(([v, t]) => {     
    const opt = document.createElement('option');     
    opt.value = v; opt.textContent = t;     
    if (node.tagCaminho === v || (!node.tagCaminho && v === '')) opt.selected = true;     
    selCaminho.appendChild(opt);   
  });   
  selectsRow.appendChild(selNatureza);
  selectsRow.appendChild(selCaminho);
  // ── Atributos do nó (tabela atributo → valor) ──
  // As linhas existem só no DOM até o OK: Cancelar/Esc descarta tudo.
  const atributosBox = document.createElement('div');
  atributosBox.style.cssText = 'display:flex; flex-direction:column; gap:4px; border-top:1px solid var(--border, #e2ded4); padding-top:6px;';
  const atributosTitulo = document.createElement('div');
  atributosTitulo.textContent = 'Atributos';
  atributosTitulo.style.cssText = 'font: 600 10px "Geist Mono", ui-monospace, monospace; letter-spacing:.06em; text-transform:uppercase; color: var(--text-muted, #7a756b);';
  const atributosLinhas = document.createElement('div');
  atributosLinhas.style.cssText = 'display:flex; flex-direction:column; gap:4px; max-height:160px; overflow-y:auto;';
  const inputAtribStyle = `
    flex: 1; min-width: 0; font: 500 11px "Geist Mono", ui-monospace, monospace;
    padding: 4px 6px; border-radius: 6px;
    border: 1px solid var(--border2, #ccc7ba);
    background: var(--surface2, #f3f1ec); color: var(--text, #1c1a17); outline: none;
    height: 26px; box-sizing: border-box;
  `;
  const adicionarLinhaAtributo = (nome = '', valor = '') => {
    const linha = document.createElement('div');
    linha.style.cssText = 'display:flex; gap:4px; align-items:center;';
    const inNome = document.createElement('input');
    inNome.type = 'text'; inNome.placeholder = 'atributo'; inNome.value = nome;
    inNome.style.cssText = inputAtribStyle;
    const inValor = document.createElement('input');
    inValor.type = 'text'; inValor.placeholder = 'valor'; inValor.value = valor;
    inValor.style.cssText = inputAtribStyle;
    const btnRemover = document.createElement('button');
    btnRemover.type = 'button'; btnRemover.textContent = '✕';
    btnRemover.title = 'Remover atributo';
    btnRemover.setAttribute('aria-label', 'Remover atributo');
    btnRemover.style.cssText = 'border:none; background:none; cursor:pointer; color: var(--text-muted, #7a756b); font-size:12px; padding:0 4px;';
    btnRemover.addEventListener('click', () => linha.remove());
    [inNome, inValor].forEach(inp => inp.addEventListener('keydown', e => {
      if (e.key === 'Enter')  { e.preventDefault(); commitNodeEdit(); }
      if (e.key === 'Escape') { e.preventDefault(); cancelNodeEdit(); }
    }));
    linha.append(inNome, inValor, btnRemover);
    atributosLinhas.appendChild(linha);
    if (nodeTagPanel && nodeTagPanel.isConnected) manterPainelNaTela(nodeTagPanel, nodeTagPanel._topoAcima);
    return inNome;
  };
  (node.atributos || []).forEach(a => adicionarLinhaAtributo(a.nome, a.valor));
  const btnAddAtributo = document.createElement('button');
  btnAddAtributo.type = 'button';
  btnAddAtributo.textContent = '+ atributo';
  btnAddAtributo.style.cssText = 'align-self:flex-start; border:1px dashed var(--border2, #ccc7ba); background:none; border-radius:6px; padding:3px 8px; cursor:pointer; font: 500 11px "Geist Mono", ui-monospace, monospace; color: var(--text, #1c1a17);';
  btnAddAtributo.addEventListener('click', () => adicionarLinhaAtributo().focus());
  atributosBox.append(atributosTitulo, atributosLinhas, btnAddAtributo);
  const btnRow = criarBotoesOkCancelar(() => commitNodeEdit(), () => cancelNodeEdit());
  nodeTagPanel.appendChild(selectsRow);
  nodeTagPanel.appendChild(atributosBox);
  nodeTagPanel.appendChild(btnRow);
  nodeTagPanel._atributosLinhas = atributosLinhas;
  document.body.appendChild(nodeTagPanel);
  nodeTagPanel._topoAcima = rect.top + topLeft.y * scaleY - 4;
  manterPainelNaTela(nodeTagPanel, nodeTagPanel._topoAcima);
  nodeTagPanel._selNatureza = selNatureza;
  nodeTagPanel._selCaminho = selCaminho;
  nodeEditInput.addEventListener('keydown', e => {
    if (e.key === 'Enter')  { e.preventDefault(); commitNodeEdit(); }
    if (e.key === 'Escape') { e.preventDefault(); cancelNodeEdit(); }
  });
  [selNatureza, selCaminho].forEach(sel => {
    sel.addEventListener('keydown', e => {
      if (e.key === 'Enter')  { e.preventDefault(); commitNodeEdit(); }
      if (e.key === 'Escape') { e.preventDefault(); cancelNodeEdit(); }
    });
  });
  nodeTagPanel._cleanup = registrarFechamentoAoClicarFora(
    () => !!editingNode,
    () => [nodeEditInput, nodeTagPanel],
    () => commitNodeEdit()
  );
}

function commitNodeEdit() {   
  if (!editingNode || !nodeEditInput) return;   
  const newLabel = nodeEditInput.value.trim();   
  if (newLabel && newLabel !== editingNode.label) {     
    const oldLabel = editingNode.label;     
    editingNode.label = newLabel;     
    if (E.has(oldLabel)) {       
      E.delete(oldLabel);     
      E.add(newLabel);     
    }     
    if (G.has(oldLabel)) {       
      G.delete(oldLabel);     
      G.add(newLabel);     
    }     
    if (tempG.has(oldLabel)) {       
      tempG.delete(oldLabel);       
      tempG.add(newLabel);     
    }     
    const updatedPairs = new Set();     
    for (const pair of seenPairs) {       
      const parts = pair.split('|||');       
      const updated = parts.map(p => p === oldLabel ? newLabel : p).sort().join('|||');       
      updatedPairs.add(updated);     
    }     
    seenPairs = updatedPairs;   
  }
  if (nodeTagPanel) {     
    const novaNatureza = nodeTagPanel._selNatureza.value || null;     
    const novoCaminho  = nodeTagPanel._selCaminho.value || null;     
    editingNode.tagNatureza = novaNatureza;     
    editingNode.tagCaminho  = novoCaminho;     
    editingNode.tagCaminhoManual = !!novoCaminho;
    editingNode.atributos = normalizarAtributos(
      [...nodeTagPanel._atributosLinhas.children].map(linha => {
        const [inNome, inValor] = linha.querySelectorAll('input');
        return { nome: inNome.value, valor: inValor.value };
      })
    );     
    reavaliarTiposDeArestas();     
    nodeTagPanel._cleanup?.();     
    nodeTagPanel.remove();     
    nodeTagPanel = null;   
  }
  nodeEditInput.remove();   
  nodeEditInput = null;   
  editingNode = null;   
  renderAuditPanel();   
  draw(); 
}

function cancelNodeEdit() {   
  if (nodeEditInput) { nodeEditInput.remove(); nodeEditInput = null; }   
  if (nodeTagPanel) { nodeTagPanel._cleanup?.(); nodeTagPanel.remove(); nodeTagPanel = null; }   
  editingNode = null;   
  draw(); 
}

canvas.addEventListener('dblclick', e => {   
  const p = getPos(e);   
  const node = nodeAt(p.x, p.y);   
  if (node) {     
    e.preventDefault();     
    startNodeEdit(node);     
    return;   
  }
  const edge = edgeAt(p.x, p.y);   
  if (edge) {     
    e.preventDefault();     
    startEdgeEdit(edge, p);   
  }
});

document.addEventListener('keydown', e => {   
  const tag = document.activeElement.tagName;   
  if ((e.key === 'Delete' || e.key === 'Backspace') && selected && !['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(tag) && !editingNode && !editingEdge) {     
    edges = edges.filter(ed => ed.from !== selected.id && ed.to !== selected.id);     
    nodes = nodes.filter(n => n.id !== selected.id);     
    selected = null;     
    recalcularMarcas();
    startSim(); 
    renderAuditPanel(); 
    draw(); 
  }
});

// ── Barra lateral: arrastar a borda muda a largura (guardada no navegador) ──
(function () {
  const app = document.getElementById('app');
  const barra = document.getElementById('sidebar-resizer');
  const PADRAO = 300, MIN = 260;
  const aplicar = w => {
    app.style.setProperty('--sidebar-w', Math.round(Math.min(Math.max(w, MIN), window.innerWidth * 0.7)) + 'px');
    window.dispatchEvent(new Event('resize'));
  };
  const salva = Number(localStorage.getItem('sphere-sidebar-w'));
  if (salva) aplicar(salva);
  // Janela ficou mais estreita que a barra salva: encolhe em vez de estourar a tela.
  window.addEventListener('resize', () => {
    const atual = parseInt(getComputedStyle(app).getPropertyValue('--sidebar-w'), 10);
    if (atual > window.innerWidth * 0.7) app.style.setProperty('--sidebar-w', Math.round(window.innerWidth * 0.7) + 'px');
  });
  barra.addEventListener('pointerdown', e => {
    barra.setPointerCapture(e.pointerId);
    barra.classList.add('arrastando');
    document.body.classList.add('redimensionando');
  });
  barra.addEventListener('pointermove', e => {
    if (barra.hasPointerCapture(e.pointerId)) aplicar(window.innerWidth - e.clientX);
  });
  barra.addEventListener('pointerup', e => {
    barra.releasePointerCapture(e.pointerId);
    barra.classList.remove('arrastando');
    document.body.classList.remove('redimensionando');
    localStorage.setItem('sphere-sidebar-w', parseInt(getComputedStyle(app).getPropertyValue('--sidebar-w'), 10));
  });
  barra.addEventListener('dblclick', () => { aplicar(PADRAO); localStorage.removeItem('sphere-sidebar-w'); });
})();

// ── Adaptador do grafo para estado/decisoes.js (carregado como módulo em index.html) ──
window.grafoAdapter = {
  get nodes() { return nodes; }, set nodes(v) { nodes = v; },
  get edges() { return edges; }, set edges(v) { edges = v; },
  findNode, removeEdge, getOrCreateEdge,
  tipoForcado: tipoRelacaoPorNatureza,
  recalcular: recalcularMarcas,
  criarMeio(label, gi, ei, i, total) {
    const t = (i + 1) / (total + 1);
    const nm = createNode(label, 'meio',
      gi.x * t + ei.x * (1 - t) + (Math.random() - 0.5) * 30,
      gi.y * t + ei.y * (1 - t) + (Math.random() - 0.5) * 30);
    tempG.add(label);
    E.add(label);
    return nm;
  },
  removerNos(ids) {
    nodes.filter(n => ids.has(n.id)).forEach(n => { E.delete(n.label); G.delete(n.label); tempG.delete(n.label); });
    nodes = nodes.filter(n => !ids.has(n.id));
    if (selected && ids.has(selected.id)) selected = null;
    ctrlSelectedNodes = ctrlSelectedNodes.filter(n => !ids.has(n.id));
  },
};
