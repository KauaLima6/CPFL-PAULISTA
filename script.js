
const API_URL = 'http://localhost:3000/api';
const STORAGE_SESSION = 'cpfl_paulista_session_v1';

const DEFAULT_OBRAS = [
  'SE VIRADOURO',
  'SE BEBEDOURO',
  'SE BARRETOS',
  'SE JABOTICABAL',
  'SE MONTE AZUL',
  'SE RIBEIRÃO PRETO'
];

let currentSession = null;
let relays = [];
let currentPhotoDataUrl = '';


// ================= COMUNICAÇÃO COM A API =================

async function apiRequest(endpoint, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };

  if (currentSession?.token) {
    headers.Authorization = `Bearer ${currentSession.token}`;
  }

  const response = await fetch(`${API_URL}${endpoint}`, {
    ...options,
    headers
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || 'Erro ao comunicar com a API.');
  }

  return data;
}


// Converte os campos do PostgreSQL para o formato do frontend
function normalizeRelay(r) {
  return {
    id: String(r.id),
    obra: r.obra || '',
    tag: r.tag || '',
    model: r.model || '',
    ansi: r.ansi || '',
    panel: r.panel || '',
    voltage: r.voltage || '',
    status: r.status || '',
    notes: r.notes || '',
    photo: r.photo || '',
    createdBy: r.createdBy || r.created_by || '',
    updatedAt: r.updatedAt
      ? r.updatedAt
      : r.updated_at
        ? new Date(r.updated_at).toLocaleString('pt-BR')
        : ''
  };
}


// Busca os relés no PostgreSQL
async function loadRelaysFromApi() {
  try {
    const data = await apiRequest('/relays');

    relays = data.map(normalizeRelay);

    refreshObraOptions();
    renderRelays();

  } catch (error) {
    console.error(error);
    showToast('❌ Não foi possível carregar os relés: ' + error.message);
  }
}


// ================= IMAGEM ILUSTRATIVA =================

function createPlaceholderRelayImage(tag, model, obra) {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="640" height="360">
      <rect width="640" height="360" fill="#1E293B"/>
      <rect x="130" y="35" width="380" height="290" rx="14"
        fill="#334155" stroke="#64748B" stroke-width="4"/>
      <rect x="165" y="65" width="210" height="90" rx="6"
        fill="#0F172A" stroke="#00A859" stroke-width="3"/>
      <text x="180" y="102" fill="#4ADE80"
        font-family="monospace" font-size="20">${escapeHtml(tag)}</text>
      <text x="180" y="132" fill="#94A3B8"
        font-family="monospace" font-size="14">${escapeHtml(obra)}</text>
      <rect x="165" y="185" width="310" height="105" rx="8" fill="#1E293B"/>
      <text x="320" y="232" text-anchor="middle" fill="#F8FAFC"
        font-family="sans-serif" font-size="22">${escapeHtml(model)}</text>
      <text x="320" y="262" text-anchor="middle" fill="#38BDF8"
        font-family="sans-serif" font-size="14">CPFL PAULISTA</text>
    </svg>
  `;

  return 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg);
}


// ================= INICIALIZAÇÃO =================

function loadData() {
  currentSession = null;
  relays = [];
  currentPhotoDataUrl = '';

  // Exige novo login em cada abertura do aplicativo.
  localStorage.removeItem(STORAGE_SESSION);

  // Garante que o sistema abra na tela de login.
  const authScreen = document.getElementById('auth-screen');
  const appScreen = document.getElementById('app-screen');

  if (authScreen) authScreen.classList.remove('hidden');
  if (appScreen) appScreen.classList.add('hidden');

  // Limpa campos, formulários e pré-visualizações.
  limparTodosOsCampos();
  limparCamposDeAutenticacao();
  limparPreVisualizacoes();
  limparCamposLogin();

  switchAuthTab('login');

  // Reforça a limpeza dos campos de login.
  limparCamposLogin();
}

function isAuthenticated() {
  return currentSession?.mode === 'user' && !!currentSession.token;
}

function isDemoMode() {
  return currentSession?.mode === 'demo';
}


// ================= NOTIFICAÇÕES =================

function showToast(msg) {
  const toast = document.getElementById('toast');

  if (!toast) return;

  toast.textContent = msg;
  toast.classList.remove('hidden');

  clearTimeout(window.__toastTimer);

  window.__toastTimer = setTimeout(() => {
    toast.classList.add('hidden');
  }, 3200);
}


// ================= LIMPEZA DE CAMPOS =================

function limparCamposDoContainer(container) {
  if (!container) return;

  container.querySelectorAll('input, textarea, select').forEach(campo => {
    if (campo.type === 'checkbox' || campo.type === 'radio') {
      campo.checked = false;
    } else if (campo.tagName === 'SELECT') {
      const opcaoVazia = Array.from(campo.options).find(
        opcao => opcao.value === ''
      );

      campo.selectedIndex = opcaoVazia ? opcaoVazia.index : -1;
    } else {
      campo.value = '';
    }

    campo.classList.remove('is-invalid', 'invalid', 'error');
    campo.removeAttribute('aria-invalid');
  });
}

function limparTodosOsCampos() {
  limparCamposDoContainer(document);
}

function limparCamposDeAutenticacao() {
  ['form-login', 'form-register'].forEach(id => {
    const form = document.getElementById(id);

    if (!form) return;

    form.reset();
    limparCamposDoContainer(form);
  });
}


// Limpa especificamente os campos de usuário e senha.
function limparCamposLogin() {
  const loginId = document.getElementById('login-id');
  const loginPass = document.getElementById('login-pass');

  if (loginId) {
    loginId.value = '';
    loginId.setAttribute('autocomplete', 'off');
    loginId.setAttribute('readonly', '');
  }

  if (loginPass) {
    loginPass.value = '';
    loginPass.setAttribute('autocomplete', 'new-password');
    loginPass.setAttribute('readonly', '');
  }
}


// Libera o campo quando o usuário clicar para digitar.
function liberarCampoLogin(campo) {
  if (!campo) return;

  campo.removeAttribute('readonly');
  campo.value = '';
}


function limparPreVisualizacoes() {
  currentPhotoDataUrl = '';

  const preview = document.getElementById('photo-preview');

  if (preview) {
    preview.removeAttribute('src');
    preview.classList.add('hidden');
  }

  const viewBody = document.getElementById('view-modal-body');

  if (viewBody) viewBody.innerHTML = '';

  const viewFooter = document.getElementById('view-modal-footer');

  if (viewFooter) viewFooter.innerHTML = '';

  ['relay-modal', 'view-modal'].forEach(id => {
    const modal = document.getElementById(id);

    if (modal) modal.classList.add('hidden');
  });

  if (document.body) {
    document.body.classList.remove('modal-open');
  }
}


// Ao ocultar uma tela, limpa os campos que pertencem a ela.
function ativarLimpezaAoTrocarDeTela() {
  if (!document.body || typeof MutationObserver === 'undefined') return;

  const observer = new MutationObserver(mutations => {
    mutations.forEach(mutation => {
      const elemento = mutation.target;

      if (
        mutation.type === 'attributes' &&
        elemento instanceof HTMLElement &&
        elemento.classList.contains('hidden')
      ) {
        limparCamposDoContainer(elemento);
      }
    });
  });

  observer.observe(document.body, {
    subtree: true,
    attributes: true,
    attributeFilter: ['class']
  });
}


// ================= AUTENTICAÇÃO =================

function switchAuthTab(tab) {
  limparCamposDeAutenticacao();

  const isLogin = tab === 'login';

  const tabLogin = document.getElementById('tab-login');
  const tabRegister = document.getElementById('tab-register');
  const formLogin = document.getElementById('form-login');
  const formRegister = document.getElementById('form-register');

  if (tabLogin) tabLogin.classList.toggle('active', isLogin);
  if (tabRegister) tabRegister.classList.toggle('active', !isLogin);
  if (formLogin) formLogin.classList.toggle('hidden', !isLogin);
  if (formRegister) formRegister.classList.toggle('hidden', isLogin);

  limparCamposDoContainer(isLogin ? formRegister : formLogin);

  if (isLogin) {
    limparCamposLogin();
  }
}


// CADASTRO DE TÉCNICO

async function handleRegister(e) {
  e.preventDefault();

  const name = document.getElementById('reg-name').value.trim();
  const mat = document.getElementById('reg-mat').value.trim();
  const base = document.getElementById('reg-base').value.trim();
  const email = document.getElementById('reg-email').value.trim().toLowerCase();
  const pass = document.getElementById('reg-pass').value;

  try {
    const data = await apiRequest('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name,
        mat,
        base,
        email,
        pass
      })
    });

    currentSession = {
      mode: 'user',
      token: data.token,
      user: data.user
    };

    localStorage.setItem(
      STORAGE_SESSION,
      JSON.stringify(currentSession)
    );

    document.getElementById('form-register').reset();

    showApp();
    showToast(`Bem-vindo, ${data.user.name}! Acesso técnico liberado.`);

  } catch (error) {
    console.error(error);
    showToast('❌ ' + error.message);
  }
}


// LOGIN DE TÉCNICO

async function handleLogin(e) {
  e.preventDefault();

  const id = document.getElementById('login-id').value.trim();
  const pass = document.getElementById('login-pass').value;

  if (!id || !pass) {
    showToast('Informe seu usuário e sua senha.');
    return;
  }

  try {
    const data = await apiRequest('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ id, pass })
    });

    currentSession = {
      mode: 'user',
      token: data.token,
      user: data.user
    };

    localStorage.setItem(
      STORAGE_SESSION,
      JSON.stringify(currentSession)
    );

    document.getElementById('form-login').reset();
    limparCamposLogin();

    showApp();
    showToast(`Login efetuado: ${data.user.name}`);

  } catch (error) {
    console.error(error);
    showToast('❌ ' + error.message);
  }
}


// ================= MODO DEMONSTRAÇÃO =================

function loginDemo() {
  currentSession = {
    mode: 'demo',
    user: {
      name: 'Visitante — Modo Demonstração',
      mat: 'DEMO',
      base: 'Acesso para visualização',
      email: ''
    }
  };

  localStorage.setItem(
    STORAGE_SESSION,
    JSON.stringify(currentSession)
  );

  showApp();
  showToast('Modo demonstração: somente visualização.');
}


// ================= SAIR =================

function logout() {
  currentSession = null;
  relays = [];
  currentPhotoDataUrl = '';

  localStorage.removeItem(STORAGE_SESSION);

  limparTodosOsCampos();
  limparCamposDeAutenticacao();
  limparPreVisualizacoes();

  ['filter-search', 'filter-obra', 'filter-status'].forEach(id => {
    const campo = document.getElementById(id);

    if (campo) campo.value = '';
  });

  const appScreen = document.getElementById('app-screen');
  const authScreen = document.getElementById('auth-screen');

  if (appScreen) appScreen.classList.add('hidden');
  if (authScreen) authScreen.classList.remove('hidden');

  switchAuthTab('login');
  limparCamposLogin();
}


// ================= ABERTURA DO SISTEMA =================

function showApp() {
  if (!currentSession || (!isAuthenticated() && !isDemoMode())) {
    logout();
    return;
  }

  document.getElementById('auth-screen').classList.add('hidden');
  document.getElementById('app-screen').classList.remove('hidden');

  document.getElementById('user-badge').textContent =
    `${currentSession.user.name} (Mat. ${currentSession.user.mat})`;

  const canEdit = isAuthenticated();

  document.getElementById('btn-add-relay')
    .classList.toggle('hidden', !canEdit);

  document.getElementById('btn-logout')
    .classList.toggle('hidden', !canEdit);

  document.getElementById('btn-guest-login')
    .classList.toggle('hidden', canEdit);

  document.getElementById('readonly-banner')
    .classList.toggle('hidden', !isDemoMode());

  loadRelaysFromApi();
}


// ================= OBRAS / SUBESTAÇÕES =================

function getAllObras() {
  const fromRelays = relays
    .map(r => (r.obra || '').trim().toUpperCase())
    .filter(Boolean);

  return Array.from(new Set([...DEFAULT_OBRAS, ...fromRelays])).sort();
}

function refreshObraOptions() {
  const obras = getAllObras();

  const filterSelect = document.getElementById('filter-obra');

  if (filterSelect) {
    const currentVal = filterSelect.value;

    filterSelect.innerHTML =
      '<option value="">Todas as Obras / Subestações</option>';

    obras.forEach(obra => {
      const opt = document.createElement('option');
      opt.value = obra;
      opt.textContent = obra;
      filterSelect.appendChild(opt);
    });

    filterSelect.value = currentVal;
  }

  const datalist = document.getElementById('obras-datalist');

  if (datalist) {
    datalist.innerHTML = '';

    obras.forEach(obra => {
      const opt = document.createElement('option');
      opt.value = obra;
      datalist.appendChild(opt);
    });
  }

  const chipsContainer = document.getElementById('quick-obras-chips');

  if (chipsContainer) {
    chipsContainer.innerHTML = '';

    obras.slice(0, 6).forEach(obra => {
      const btn = document.createElement('button');

      btn.type = 'button';
      btn.className = 'chip-obra';
      btn.textContent = obra;

      btn.onclick = () => {
        document.getElementById('relay-obra').value = obra;
      };

      chipsContainer.appendChild(btn);
    });
  }
}


// ================= KPIs =================

function getStatusClass(status) {
  if (status === 'Em Operação') return 'status-op';
  if (status === 'Em Comissionamento') return 'status-com';
  if (status === 'Em Manutenção') return 'status-man';

  return 'status-res';
}

function updateKPIs() {
  document.getElementById('kpi-total').textContent = relays.length;

  document.getElementById('kpi-operacao').textContent =
    relays.filter(r => r.status === 'Em Operação').length;

  const uniqueObras = new Set(
    relays.map(r => (r.obra || '').toUpperCase()).filter(Boolean)
  );

  document.getElementById('kpi-obras').textContent = uniqueObras.size;

  document.getElementById('kpi-pendencias').textContent =
    relays.filter(r =>
      r.status === 'Em Comissionamento' ||
      r.status === 'Em Manutenção'
    ).length;
}


// ================= RENDERIZAÇÃO DOS RELÉS =================

function renderRelays() {
  updateKPIs();

  const grid = document.getElementById('relays-grid');
  const search = document.getElementById('filter-search').value.trim().toLowerCase();
  const obraFilter = document.getElementById('filter-obra').value;
  const statusFilter = document.getElementById('filter-status').value;

  const canEdit = isAuthenticated();

  const filtered = relays.filter(r => {
    const matchSearch =
      !search ||
      r.tag.toLowerCase().includes(search) ||
      r.model.toLowerCase().includes(search) ||
      r.ansi.toLowerCase().includes(search) ||
      r.panel.toLowerCase().includes(search) ||
      r.obra.toLowerCase().includes(search);

    const matchObra =
      !obraFilter || r.obra.toUpperCase() === obraFilter;

    const matchStatus =
      !statusFilter || r.status === statusFilter;

    return matchSearch && matchObra && matchStatus;
  });

  if (filtered.length === 0) {
    grid.innerHTML = `
      <div class="empty-state">
        <h3 style="margin-bottom:6px;color:#1E293B;">
          Nenhum relé encontrado
        </h3>
        <p>Ajuste os filtros ou cadastre um novo equipamento.</p>
      </div>
    `;
    return;
  }

  grid.innerHTML = filtered.map(r => {
    const photoSrc = r.photo ||
      createPlaceholderRelayImage(r.tag, r.model, r.obra);

    const sideActionsHtml = canEdit ? `
      <div class="photo-side-actions">
        <button type="button" class="btn-side btn-edit-side"
          onclick="openRelayModal('${r.id}')">
          ✏️<span>Editar</span>
        </button>

        <button type="button" class="btn-side btn-delete-side"
          onclick="deleteRelay('${r.id}')">
          🗑️<span>Excluir</span>
        </button>
      </div>
    ` : '';

    return `
      <article class="relay-card">
        <div class="relay-card-top">
          <span class="obra-badge">
            ⚡ ${escapeHtml(r.obra || 'OBRA NÃO INFORMADA')}
          </span>

          <span class="status-pill ${getStatusClass(r.status)}">
            ${escapeHtml(r.status)}
          </span>
        </div>

        <div class="relay-media-row">
          <div class="relay-photo-box"
            onclick="openViewModal('${r.id}')">
            <img src="${photoSrc}"
              alt="Foto ${escapeHtml(r.tag)}"
              loading="lazy" />
            <span class="zoom-hint">🔍 Ampliar Ficha</span>
          </div>

          ${sideActionsHtml}
        </div>

        <div class="relay-body">
          <div class="relay-tag-row">
            <span class="relay-tag">${escapeHtml(r.tag)}</span>
            <span class="relay-model">${escapeHtml(r.model)}</span>
          </div>

          <div class="relay-specs">
            <div class="spec-item">
              <span>Funções ANSI</span>
              <strong>${escapeHtml(r.ansi)}</strong>
            </div>

            <div class="spec-item">
              <span>Alimentação</span>
              <strong>${escapeHtml(r.voltage || '125 Vcc')}</strong>
            </div>

            <div class="spec-item" style="grid-column:1/-1;">
              <span>Painel / Vão</span>
              <strong>${escapeHtml(r.panel)}</strong>
            </div>
          </div>

          ${r.notes
            ? `<p class="relay-notes">${escapeHtml(r.notes)}</p>`
            : ''}

          <div class="relay-footer">
            <span>👤 ${escapeHtml(r.createdBy || 'Equipe CPFL')}</span>
            <span>🕒 ${escapeHtml(r.updatedAt || '')}</span>
          </div>
        </div>
      </article>
    `;
  }).join('');
}


// ================= SEGURANÇA DE TEXTO =================

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}


// ================= MODAL DE CADASTRO / EDIÇÃO =================

function openRelayModal(id = null) {
  if (!isAuthenticated()) {
    showToast('🔒 Apenas técnicos podem cadastrar ou editar relés.');
    return;
  }

  refreshObraOptions();

  const form = document.getElementById('relay-form');
  form.reset();

  currentPhotoDataUrl = '';

  const preview = document.getElementById('photo-preview');
  preview.classList.add('hidden');
  preview.src = '';

  if (id) {
    const relay = relays.find(r => r.id === String(id));
    if (!relay) return;

    document.getElementById('modal-title').textContent =
      `Editar Relé — ${relay.tag}`;

    document.getElementById('relay-id').value = relay.id;
    document.getElementById('relay-obra').value = relay.obra;
    document.getElementById('relay-tag').value = relay.tag;
    document.getElementById('relay-model').value = relay.model;
    document.getElementById('relay-ansi').value = relay.ansi;
    document.getElementById('relay-panel').value = relay.panel;
    document.getElementById('relay-voltage').value = relay.voltage || '125 Vcc';
    document.getElementById('relay-status').value = relay.status;
    document.getElementById('relay-notes').value = relay.notes || '';

    if (relay.photo) {
      currentPhotoDataUrl = relay.photo;
      preview.src = relay.photo;
      preview.classList.remove('hidden');
    }

  } else {
    document.getElementById('modal-title').textContent =
      'Cadastrar Novo Relé';

    document.getElementById('relay-id').value = '';
  }

  document.getElementById('relay-modal').classList.remove('hidden');
  document.body.classList.add('modal-open');
}

function closeRelayModal() {
  const modal = document.getElementById('relay-modal');

  if (modal) modal.classList.add('hidden');

  const form = document.getElementById('relay-form');

  if (form) {
    form.reset();
    limparCamposDoContainer(form);
  }

  currentPhotoDataUrl = '';

  const preview = document.getElementById('photo-preview');

  if (preview) {
    preview.removeAttribute('src');
    preview.classList.add('hidden');
  }

  document.body.classList.remove('modal-open');
}


// ================= UPLOAD DE FOTO =================

function handlePhotoUpload(event) {
  if (!isAuthenticated()) {
    showToast('🔒 Apenas técnicos podem alterar imagens.');
    event.target.value = '';
    return;
  }

  const file = event.target.files[0];

  if (!file) return;

  if (!file.type.startsWith('image/')) {
    showToast('Selecione um arquivo de imagem válido.');
    event.target.value = '';
    return;
  }

  const reader = new FileReader();

  reader.onload = function(e) {
    const img = new Image();

    img.onload = function() {
      const canvas = document.createElement('canvas');
      const maxDim = 900;

      let width = img.width;
      let height = img.height;

      if (width > height && width > maxDim) {
        height = Math.round((height * maxDim) / width);
        width = maxDim;
      } else if (height > maxDim) {
        width = Math.round((width * maxDim) / height);
        height = maxDim;
      }

      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, width, height);

      currentPhotoDataUrl = canvas.toDataURL('image/jpeg', 0.8);

      const preview = document.getElementById('photo-preview');
      preview.src = currentPhotoDataUrl;
      preview.classList.remove('hidden');
    };

    img.src = e.target.result;
  };

  reader.readAsDataURL(file);
}


// ================= SALVAR RELÉ =================

async function saveRelay(e) {
  e.preventDefault();

  if (!isAuthenticated()) {
    showToast('🔒 Modo demonstração: edição bloqueada.');
    return;
  }

  const id = document.getElementById('relay-id').value;

  const relayData = {
    obra: document.getElementById('relay-obra').value.trim().toUpperCase(),
    tag: document.getElementById('relay-tag').value.trim().toUpperCase(),
    model: document.getElementById('relay-model').value.trim(),
    ansi: document.getElementById('relay-ansi').value.trim(),
    panel: document.getElementById('relay-panel').value.trim(),
    voltage: document.getElementById('relay-voltage').value,
    status: document.getElementById('relay-status').value,
    notes: document.getElementById('relay-notes').value.trim()
  };

  const existingRelay = id
    ? relays.find(r => r.id === String(id))
    : null;

  relayData.photo = currentPhotoDataUrl ||
    existingRelay?.photo ||
    '';

  const submitButton = document.querySelector('#relay-form button[type="submit"]');
  submitButton.disabled = true;

  try {
    if (id) {
      await apiRequest(`/relays/${id}`, {
        method: 'PUT',
        body: JSON.stringify(relayData)
      });

      showToast(`✅ Relé ${relayData.tag} atualizado com sucesso!`);

    } else {
      await apiRequest('/relays', {
        method: 'POST',
        body: JSON.stringify(relayData)
      });

      showToast(`✅ Relé ${relayData.tag} cadastrado em ${relayData.obra}!`);
    }

    closeRelayModal();

    await loadRelaysFromApi();

  } catch (error) {
    console.error(error);
    showToast('❌ ' + error.message);

  } finally {
    submitButton.disabled = false;
  }
}


// ================= EXCLUIR RELÉ =================

async function deleteRelay(id) {
  if (!isAuthenticated()) {
    showToast('🔒 Modo demonstração: exclusão bloqueada.');
    return;
  }

  const relay = relays.find(r => r.id === String(id));

  if (!relay) return;

  if (!confirm(`Deseja realmente excluir o relé ${relay.tag} (${relay.obra})?`)) {
    return;
  }

  try {
    await apiRequest(`/relays/${id}`, {
      method: 'DELETE'
    });

    closeViewModal();

    await loadRelaysFromApi();

    showToast(`🗑️ Relé ${relay.tag} removido.`);

  } catch (error) {
    console.error(error);
    showToast('❌ ' + error.message);
  }
}


// ================= INICIALIZAÇÃO AUTOMÁTICA =================

// Executa somente depois que o HTML estiver carregado.
document.addEventListener('DOMContentLoaded', () => {

  // Sempre inicia na tela de login.
  loadData();

  // Prepara os campos para impedir preenchimento automático inicial.
  const loginId = document.getElementById('login-id');
  const loginPass = document.getElementById('login-pass');

  if (loginId) {
    loginId.addEventListener('focus', () => {
      liberarCampoLogin(loginId);
    });
  }

  if (loginPass) {
    loginPass.addEventListener('focus', () => {
      liberarCampoLogin(loginPass);
    });
  }



  // Observa as mudanças de visibilidade das telas.
  ativarLimpezaAoTrocarDeTela();

});
