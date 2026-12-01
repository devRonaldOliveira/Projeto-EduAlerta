// EduAlerta — Fila de Acompanhamento (prévia de interface).
(() => {
  'use strict';
  const $ = (selector) => document.querySelector(selector);
  const sidebar = $('#sidebar');
  const toggle = $('#toggle-sidebar');
  const toast = $('#toast');
  const tbody = $('#alerts-body');
  const search = $('#queue-search');
  const tabs = Array.from(document.querySelectorAll('[data-filter]'));
  const detailsModal = $('#case-details-modal');
  const pageSize = 10;
  let allAlerts = [];
  let loaded = false;
  let dataStatus = 'idle';
  let dataError = '';
  let selectedFilter = 'todos';
  let page = 1;
  let total = 0;
  let totalPages = 0;
  let toastTimer;

  const normalize = (value) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const valueOf = (alerta, ...keys) => {
    for (const key of keys) if (alerta[key] !== undefined && alerta[key] !== null) return String(alerta[key]);
    return '';
  };
  const isHigh = (a) => ['alto', 'alto risco', 'alerta', 'critico', 'critico(a)'].includes(normalize(valueOf(a,'nivel','risco','status')));
  const isAttention = (a) => ['atencao','em atencao','medio','medio risco'].includes(normalize(valueOf(a,'nivel','risco','status')));
  const isNew = (a) => a.novo === true || ['novo','nova'].includes(normalize(valueOf(a,'status')));
  const hasRecentFall = (a) => a.quedaRecente === true;
  const count = (items, test) => items.filter(test).length;

  function message(text) {
    toast.textContent = text;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {toast.hidden = true;}, 4200);
  }
  function closeMenus() {
    for (const [buttonId, panelId] of [['notifications-button','notifications-panel'],['account-button','account-panel']]) {
      const button = document.getElementById(buttonId);
      const panel = document.getElementById(panelId);
      panel.hidden = true;
      button.setAttribute('aria-expanded', 'false');
    }
  }
  function renderAuthenticatedHeader(user) {
    const name = String(user?.name || 'Nome não informado');
    const role = String(user?.role || 'Função não informada');
    const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('') || '—';
    const account = document.getElementById('account-button');
    account.querySelector('.avatar').textContent = initials;
    account.querySelector('.account-caption strong').textContent = name;
    account.querySelector('.account-caption small').textContent = role;
    const email = document.querySelector('#account-panel p');
    if (email) email.textContent = String(user?.email || 'E-mail não informado');
  }
  window.addEventListener('auth:authenticated', () => renderAuthenticatedHeader(window.EduAlertaAuth?.user));
  if (window.EduAlertaAuth?.user) renderAuthenticatedHeader(window.EduAlertaAuth.user);
  for (const [buttonId, panelId] of [['notifications-button','notifications-panel'],['account-button','account-panel']]) {
    document.getElementById(buttonId).addEventListener('click', (event) => {
      event.stopPropagation();
      const panel = document.getElementById(panelId);
      const open = panel.hidden;
      closeMenus();
      panel.hidden = !open;
      document.getElementById(buttonId).setAttribute('aria-expanded', String(open));
    });
  }
  toggle.addEventListener('click', () => {
    const open = sidebar.classList.toggle('is-open');
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Fechar navegação' : 'Abrir navegação');
  });
  document.addEventListener('click', (event) => {
    if (!event.target.closest('.dropdown-wrap')) closeMenus();
    if (window.innerWidth <= 740 && sidebar.classList.contains('is-open') && !sidebar.contains(event.target) && !toggle.contains(event.target)) {
      sidebar.classList.remove('is-open');
      toggle.setAttribute('aria-expanded','false');
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    closeMenus();
    sidebar.classList.remove('is-open');
    toggle.setAttribute('aria-expanded','false');
  });
  document.querySelectorAll('[data-future]').forEach((button) => {
    button.addEventListener('click', () => message(`A seção “${button.dataset.future}” será adicionada nas próximas etapas do EduAlerta.`));
  });

 function updateTotals() {
  $('#count-todos').textContent = loaded
    ? `(${total.toLocaleString('pt-BR')})`
    : '(—)';

  $('#count-pending').textContent = '(—)';
  $('#count-in_progress').textContent = '(—)';
  $('#count-completed').textContent = '(—)';

  $('#queue-data-label').textContent =
    dataStatus === 'loading' ? 'Carregando casos…' :
    dataStatus === 'error' ? 'Não foi possível carregar os casos' :
    loaded ? 'Informações atualizadas' : 'Os casos ainda não estão disponíveis';
}
async function loadCases() {
  dataStatus = 'loading';
  dataError = '';
  loaded = false;
  render();

  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });

  if (selectedFilter !== 'todos') {
    params.set('status', selectedFilter);
  }

  const query = search.value.trim();
  if (query) {
    params.set('search', query);
  }

  try {
    const response = await window.EduAlertaAPI.get(
      `/follow-up-cases?${params.toString()}`
    );

    allAlerts = Array.isArray(response.items) ? response.items : [];
    total = response.total ?? 0;
    totalPages = response.total_pages ?? 0;
    loaded = true;
    dataStatus = 'success';

    render();
  } catch (error) {
    allAlerts = [];
    total = 0;
    totalPages = 0;
    dataStatus = 'error';
    dataError = error.message || 'Não foi possível carregar os casos.';
    render();
  }
}

  function createElement(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = String(text);
    return el;
  }
  function formatDate(input) {
    if (!input) return '—';
    const source = String(input);
    if (/^\d{4}-\d{2}-\d{2}$/.test(source)) {
      const [year,month,day] = source.split('-');
      return `${day}/${month}/${year}`;
    }
    return source;
  }
  function appendEmptyRow(title, subtitle) {
    const tr = createElement('tr');
    const td = createElement('td','empty-row queue-empty');
    td.colSpan = 6;
    td.append(createElement('span','', '▤'), createElement('strong','',title),createElement('small','',subtitle));
    tr.append(td);
    tbody.append(tr);
  }
    function openCaseDetails(item) {
    $('#details-student-name').textContent =
      valueOf(item, 'student_name') || 'Não informado';

    $('#details-enrollment').textContent =
      valueOf(item, 'enrollment_code') || '—';

    $('#details-class').textContent =
      valueOf(item, 'class_name') || '—';

    $('#details-title').textContent =
      valueOf(item, 'title') || 'Caso sem título';

    $('#details-description').textContent =
      valueOf(item, 'description') || 'Sem descrição disponível.';

    const priority = valueOf(item, 'priority') || 'Não definida';
    const status = valueOf(item, 'status') || 'Não definido';
    const priorityNode = $('#details-priority');
    const statusNode = $('#details-status');

    priorityNode.textContent = priority;
    priorityNode.className = `case-details-badge ${
      ['alta', 'critica'].includes(normalize(priority))
        ? 'priority-high'
        : normalize(priority) === 'media'
          ? 'priority-medium'
          : 'priority-low'
    }`;

    statusNode.textContent = status;
    statusNode.className = `case-details-badge ${
      ['completed', 'concluido', 'concluida'].includes(normalize(status))
        ? 'status-completed'
        : ['in_progress', 'em andamento', 'em-andamento'].includes(normalize(status))
          ? 'status-progress'
          : 'status-pending'
    }`;

    detailsModal.hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeCaseDetails() {
    detailsModal.hidden = true;
    document.body.style.overflow = '';
  }

  $('#case-details-close').addEventListener('click', closeCaseDetails);
  $('#case-details-close-footer').addEventListener('click', closeCaseDetails);

  detailsModal.addEventListener('click', (event) => {
    if (event.target === detailsModal) closeCaseDetails();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !detailsModal.hidden) {
      closeCaseDetails();
    }
  });
  function appendAlert(item) {
    const tr = createElement('tr');

    const name = valueOf(item, 'student_name') || 'Não informado';
    const enrollment = valueOf(item, 'enrollment_code');
    const className = valueOf(item, 'class_name');
    const title = valueOf(item, 'title') || 'Caso sem título';
    const priority = normalize(valueOf(item, 'priority'));
    const status = normalize(valueOf(item, 'status'));

    // Aluno
    const studentCell = createElement('td');
    const student = createElement('div', 'queue-student');
    const initials = name
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => word.charAt(0))
      .join('')
      .toUpperCase();

    student.append(createElement('span', 'queue-initials', initials));
    student.append(createElement('div'));

    student.lastChild.append(
      createElement('strong', '', name),
      createElement(
        'small',
        '',
        enrollment || 'Matrícula não disponível'
      )
    );

    studentCell.append(student);
    tr.append(studentCell);

    // Turma
    tr.append(createElement('td', '', className || '—'));

    // Título do caso
    tr.append(createElement('td', '', title));

    // Prioridade
    const priorityCell = createElement('td');
    const priorityLabels = {
      baixa: 'Baixa',
      media: 'Média',
      alta: 'Alta',
      critica: 'Crítica',
    };

    priorityCell.append(
      createElement(
        'span',
        `queue-status ${priority}`,
        priorityLabels[priority] || 'Não definida'
      )
    );
    tr.append(priorityCell);

    // Status
    const statusCell = createElement('td');
    const statusLabels = {
      pending: 'Pendente',
      in_progress: 'Em andamento',
      completed: 'Concluído',
    };

    statusCell.append(
      createElement(
        'span',
        `queue-status ${status}`,
        statusLabels[status] || 'Não definido'
      )
    );
    tr.append(statusCell);

    // Ação — por enquanto, sem link até definirmos a tela de detalhes do caso
    const actionCell = createElement('td');
    const action = createElement('button', 'queue-action', 'Detalhes');
    action.type = 'button';
    action.addEventListener('click', () => openCaseDetails(item));  
    actionCell.append(action);
    tr.append(actionCell);

    tbody.append(tr);
  }
 function render() {
  updateTotals();

  const pageCount = Math.max(1, totalPages);
  tbody.replaceChildren();

  if (dataStatus === 'loading') {
    appendEmptyRow(
      'Carregando casos…',
      'Aguarde a resposta do serviço de acompanhamento.'
    );
  } else if (dataStatus === 'error') {
    appendEmptyRow(
      'Não foi possível carregar os casos',
      dataError || 'Tente novamente quando o serviço estiver disponível.'
    );
  } else if (!loaded || total === 0) {
    appendEmptyRow(
      'Nenhum caso encontrado',
      'Tente outro termo ou altere o filtro.'
    );
  } else {
    allAlerts.forEach(appendAlert);
  }

  $('#results-summary').textContent =
    dataStatus === 'loading' ? 'Carregando casos…' :
    dataStatus === 'error' ? 'Erro ao carregar casos' :
    `${total.toLocaleString('pt-BR')} caso(s) encontrado(s)`;

  const pagination = $('#queue-pagination');
  pagination.hidden = !loaded || total === 0 || totalPages <= 1;

  if (!pagination.hidden) {
    const start = (page - 1) * pageSize + 1;
    const end = Math.min(page * pageSize, total);

    $('#page-summary').textContent =
      `Mostrando ${start} a ${end} de ${total.toLocaleString('pt-BR')}`;
    $('#page-number').textContent = `Página ${page} de ${pageCount}`;
    $('#page-prev').disabled = page <= 1;
    $('#page-next').disabled = page >= pageCount;
  }
}
 tabs.forEach((tab) => tab.addEventListener('click', () => {
  selectedFilter = tab.dataset.filter;
  page = 1;

  tabs.forEach((item) => {
    const active = item === tab;
    item.classList.toggle('active', active);
    item.setAttribute('aria-pressed', String(active));
  });

  loadCases();
}));

search.addEventListener('input', () => {
  page = 1;
  loadCases();
});

$('#show-all').addEventListener('click', () => {
  search.value = '';
  selectedFilter = 'todos';
  page = 1;

  tabs.forEach((tab) => {
    const active = tab.dataset.filter === 'todos';
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-pressed', String(active));
  });

  loadCases();
  $('#lista-alertas').scrollIntoView({ behavior: 'smooth', block: 'start' });
});

$('#page-prev').addEventListener('click', () => {
  if (page > 1) {
    page--;
    loadCases();
  }
});

$('#page-next').addEventListener('click', () => {
  if (page < totalPages) {
    page++;
    loadCases();
  }
});
  search.addEventListener('input', () => {page=1;render();});
  $('#show-all').addEventListener('click', () => {
    tabs.find((tab) => tab.dataset.filter === 'todos').click();
    search.value = '';
    render();
    $('#lista-alertas').scrollIntoView({behavior:'smooth',block:'start'});
  });
  $('#page-prev').addEventListener('click', () => {page--;render();});
  $('#page-next').addEventListener('click', () => {page++;render();});
  // Integração futura: lista com {nome, matricula, turma, escola, sinal, data, nivel, novo, quedaRecente}.
  window.EduAlertaFila = Object.freeze({
    setCarregando() {allAlerts=[];loaded=false;dataStatus='loading';dataError='';window.EduAlertaNotificacoes?.setNotificacoes([]);render();},
    setErro(error) {allAlerts=[];loaded=false;dataStatus='error';dataError=String(error||'Tente novamente quando o serviço estiver disponível.');window.EduAlertaNotificacoes?.setErro(dataError);render();},
    setAlertas(items) {
      if (!Array.isArray(items)) throw new TypeError('setAlertas espera uma lista de alertas.');
      allAlerts = items.filter((item) => item && typeof item === 'object');
      loaded = true;
      dataStatus = 'success';
      dataError = '';
      page = 1;
      render();
      window.EduAlertaNotificacoes?.setNotificacoes(allAlerts.map((item) => ({
        tipo:'frequencia',
        titulo:valueOf(item,'sinal','motivo') || 'Alerta de frequência',
        descricao:[valueOf(item,'nome','aluno'),valueOf(item,'escola'),valueOf(item,'nivel','risco')].filter(Boolean).join(' · ') || 'Alerta recebido do serviço escolar.',
        data:formatDate(valueOf(item,'data')),
        studentId:valueOf(item,'studentId','alunoId','estudanteId','idEstudante','matricula'),
        lida:item.lida === true || item.read === true
      })));
    }
  });
  loadCases();
})();
