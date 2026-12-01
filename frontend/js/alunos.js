
// EduAlerta — Diretório de Alunos integrado à API.
// Endpoint utilizado: GET /students
(() => {
  'use strict';

  const $ = (selector) => document.querySelector(selector);

  const sidebar = $('#sidebar');
  const toggle = $('#toggle-sidebar');
  const toast = $('#toast');
  const search = $('#student-search');
  const schoolFilter = $('#school-filter');
  const classFilter = $('#class-filter');
  const riskFilter = $('#risk-filter');
  const tableBody = $('#students-body');
  const registrationDialog = $('#add-student-dialog');
  const registrationForm = $('#add-student-form');
  const queueDialog = $('#add-to-queue-dialog');
  const queueForm = $('#add-to-queue-form');
  const modalStudent = $('#modal-student');

  let schoolCatalog = new Map();
  let records = [];
  let loaded = false;
  let dataStatus = 'idle';
  let dataError = '';
  let page = 1;
  const pageSize = 10;
  let summary = {};
  let riskStatsStatus = 'idle';
  let serverTotal = 0;
  let serverTotalPages = 0;
  let searchTimeout;
  let requestSequence = 0;
  let toastTimeout;

  const normalize = (value) =>
    String(value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();

  const field = (object, ...keys) => {
    for (const key of keys) {
      if (object[key] !== undefined && object[key] !== null) {
        return String(object[key]);
      }
    }
    return '';
  };

  const getName = (item) => field(item, 'nome', 'aluno', 'name');
  const getSchool = (item) => field(item, 'escola', 'school');
  const getClass = (item) =>
    field(item, 'class_name', 'turma', 'classe', 'className');
  const getRegistration = (item) =>
    field(item, 'matricula', 'registro', 'enrollment_code');

  const getRisk = (item) =>
    field(item, 'risk', 'classification', 'risco', 'nivelRisco', 'nivel_risco');

  function riskKey(value) {
    const risk = normalize(value);

    if (['alto', 'alto risco', 'critico', 'critica', 'alerta'].includes(risk)) {
      return 'alto';
    }

    if (['atencao', 'em atencao', 'medio', 'medio risco'].includes(risk)) {
      return 'atencao';
    }

    if (['baixo', 'baixo risco', 'regular', 'normal'].includes(risk)) {
      return 'baixo';
    }

    return '';
  }

  const numberLabel = (value) =>
    Number.isFinite(value) && value >= 0
      ? Math.trunc(value).toLocaleString('pt-BR')
      : '—';

  function message(value) {
    toast.textContent = value;
    toast.hidden = false;

    clearTimeout(toastTimeout);

    toastTimeout = setTimeout(() => {
      toast.hidden = true;
    }, 4500);
  }

  function closeMenus() {
    for (const [buttonId, panelId] of [
      ['notifications-button', 'notifications-panel'],
      ['account-button', 'account-panel']
    ]) {
      $(`#${panelId}`).hidden = true;
      $(`#${buttonId}`).setAttribute('aria-expanded', 'false');
    }
  }

  function renderAuthenticatedHeader(user) {
    const name = String(user?.name || 'Nome não informado');
    const role = String(user?.role || 'Função não informada');
    const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('') || '—';
    const account = $('#account-button');
    account.querySelector('.avatar').textContent = initials;
    account.querySelector('.account-caption strong').textContent = name;
    account.querySelector('.account-caption small').textContent = role;
    const email = $('#account-panel p');
    if (email) email.textContent = String(user?.email || 'E-mail não informado');
  }

  for (const [buttonId, panelId] of [
    ['notifications-button', 'notifications-panel'],
    ['account-button', 'account-panel']
  ]) {
    $(`#${buttonId}`).addEventListener('click', (event) => {
      event.stopPropagation();

      const panel = $(`#${panelId}`);
      const open = panel.hidden;

      closeMenus();

      panel.hidden = !open;
      $(`#${buttonId}`).setAttribute('aria-expanded', String(open));
    });
  }

  toggle.addEventListener('click', () => {
    const open = sidebar.classList.toggle('is-open');

    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute(
      'aria-label',
      open ? 'Fechar navegação' : 'Abrir navegação'
    );
  });

  document.addEventListener('click', (event) => {
    if (!event.target.closest('.dropdown-wrap')) {
      closeMenus();
    }

    if (
      window.innerWidth <= 740 &&
      sidebar.classList.contains('is-open') &&
      !sidebar.contains(event.target) &&
      !toggle.contains(event.target)
    ) {
      sidebar.classList.remove('is-open');
      toggle.setAttribute('aria-expanded', 'false');
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      closeMenus();
      sidebar.classList.remove('is-open');
      toggle.setAttribute('aria-expanded', 'false');
    }
  });

  document.querySelectorAll('[data-future]').forEach((button) => {
    button.addEventListener('click', () => {
      message(
        `A seção “${button.dataset.future}” será adicionada nas próximas etapas do EduAlerta.`
      );
    });
  });

  function element(tag, className, text) {
    const result = document.createElement(tag);

    if (className) result.className = className;
    if (text !== undefined) result.textContent = String(text);

    return result;
  }

  // Frequência recebida do backend.
  function frequencyLabel(record) {
    const value = record.attendance_percentage;

    if (value === null || value === undefined || value === '') {
      return '—';
    }

    const percentage = Number(value);

    if (!Number.isFinite(percentage)) {
      return '—';
    }

    return `${percentage.toLocaleString('pt-BR', {
      maximumFractionDigits: 1
    })}%`;
  }

  // Pesquisa por nome e matrícula no backend.
  // Filtros de turma e risco continuam locais.
  function getFiltered() {
    return records.filter((record) => {
      const matchesSchool =
        !schoolFilter.value || getSchool(record) === schoolFilter.value;

      const matchesClass =
        !classFilter.value || getClass(record) === classFilter.value;

      const matchesRisk =
        !riskFilter.value || riskKey(getRisk(record)) === riskFilter.value;

      return matchesSchool && matchesClass && matchesRisk;
    });
  }

  function makeOptions(select, items, allLabel) {
    const current = select.value;

    select.replaceChildren();

    const first = element('option', '', allLabel);
    first.value = '';

    select.append(first);

    items.sort((a, b) => a.localeCompare(b, 'pt-BR')).forEach((value) => {
      const option = element('option', '', value);
      option.value = value;
      select.append(option);
    });

    if (items.includes(current)) {
      select.value = current;
    }
  }

  function syncSelects() {
    const schools = Array.from(
      new Set(records.map(getSchool).filter(Boolean))
    );

    const classes = Array.from(
      new Set(records.map(getClass).filter(Boolean))
    );

    makeOptions(schoolFilter, schools, 'Todas');
    makeOptions(classFilter, classes, 'Todas');

    modalStudent.replaceChildren();

    const placeholder = element('option', '', 'Selecione um aluno');
    placeholder.value = '';

    modalStudent.append(placeholder);

    records.forEach((record, index) => {
      const name = getName(record);

      if (!name) return;

      const option = element(
        'option',
        '',
        [name, getRegistration(record)].filter(Boolean).join(' · ')
      );

      option.value = String(index);
      modalStudent.append(option);
    });

    modalStudent.disabled = !records.length;
  }

  function syncStats() {
    const riskStatsReady = riskStatsStatus === 'success';
    const values = {
      'total-students': loaded ? serverTotal : NaN,
      'attention-students': riskStatsReady ? summary.emAtencao : NaN,
      'high-students': riskStatsReady ? summary.altoRisco : NaN
    };

    for (const [id, value] of Object.entries(values)) {
      const node = $(`#${id}`);

      node.textContent = numberLabel(value);

      node.setAttribute(
        'aria-label',
        Number.isFinite(value) ? String(value) : 'Dado indisponível'
      );
    }

    $('#students-api-status').textContent =
      dataStatus === 'loading'
        ? 'Carregando alunos…'
        : dataStatus === 'error'
          ? 'Não foi possível carregar os alunos'
          : riskStatsStatus === 'error'
            ? 'Indicadores indisponíveis'
          : loaded
            ? 'Informações atualizadas'
            : 'Os dados ainda não estão disponíveis';
  }

  function appendEmpty(title, subtitle) {
    const tr = element('tr');
    const cell = element('td', 'students-empty');

    // A tabela agora possui seis colunas.
    cell.colSpan = 6;

    cell.append(
      element('span', '', '▤'),
      element('strong', '', title),
      element('small', '', subtitle)
    );

    tr.append(cell);
    tableBody.append(tr);
  }

  function appendStudent(record) {
    const row = element('tr');

    const name = getName(record) || 'Nome indisponível';

    const student = element('td');
    const person = element('div', 'students-person');

    const initials = name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.slice(0, 1))
      .join('')
      .toUpperCase();

    person.append(
      element('span', 'students-avatar', initials),
      element('strong', '', name)
    );

    student.append(person);
    row.append(student);

    // Matrícula
    row.append(element('td', '', getRegistration(record) || '—'));

    // Turma: utiliza class_name retornado pela API.
    row.append(element('td', '', getClass(record) || '—'));

    // Frequência: utiliza attendance_percentage retornado pela API.
    row.append(element('td', '', frequencyLabel(record)));

    // Risco: utiliza risk retornado pela API.
    const risk = getRisk(record);
    const riskCell = element('td');

    riskCell.append(
      element(
        'span',
        `students-risk ${
          riskKey(risk) === 'alto'
            ? 'high'
            : riskKey(risk) === 'atencao'
              ? 'attention'
              : riskKey(risk) === 'baixo'
                ? 'low'
                : ''
        }`,
        risk || 'Sem dados'
      )
    );

    row.append(riskCell);

    // Ação
    const actionCell = element('td');

    const identifier = field(
      record,
      'id',
      'studentId',
      'alunoId',
      'matricula',
      'registro'
    );

    let action;

    if (identifier) {
      action = element('a', 'students-view', 'Ver perfil');
      action.href = `perfil-aluno.html?id=${encodeURIComponent(identifier)}`;
      action.setAttribute('aria-label', `Ver perfil de ${name}`);
    } else {
      action = element('button', 'students-view', 'Perfil indisponível');
      action.type = 'button';
      action.disabled = true;
      action.title =
        'O estudante não possui identificador para abrir o perfil.';
    }

    actionCell.append(action);
    row.append(actionCell);

    tableBody.append(row);
  }

  async function loadRiskStats(firstResponse, requestParams, currentRequest) {
    const firstPage = Number(firstResponse.page) || 1;
    const totalPages = Number(firstResponse.total_pages) || 0;
    const allRecords = [...firstResponse.items];
    const remainingPages = [];

    for (let pageNumber = 1; pageNumber <= totalPages; pageNumber += 1) {
      if (pageNumber !== firstPage) remainingPages.push(pageNumber);
    }

    const responses = await Promise.all(
      remainingPages.map((pageNumber) => {
        const params = new URLSearchParams(requestParams);
        params.set('page', String(pageNumber));
        return window.EduAlertaAPI.get(`/students?${params.toString()}`);
      })
    );

    if (currentRequest !== requestSequence) return null;

    for (const response of responses) {
      if (!response || !Array.isArray(response.items)) {
        throw new Error('A resposta de uma página adicional não contém a lista esperada em "items".');
      }
      allRecords.push(...response.items);
    }

    if (allRecords.length !== Number(firstResponse.total)) {
      throw new Error('Não foi possível carregar todos os registros para calcular os indicadores.');
    }

    return allRecords.reduce(
      (counts, record) => {
        const risk = riskKey(getRisk(record));
        if (risk === 'atencao') counts.emAtencao += 1;
        if (risk === 'alto') counts.altoRisco += 1;
        return counts;
      },
      {emAtencao: 0, altoRisco: 0}
    );
  }

  // Consulta a API e recebe somente os registros da página solicitada.
  async function loadStudents() {
    if (!window.EduAlertaAPI) {
      window.EduAlertaAlunos.setErro(
        'O cliente da API não foi carregado.'
      );
      return;
    }

    const currentRequest = ++requestSequence;

    dataStatus = 'loading';
    dataError = '';

    render();

    const params = new URLSearchParams({
      page: String(page),
      page_size: String(pageSize)
    });

    const searchValue = search.value.trim();

    if (searchValue) {
      params.set('search', searchValue);
    }

    try {
      const response = await window.EduAlertaAPI.get(
        `/students?${params.toString()}`
      );

      if (currentRequest !== requestSequence) return;

      if (!response || !Array.isArray(response.items)) {
        throw new Error(
          'A resposta da API não contém a lista esperada em "items".'
        );
      }

      records = response.items;

      serverTotal = Number(response.total) || 0;
      serverTotalPages = Number(response.total_pages) || 0;

      page = Number(response.page) || page;

      summary = {};
      riskStatsStatus = 'loading';
      loaded = true;
      dataStatus = 'success';
      dataError = '';

      syncSelects();
      updateRegistrationCatalog();

      render();

      try {
        const stats = await loadRiskStats(response, params, currentRequest);
        if (stats) {
          summary = stats;
          riskStatsStatus = 'success';
        }
      } catch (error) {
        summary = {};
        riskStatsStatus = 'error';
        console.error('Erro ao calcular indicadores de risco:', error);
      }

      if (currentRequest !== requestSequence) return;
      render();
    } catch (error) {
      if (currentRequest !== requestSequence) return;

      console.error('Erro ao consultar estudantes:', error);

      records = [];
      serverTotal = 0;
      serverTotalPages = 0;
      summary = {};
      riskStatsStatus = 'error';

      loaded = false;
      dataStatus = 'error';
      dataError =
        error?.message || 'Erro inesperado ao consultar estudantes.';

      syncSelects();
      updateRegistrationCatalog();

      render();
    }
  }

  function render() {
    syncStats();

    const filtered = getFiltered();

    tableBody.replaceChildren();

    if (dataStatus === 'loading' && !loaded) {
      appendEmpty(
        'Carregando alunos…',
        'Aguarde a resposta do serviço de alunos.'
      );
    } else if (dataStatus === 'error') {
      appendEmpty(
        'Não foi possível carregar os alunos',
        dataError || 'Tente novamente quando o serviço estiver disponível.'
      );
    } else if (!loaded) {
      appendEmpty(
        'Ainda não há alunos para exibir',
        'Quando as informações estiverem disponíveis, a lista aparecerá aqui.'
      );
    } else if (!filtered.length) {
      appendEmpty(
        'Nenhum aluno encontrado',
        'Tente outra busca ou altere os filtros.'
      );
    } else {
      filtered.forEach(appendStudent);
    }

    $('#result-count').textContent =
      dataStatus === 'loading' && !loaded
        ? 'Carregando alunos…'
        : dataStatus === 'error'
          ? 'Erro ao carregar'
          : !loaded
            ? 'Os dados ainda não estão disponíveis'
            : `${serverTotal.toLocaleString('pt-BR')} aluno(s) no total`;

    const pagination = $('#students-pagination');

    pagination.hidden = !loaded || serverTotal === 0;

    if (!pagination.hidden) {
      const first = (page - 1) * pageSize + 1;
      const last = Math.min(page * pageSize, serverTotal);

      $('#students-page-summary').textContent =
        `Mostrando ${first} a ${last} de ${serverTotal.toLocaleString('pt-BR')} alunos`;

      $('#students-page-number').textContent =
        `Página ${page} de ${serverTotalPages}`;

      $('#students-prev').disabled =
        page <= 1 || dataStatus === 'loading';

      $('#students-next').disabled =
        page >= serverTotalPages || dataStatus === 'loading';
    }
  }

  // Pesquisa textual no backend, com pequeno atraso.
  search.addEventListener('input', () => {
    clearTimeout(searchTimeout);

    searchTimeout = setTimeout(() => {
      page = 1;
      loadStudents();
    }, 400);
  });

  [schoolFilter, classFilter, riskFilter].forEach((control) => {
    control.addEventListener('change', () => {
      page = 1;
      render();
    });
  });

  $('#clear-filters').addEventListener('click', () => {
    search.value = '';
    schoolFilter.value = '';
    classFilter.value = '';
    riskFilter.value = '';

    page = 1;

    clearTimeout(searchTimeout);
    loadStudents();
  });

  document.querySelectorAll('[data-stat-filter]').forEach((button) => {
    button.addEventListener('click', () => {
      riskFilter.value =
        button.dataset.statFilter === 'todos'
          ? ''
          : button.dataset.statFilter;

      page = 1;
      render();

      $('#directory-title').scrollIntoView({
        behavior: 'smooth',
        block: 'start'
      });
    });
  });

  $('#students-prev').addEventListener('click', () => {
    if (page > 1) {
      page--;
      loadStudents();
    }
  });

  $('#students-next').addEventListener('click', () => {
    if (page < serverTotalPages) {
      page++;
      loadStudents();
    }
  });

  function closeRegistrationDialog() {
    registrationDialog.close();
  }

  function closeQueueDialog() {
    queueDialog.close();
  }

  function updateRegistrationClasses() {
    const school = schoolCatalog.get(
      normalize($('#registration-school').value)
    );

    const classes = school ? school.classes : new Set();

    const datalist = $('#registration-classes');
    datalist.replaceChildren();

    Array.from(classes)
      .sort((a, b) => a.localeCompare(b, 'pt-BR'))
      .forEach((value) => {
        const option = element('option');
        option.value = value;
        datalist.append(option);
      });
  }

  function updateRegistrationCatalog(catalog = {}) {
    schoolCatalog = new Map();

    const addSchool = (name, classes = []) => {
      if (!name) return;

      const key = normalize(name);

      if (!schoolCatalog.has(key)) {
        schoolCatalog.set(key, {
          name,
          classes: new Set()
        });
      }

      const entry = schoolCatalog.get(key);

      for (const item of classes) {
        const className =
          typeof item === 'string'
            ? item
            : field(item, 'nome', 'turma', 'name');

        if (className) {
          entry.classes.add(className);
        }
      }
    };

    for (const record of records) {
      addSchool(getSchool(record), [getClass(record)]);
    }

    const schools = Array.isArray(catalog.escolas)
      ? catalog.escolas
      : [];

    for (const item of schools) {
      if (typeof item === 'string') {
        addSchool(item);
      } else if (item && typeof item === 'object') {
        addSchool(
          field(item, 'nome', 'name'),
          Array.isArray(item.turmas) ? item.turmas : []
        );
      }
    }

    const datalist = $('#registration-schools');
    datalist.replaceChildren();

    Array.from(schoolCatalog.values())
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
      .forEach((school) => {
        const option = element('option');
        option.value = school.name;
        datalist.append(option);
      });

    const classDatalist = $('#registration-classes');

    classDatalist.dataset.schoolOptions =
      'Atualizadas conforme a escola selecionada.';

    updateRegistrationClasses();
  }

  $('#add-student-button').addEventListener('click', () => {
    registrationForm.reset();

    $('#registration-year').value = String(
      new Date().getFullYear()
    );

    $('#registration-message').textContent =
      'Cadastro em prévia: os dados não serão gravados nem armazenados neste navegador.';

    updateRegistrationClasses();

    registrationDialog.showModal();
  });

  $('#add-to-queue-button').addEventListener('click', () => {
    queueForm.reset();

    $('#modal-message').textContent = records.length
      ? 'A inclusão depende da integração com o serviço de acompanhamento.'
      : 'Não há alunos disponíveis para selecionar no momento.';

    queueDialog.showModal();
  });

  $('#registration-school').addEventListener(
    'input',
    updateRegistrationClasses
  );

  $('#close-add-student').addEventListener(
    'click',
    closeRegistrationDialog
  );

  $('#cancel-student-registration').addEventListener(
    'click',
    closeRegistrationDialog
  );

  $('#close-add-to-queue').addEventListener(
    'click',
    closeQueueDialog
  );

  $('#cancel-add-to-queue').addEventListener(
    'click',
    closeQueueDialog
  );

  registrationDialog.addEventListener('click', (event) => {
    if (event.target === registrationDialog) {
      closeRegistrationDialog();
    }
  });

  queueDialog.addEventListener('click', (event) => {
    if (event.target === queueDialog) {
      closeQueueDialog();
    }
  });

  registrationForm.addEventListener('submit', (event) => {
    event.preventDefault();

    if (!registrationForm.reportValidity()) return;

    const formData = new FormData(registrationForm);
    const student = Object.fromEntries(formData.entries());

    document.dispatchEvent(
      new CustomEvent('edualerta:student-registration', {
        detail: student
      })
    );

    $('#registration-message').textContent =
      'Dados validados. O cadastro aguarda integração com o serviço de alunos; nada foi gravado.';
  });

  queueForm.addEventListener('submit', (event) => {
    event.preventDefault();

    if (!queueForm.reportValidity()) return;

    const record = records[Number(modalStudent.value)];

    if (!record) {
      $('#modal-message').textContent =
        'O estudante selecionado não está mais disponível na lista.';
      return;
    }

    const payload = {
      alunoId: field(record, 'id', 'studentId', 'alunoId'),
      aluno: record,
      motivo: $('#modal-reason').value,
      prioridade: queueForm.elements.prioridade.value,
      observacao: $('#modal-observation').value.trim()
    };

    document.dispatchEvent(
      new CustomEvent('edualerta:queue-add', {
        detail: payload
      })
    );

    $('#modal-message').textContent =
      'Inclusão preparada e aguardando o serviço de acompanhamento. Nenhuma alteração foi gravada.';
  });

  // Mantém a interface pública utilizada para integração futura.
  window.EduAlertaAlunos = Object.freeze({
    setCarregando() {
      records = [];
      summary = {};
      riskStatsStatus = 'loading';
      serverTotal = 0;
      serverTotalPages = 0;
      loaded = false;
      dataStatus = 'loading';
      dataError = '';

      syncSelects();
      updateRegistrationCatalog();
      render();
    },

    setErro(error) {
      records = [];
      summary = {};
      riskStatsStatus = 'error';
      serverTotal = 0;
      serverTotalPages = 0;
      loaded = false;
      dataStatus = 'error';
      dataError = String(
        error || 'Tente novamente quando o serviço estiver disponível.'
      );

      syncSelects();
      updateRegistrationCatalog();
      render();
    },

    // Aceita a resposta paginada retornada pelo GET /students.
    setAlunos(response) {
      if (
        !response ||
        typeof response !== 'object' ||
        !Array.isArray(response.items)
      ) {
        throw new TypeError(
          'setAlunos espera a resposta paginada da API, com a propriedade items.'
        );
      }

      records = response.items.filter(
        (item) =>
          item !== null &&
          typeof item === 'object' &&
          !Array.isArray(item)
      );

      serverTotal = Number(response.total) || records.length;
      serverTotalPages = Number(response.total_pages) || 0;
      page = Number(response.page) || 1;

      summary = {};
      riskStatsStatus = 'idle';
      loaded = true;
      dataStatus = 'success';
      dataError = '';

      syncSelects();
      updateRegistrationCatalog();
      render();
    }
  });

  syncSelects();
  updateRegistrationCatalog();

  $('#registration-year').value = String(
    new Date().getFullYear()
  );

  // auth.js dispara este evento depois de validar a sessão.
  window.addEventListener('auth:authenticated', () => {
    page = 1;
    loadStudents();
    renderAuthenticatedHeader(window.EduAlertaAuth?.user);
  });

  // Se a autenticação já estiver concluída, carrega imediatamente.
  if (window.EduAlertaAuth?.user) {
    renderAuthenticatedHeader(window.EduAlertaAuth.user);
    loadStudents();
  }

  render();
})();
