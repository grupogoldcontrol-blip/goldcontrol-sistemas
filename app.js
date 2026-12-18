const SUPABASE_URL = 'https://supabase.co';
const SUPABASE_KEY = 'sb_publishable_85q3d3xKsQbLtcow9Wp4mQ_rKHLbI8M';

let sessao = { empresa: null, usuario: null };
let cache = { empresas: [], produtos: [], clientes: [], os: [], lotes: [], auxiliares: [] };

function headers(prefer = 'return=representation') {
  return {
    'apikey': SUPABASE_KEY,
    'Authorization': 'Bearer ' + SUPABASE_KEY,
    'Content-Type': 'application/json',
    'Prefer': prefer
  };
}

async function sbGet(path) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: headers() });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

async function sbPost(table, body) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${table}`, {
    method: 'POST', headers: headers(), body: JSON.stringify(body)
  });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

async function sbPatch(table, filter, body) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${filter}`, {
    method: 'PATCH', headers: headers(), body: JSON.stringify(body)
  });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

async function sbDelete(table, filter) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${filter}`, {
    method: 'DELETE', headers: headers('return=minimal')
  });
  if (!r.ok) throw new Error(await r.text());
}

function moeda(v) {
  return (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function dataBR(iso) {
  if (!iso) return '—';
  const limpa = String(iso).replace('T', ' ').substring(0, 16);
  const [d, h] = limpa.split(' ');
  const [ano, mes, dia] = d.split('-');
  return h ? `${dia}/${mes}/${ano} ${h}` : `${dia}/${mes}/${ano}`;
}

window.addEventListener('DOMContentLoaded', async () => {
  try {
    cache.empresas = await sbGet('tbempresa?select=*&order=idempresa.asc');
    const sel = document.getElementById('login-empresa');
    sel.innerHTML = cache.empresas.length
      ? cache.empresas.map(e => `<option value="${e.idempresa}">${e.cnpj || 'S/ CNPJ'} - ${e.fantasia || e.nome}</option>`).join('')
      : '<option value="1">1 - Gold Control</option>';
  } catch (e) {
    document.getElementById('login-empresa').innerHTML = '<option value="1">1 - Gold Control</option>';
  }

  const salva = localStorage.getItem('gc_erp_sessao');
  if (salva) {
    sessao = JSON.parse(salva);
    iniciarSessao();
  }
});

document.getElementById('form-login').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const idemp = Number(document.getElementById('login-empresa').value || 1);
  const login = document.getElementById('login-usuario').value.trim().toLowerCase();
  const senha = document.getElementById('login-senha').value.trim();
  const errBox = document.getElementById('login-erro');
  errBox.classList.add('hidden');

  try {
    const admins = await sbGet(`tbusuarioadmin?idempresa=eq.${idemp}&select=*`);
    const ops = await sbGet(`tboperador?idempresa=eq.${idemp}&select=*`);
    const todos = [...admins, ...ops];

    const achado = todos.find(u =>
      String(u.login || u.nome || '').trim().toLowerCase() === login &&
      (String(u.senha_acesso || '') === senha || String(u.senha_temporaria || '') === senha)
    );

    if (!achado) {
      errBox.textContent = 'Usuário ou senha inválidos para a empresa selecionada.';
      errBox.classList.remove('hidden');
      return;
    }

    const emp = cache.empresas.find(e => Number(e.idempresa) === idemp) || { idempresa: idemp, nome: 'Gold Control', cnpj: '' };
    sessao = { empresa: emp, usuario: achado };
    localStorage.setItem('gc_erp_sessao', JSON.stringify(sessao));
    iniciarSessao();
  } catch (e) {
    errBox.textContent = 'Erro ao conectar no Supabase: ' + e.message;
    errBox.classList.remove('hidden');
  }
});

function iniciarSessao() {
  document.getElementById('tela-login').classList.add('hidden');
  document.getElementById('tela-sistema').classList.remove('hidden');
  document.getElementById('hdr-empresa').textContent = sessao.empresa.fantasia || sessao.empresa.nome;
  document.getElementById('hdr-cnpj').textContent = 'CNPJ: ' + (sessao.empresa.cnpj || '—');
  document.getElementById('hdr-usuario').textContent = 'Usuário: ' + (sessao.usuario.nome || sessao.usuario.login);
  carregarTudo();
}

window.sairSistema = () => {
  localStorage.removeItem('gc_erp_sessao');
  location.reload();
};

window.abrirModulo = (mod) => {
  document.querySelectorAll('.nav-item').forEach(el => el.classList.toggle('active', el.dataset.mod === mod));
  document.querySelectorAll('main > section').forEach(sec => sec.classList.add('hidden'));
  document.getElementById('mod-' + mod).classList.remove('hidden');
};

async function carregarTudo() {
  const idemp = sessao.empresa.idempresa;
  const [produtos, clientes, os, lotes, auxiliares] = await Promise.all([
    sbGet(`tbcad_produto_servico?idempresa=eq.${idemp}&order=descricao.asc`),
    sbGet(`tbcliente?idempresa=eq.${idemp}&order=nome.asc&limit=500`),
    sbGet(`tbos?idempresa=eq.${idemp}&order=idos.desc&limit=100`),
    sbGet(`tbestoque_lote?idempresa=eq.${idemp}&order=data_validade.asc`),
    sbGet(`tbcad_auxiliar?idempresa=eq.${idemp}&order=descricao.asc`)
  ]);

  cache.produtos = produtos;
  cache.clientes = clientes;
  cache.os = os;
  cache.lotes = lotes;
  cache.auxiliares = auxiliares;

  document.getElementById('kpi-clientes').textContent = clientes.length;
  document.getElementById('kpi-produtos').textContent = produtos.length;
  document.getElementById('kpi-os').textContent = os.length;
  document.getElementById('kpi-lotes').textContent = lotes.length;

  renderizarProdutos();
  renderizarClientes();
  renderizarAuxiliares();
  renderizarOS();
}

window.renderizarProdutos = () => {
  const termo = (document.getElementById('busca-produto').value || '').toLowerCase();
  const filtrados = cache.produtos.filter(p =>
    (p.descricao || '').toLowerCase().includes(termo) ||
    (p.numero_registro || '').toLowerCase().includes(termo) ||
    (p.principio_ativo || '').toLowerCase().includes(termo)
  );

  document.getElementById('tbody-produtos').innerHTML = filtrados.map(p => `
    <tr class="hover:bg-slate-50">
      <td class="p-3 font-mono text-xs">${p.idproduto}</td>
      <td class="p-3"><span class="px-2 py-0.5 rounded text-xs font-bold ${p.tipo === 'SERVICO' ? 'bg-blue-100 text-blue-800' : 'bg-emerald-100 text-emerald-800'}">${p.tipo}</span></td>
      <td class="p-3 font-semibold">${p.descricao}</td>
      <td class="p-3 text-xs">${p.numero_registro || '—'}</td>
      <td class="p-3 text-xs">${p.validade_registro ? dataBR(p.validade_registro) : '—'}</td>
      <td class="p-3 text-xs">${p.principio_ativo || '—'} ${p.concentracao ? `(${p.concentracao})` : ''}</td>
      <td class="p-3 font-bold text-emerald-700">${moeda(p.preco_avista)}</td>
      <td class="p-3">${p.estoque_atual} ${p.unidade || ''}</td>
      <td class="p-3 text-right space-x-1">
        <button onclick="editarProduto(${p.idproduto})" class="bg-amber-100 text-amber-800 px-2.5 py-1 rounded text-xs font-bold">Editar</button>
        <button onclick="excluirProduto(${p.idproduto})" class="bg-red-100 text-red-700 px-2.5 py-1 rounded text-xs font-bold">Excluir</button>
      </td>
    </tr>
  `).join('') || '<tr><td colspan="9" class="p-6 text-center text-slate-400">Nenhum produto ou serviço cadastrado.</td></tr>';
};

window.mudarAbaProduto = (aba) => {
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === aba));
  ['geral', 'quimico', 'valores', 'lotes'].forEach(t => {
    document.getElementById('aba-prod-' + t).classList.toggle('hidden', t !== aba);
  });
};

window.abrirModalProduto = () => {
  document.getElementById('form-produto').reset();
  document.getElementById('prod-id').value = '';
  document.getElementById('modal-prod-titulo').textContent = 'Novo Produto / Serviço';
  document.getElementById('lista-lotes-produto').textContent = 'Salve o produto primeiro para vincular lotes.';
  mudarAbaProduto('geral');
  document.getElementById('modal-produto').classList.remove('hidden');
};

window.editarProduto = (id) => {
  const p = cache.produtos.find(x => x.idproduto === id);
  if (!p) return;
  document.getElementById('prod-id').value = p.idproduto;
  document.getElementById('modal-prod-titulo').textContent = `Editando: ${p.descricao}`;
  document.getElementById('prod-tipo').value = p.tipo || 'PRODUTO';
  document.getElementById('prod-descricao').value = p.descricao || '';
  document.getElementById('prod-grupo').value = p.grupo || '';
  document.getElementById('prod-subgrupo').value = p.subgrupo || '';
  document.getElementById('prod-fabricante').value = p.fabricante || '';
  document.getElementById('prod-tipo-servico').value = p.tipo_servico || '';
  document.getElementById('prod-registro').value = p.numero_registro || '';
  document.getElementById('prod-validade-reg').value = p.validade_registro || '';
  document.getElementById('prod-mostra-comp').checked = !!p.mostra_comprovante;
  document.getElementById('prod-controla-lote').checked = !!p.controlar_lote;
  document.getElementById('prod-plano').value = p.plano_execucao || '';
  document.getElementById('prod-grupo-quimico').value = p.grupo_quimico || '';
  document.getElementById('prod-principio-ativo').value = p.principio_ativo || '';
  document.getElementById('prod-concentracao').value = p.concentracao || '';
  document.getElementById('prod-antidoto').value = p.antidoto || '';
  document.getElementById('prod-pragas').value = p.pragas_alvo || '';
  document.getElementById('prod-unidade').value = p.unidade || 'UN';
  document.getElementById('prod-custo').value = p.preco_custo || 0;
  document.getElementById('prod-avista').value = p.preco_avista || 0;
  document.getElementById('prod-prazo').value = p.preco_prazo || 0;
  document.getElementById('prod-estoque').value = p.estoque_atual || 0;
  document.getElementById('prod-estoque-min').value = p.estoque_minimo || 0;
  document.getElementById('prod-ncm').value = p.ncm || '';
  document.getElementById('prod-cfop').value = p.cfop_padrao || '';

  renderizarLotesDoProduto(id);
  mudarAbaProduto('geral');
  document.getElementById('modal-produto').classList.remove('hidden');
};

window.fecharModalProduto = () => document.getElementById('modal-produto').classList.add('hidden');

document.getElementById('form-produto').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const id = document.getElementById('prod-id').value;
  const payload = {
    idempresa: sessao.empresa.idempresa,
    tipo: document.getElementById('prod-tipo').value,
    descricao: document.getElementById('prod-descricao').value.trim(),
    grupo: document.getElementById('prod-grupo').value.trim(),
    subgrupo: document.getElementById('prod-subgrupo').value.trim(),
    fabricante: document.getElementById('prod-fabricante').value.trim(),
    tipo_servico: document.getElementById('prod-tipo-servico').value.trim(),
    numero_registro: document.getElementById('prod-registro').value.trim(),
    validade_registro: document.getElementById('prod-validade-reg').value || null,
    mostra_comprovante: document.getElementById('prod-mostra-comp').checked,
    controlar_lote: document.getElementById('prod-controla-lote').checked,
    plano_execucao: document.getElementById('prod-plano').value.trim(),
    grupo_quimico: document.getElementById('prod-grupo-quimico').value.trim(),
    principio_ativo: document.getElementById('prod-principio-ativo').value.trim(),
    concentracao: document.getElementById('prod-concentracao').value.trim(),
    antidoto: document.getElementById('prod-antidoto').value.trim(),
    pragas_alvo: document.getElementById('prod-pragas').value.trim(),
    unidade: document.getElementById('prod-unidade').value.trim() || 'UN',
    preco_custo: Number(document.getElementById('prod-custo').value || 0),
    preco_avista: Number(document.getElementById('prod-avista').value || 0),
    preco_prazo: Number(document.getElementById('prod-prazo').value || 0),
    estoque_atual: Number(document.getElementById('prod-estoque').value || 0),
    estoque_minimo: Number(document.getElementById('prod-estoque-min').value || 0),
    ncm: document.getElementById('prod-ncm').value.trim(),
    cfop_padrao: document.getElementById('prod-cfop').value.trim()
  };

  if (id) await sbPatch('tbcad_produto_servico', `idproduto=eq.${id}`, payload);
  else await sbPost('tbcad_produto_servico', payload);

  fecharModalProduto();
  await carregarTudo();
});

window.excluirProduto = async (id) => {
  if (!confirm('Deseja excluir este produto/serviço?')) return;
  await sbDelete('tbcad_produto_servico', `idproduto=eq.${id}`);
  await carregarTudo();
};

function renderizarLotesDoProduto(idproduto) {
  const lista = cache.lotes.filter(l => Number(l.idproduto) === Number(idproduto));
  document.getElementById('lista-lotes-produto').innerHTML = lista.length
    ? lista.map(l => `<div class="p-2 border-b flex justify-between"><span>Lote: <strong>${l.numero_lote}</strong> • Validade: ${dataBR(l.data_validade)}</span><strong>Qtd: ${l.quantidade_disponivel}</strong></div>`).join('')
    : 'Nenhum lote lançado para este produto.';
}

window.adicionarLoteProduto = async () => {
  const idproduto = Number(document.getElementById('prod-id').value);
  if (!idproduto) return alert('Salve o produto antes de adicionar lotes.');
  const numero_lote = document.getElementById('novo-lote-num').value.trim();
  const data_validade = document.getElementById('novo-lote-val').value;
  const quantidade_disponivel = Number(document.getElementById('novo-lote-qtd').value || 0);
  if (!numero_lote || !data_validade) return alert('Informe o número e a validade do lote.');

  await sbPost('tbestoque_lote', {
    idempresa: sessao.empresa.idempresa,
    idproduto,
    numero_lote,
    data_validade,
    quantidade_disponivel
  });
  cache.lotes = await sbGet(`tbestoque_lote?idempresa=eq.${sessao.empresa.idempresa}&order=data_validade.asc`);
  renderizarLotesDoProduto(idproduto);
};

window.renderizarClientes = () => {
  const termo = (document.getElementById('busca-cliente').value || '').toLowerCase();
  const filtrados = cache.clientes.filter(c =>
    (c.nome || '').toLowerCase().includes(termo) ||
    (c.fantasia || '').toLowerCase().includes(termo) ||
    (c.cpfcnpj || '').includes(termo)
  );

  document.getElementById('tbody-clientes').innerHTML = filtrados.slice(0, 100).map(c => `
    <tr class="hover:bg-slate-50">
      <td class="p-3 font-mono text-xs">${c.idcliente}</td>
      <td class="p-3 font-semibold">${c.nome}</td>
      <td class="p-3 text-xs">${c.fantasia || '—'}</td>
      <td class="p-3 text-xs">${c.cpfcnpj || '—'}</td>
      <td class="p-3 text-xs">${c.telefone || '—'}</td>
      <td class="p-3 text-xs">${c.cidade || ''} ${c.uf ? '/ ' + c.uf : ''}</td>
      <td class="p-3 text-right">
        <button onclick="editarCliente(${c.idcliente})" class="bg-amber-100 text-amber-800 px-2.5 py-1 rounded text-xs font-bold">Editar</button>
      </td>
    </tr>
  `).join('') || '<tr><td colspan="7" class="p-6 text-center text-slate-400">Nenhum cliente encontrado.</td></tr>';
};

window.abrirModalCliente = () => {
  document.getElementById('form-cliente').reset();
  document.getElementById('cli-id').value = '';
  document.getElementById('modal-cli-titulo').textContent = 'Novo Cliente';
  document.getElementById('modal-cliente').classList.remove('hidden');
};

window.editarCliente = (id) => {
  const c = cache.clientes.find(x => x.idcliente === id);
  if (!c) return;
  document.getElementById('cli-id').value = c.idcliente;
  document.getElementById('modal-cli-titulo').textContent = `Editando Cliente #${c.idcliente}`;
  document.getElementById('cli-nome').value = c.nome || '';
  document.getElementById('cli-fantasia').value = c.fantasia || '';
  document.getElementById('cli-cpfcnpj').value = c.cpfcnpj || '';
  document.getElementById('cli-telefone').value = c.telefone || '';
  document.getElementById('cli-email').value = c.email || '';
  document.getElementById('cli-endereco').value = c.endereco || '';
  document.getElementById('cli-bairro').value = c.bairro || '';
  document.getElementById('cli-cidade').value = c.cidade || '';
  document.getElementById('cli-uf').value = c.uf || 'MG';
  document.getElementById('modal-cliente').classList.remove('hidden');
};

window.fecharModalCliente = () => document.getElementById('modal-cliente').classList.add('hidden');

document.getElementById('form-cliente').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const id = document.getElementById('cli-id').value;
  const payload = {
    idempresa: sessao.empresa.idempresa,
    nome: document.getElementById('cli-nome').value.trim(),
    fantasia: document.getElementById('cli-fantasia').value.trim(),
    cpfcnpj: document.getElementById('cli-cpfcnpj').value.trim(),
    telefone: document.getElementById('cli-telefone').value.trim(),
    email: document.getElementById('cli-email').value.trim(),
    endereco: document.getElementById('cli-endereco').value.trim(),
    bairro: document.getElementById('cli-bairro').value.trim(),
    cidade: document.getElementById('cli-cidade').value.trim(),
    uf: document.getElementById('cli-uf').value.trim().toUpperCase(),
    ativo: true
  };

  if (id) await sbPatch('tbcliente', `idcliente=eq.${id}`, payload);
  else await sbPost('tbcliente', payload);

  fecharModalCliente();
  await carregarTudo();
});

window.renderizarAuxiliares = () => {
  const cat = document.getElementById('filtro-aux-categoria').value;
  const lista = cache.auxiliares.filter(a => a.categoria === cat);
  document.getElementById('tbody-auxiliares').innerHTML = lista.map(a => `
    <tr>
      <td class="p-3 text-xs font-bold">${a.categoria}</td>
      <td class="p-3 font-semibold">${a.descricao}</td>
      <td class="p-3 text-xs">${a.detalhes || '—'}</td>
      <td class="p-3 text-right">
        <button onclick="excluirAuxiliar(${a.id})" class="bg-red-100 text-red-700 px-2.5 py-1 rounded text-xs font-bold">Excluir</button>
      </td>
    </tr>
  `).join('') || '<tr><td colspan="4" class="p-6 text-center text-slate-400">Nenhum item nesta categoria.</td></tr>';
};

window.novoAuxiliar = async () => {
  const categoria = document.getElementById('filtro-aux-categoria').value;
  const descricao = prompt(`Nova descrição para ${categoria}:`);
  if (!descricao) return;
  const detalhes = prompt('Detalhes adicionais (opcional):') || '';
  await sbPost('tbcad_auxiliar', { idempresa: sessao.empresa.idempresa, categoria, descricao: descricao.trim(), detalhes: detalhes.trim() });
  await carregarTudo();
};

window.excluirAuxiliar = async (id) => {
  if (!confirm('Remover este item técnico?')) return;
  await sbDelete('tbcad_auxiliar', `id=eq.${id}`);
  await carregarTudo();
};

window.renderizarOS = () => {
  document.getElementById('tbody-os').innerHTML = cache.os.map(o => {
    const cli = cache.clientes.find(c => Number(c.idcliente) === Number(o.idcliente));
    return `
      <tr class="hover:bg-slate-50">
        <td class="p-3 font-bold">OS-${o.idos}</td>
        <td class="p-3">${cli ? (cli.fantasia || cli.nome) : 'Cliente #' + o.idcliente}</td>
        <td class="p-3 text-xs">${dataBR(o.datahora_agendado)}</td>
        <td class="p-3"><span class="px-2 py-0.5 rounded bg-slate-100 text-xs font-bold">${o.situacao_os || 'ABERTA'}</span></td>
        <td class="p-3 text-xs text-slate-500">${o.observacao_os || '—'}</td>
      </tr>
    `;
  }).join('');
};
