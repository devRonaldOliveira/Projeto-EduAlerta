// Prévia de interface. Não há autenticação nem dados de estudantes fictícios.
const toggleSidebar = document.querySelector('#toggle-sidebar');
const sidebar = document.querySelector('#sidebar');
const toast = document.querySelector('#toast');
let toastTimeout;
function showMessage(message) {
  toast.textContent = message;
  toast.hidden = false;
  window.clearTimeout(toastTimeout);
  toastTimeout = window.setTimeout(() => { toast.hidden = true; }, 4200);
}
function closeMenus(except = null) {
  for (const [buttonId,panelId] of [['notifications-button','notifications-panel'], ['account-button','account-panel']]) {
    if (panelId === except) continue;
    document.getElementById(panelId).hidden = true;
    document.getElementById(buttonId).setAttribute('aria-expanded','false');
  }
}
for (const [buttonId,panelId] of [['notifications-button','notifications-panel'], ['account-button','account-panel']]) {
  document.getElementById(buttonId).addEventListener('click', (event) => {
    event.stopPropagation();
    const panel = document.getElementById(panelId);
    const willOpen = panel.hidden;
    closeMenus();
    panel.hidden = !willOpen;
    document.getElementById(buttonId).setAttribute('aria-expanded', String(willOpen));
  });
}
document.addEventListener('click', (event) => {
  if (!event.target.closest('.dropdown-wrap')) closeMenus();
  if (window.innerWidth <= 740 && !sidebar.contains(event.target) && event.target !== toggleSidebar && sidebar.classList.contains('is-open')) {
    sidebar.classList.remove('is-open');
    toggleSidebar.setAttribute('aria-expanded', 'false');
  }
});
toggleSidebar.addEventListener('click', () => {
  const isOpen = sidebar.classList.toggle('is-open');
  toggleSidebar.setAttribute('aria-expanded', String(isOpen));
  toggleSidebar.setAttribute('aria-label', isOpen ? 'Fechar navegação' : 'Abrir navegação');
});
document.querySelectorAll('[data-future]').forEach((control) => {
  control.addEventListener('click', () => showMessage(`A seção “${control.dataset.future}” será adicionada nas próximas etapas do EduAlerta.`));
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    closeMenus();sidebar.classList.remove('is-open');toggleSidebar.setAttribute('aria-expanded','false');
  }
});

const periodStart = document.querySelector('#period-start');
const periodEnd = document.querySelector('#period-end');
const periodFeedback = document.querySelector('#dashboard-period-feedback');
const metricFormat = (value, percent = false) => {
  if (value === undefined || value === null || value === '' || !Number.isFinite(Number(value))) return '—';
  const formatted = Number(value).toLocaleString('pt-BR',{maximumFractionDigits:1});
  return percent ? `${formatted}%` : formatted;
};
function applyPeriod() {
  periodFeedback.hidden = false;
  periodFeedback.removeAttribute('data-error');
  if ((periodStart.value && !periodEnd.value) || (!periodStart.value && periodEnd.value)) {
    periodFeedback.textContent = 'Informe as duas datas para aplicar um período.';
    periodFeedback.dataset.error = 'true';
    return;
  }
  if (periodStart.value && periodEnd.value && periodStart.value > periodEnd.value) {
    periodFeedback.textContent = 'A data inicial deve ser anterior ou igual à data final.';
    periodFeedback.dataset.error = 'true';
    periodEnd.focus();
    return;
  }
  const period = {inicio:periodStart.value || null,fim:periodEnd.value || null};
  document.dispatchEvent(new CustomEvent('edualerta:dashboard-filter',{detail:period}));
  loadDashboardData(period);
  periodFeedback.textContent = period.inicio ? 'Período aplicado; os indicadores dependem dos dados do serviço.' : 'Filtro de período removido; aguardando dados do serviço.';
}
document.querySelector('#apply-period').addEventListener('click',applyPeriod);
document.querySelector('#clear-period').addEventListener('click',() => {
  periodStart.value = '';
  periodEnd.value = '';
  periodFeedback.hidden = true;
  periodFeedback.removeAttribute('data-error');
  applyPeriod();
});
for (const input of [periodStart,periodEnd]) input.addEventListener('change',() => {
  periodFeedback.hidden = true;
  periodFeedback.removeAttribute('data-error');
});

function renderDashboardStudents(items) {
  const body = document.querySelector('#dashboard-students-body');
  body.replaceChildren();
  if (!items.length) {
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.className = 'empty-row';
    cell.colSpan = 5;
    const title = document.createElement('strong');
    title.textContent = 'Nenhum estudante para exibir';
    const description = document.createElement('small');
    description.textContent = 'Não há estudantes para o período recebido.';
    cell.append(title,description);
    row.append(cell);
    body.append(row);
    return;
  }
  for (const student of items) {
    const row = document.createElement('tr');
    const name = String(student.nome ?? student.aluno ?? student.name ?? 'Nome indisponível');
    for (const [index, value] of [
      name,
      student.turma ?? student.className ?? '—',
      metricFormat(student.frequencia ?? student.attendance,true),
      student.situacao ?? student.status ?? '—'
    ].entries()) {
      const cell = document.createElement('td');
      if (index === 3) {
        const situation = String(value).trim().toLowerCase();
        const situationClass = situation.includes('alert') ? 'alerta' : situation.includes('aten') ? 'atencao' : situation.includes('regular') ? 'regular' : '';
        if (situationClass) cell.className = `dashboard-student-risk ${situationClass}`;
      }
      cell.textContent = String(value);
      row.append(cell);
    }
    const action = document.createElement('td');
    const id = student.id ?? student.studentId ?? student.alunoId ?? student.matricula;
    if (id !== undefined && id !== null && String(id).trim()) {
      const link = document.createElement('a');
      link.className = 'dashboard-student-profile';
      link.href = `perfil-aluno.html?id=${encodeURIComponent(String(id))}`;
      link.textContent = 'Ver perfil';
      action.append(link);
    } else {
      action.textContent = 'Perfil indisponível';
    }
    row.append(action);
    body.append(row);
  }
}

function renderDashboardDistributionLegacy(distribution = {}) {
  const list = document.querySelector('.level-list');
  if (list && list.querySelectorAll('.level-row').length < 4) {
    const row = document.createElement('div');
    row.className = 'level-row';
    row.innerHTML = '<span class="legend-dot no-data"></span><span>Sem dados</span><strong>—</strong>';
    list.append(row);
  }
  const rows = document.querySelectorAll('.level-row');
  const values = [distribution.Regular, distribution['Atenção'], distribution.Alerta, distribution['Sem dados']];
  rows.forEach((row,index) => {
    const target = row.querySelector('strong');
    if (target) target.textContent = metricFormat(values[index]);
  });
}

function renderDashboardTimelineLegacy(points = []) {
  const chart = document.querySelector('.empty-chart');
  const tag = document.querySelector('.trend-panel .panel-tag');
  chart.replaceChildren();
  if (!points.length) {
    chart.className = 'empty-chart';
    const empty = document.createElement('div');
    empty.className = 'empty-content';
    empty.innerHTML = '<div class="empty-glyph" aria-hidden="true">⌁</div><strong>Sem registros no período</strong><p>A frequência aparecerá quando houver dados para as datas selecionadas.</p>';
    chart.append(empty);
    if (tag) tag.textContent = 'Sem dados';
    return;
  }
  chart.className = 'empty-chart dashboard-chart';
  const grid = document.createElement('div');
  grid.className = 'chart-grid';
  for (let index=0; index<4; index+=1) grid.append(document.createElement('span'));
  const bars = document.createElement('div');
  bars.className = 'dashboard-chart-bars';
  for (const point of points) {
    const value = Number(point.attendance_percentage);
    const slot = document.createElement('div');
    slot.className = 'dashboard-chart-slot';
    const bar = document.createElement('div');
    bar.className = 'dashboard-chart-bar';
    const height = Number.isFinite(value) ? Math.max(0,Math.min(100,value)) : 0;
    bar.style.height = `${height}%`;
    bar.title = `${point.record_date}: ${metricFormat(value,true)}`;
    slot.append(bar);
    const label = document.createElement('small');
    label.textContent = String(point.record_date || '').slice(5);
    slot.append(label);
    bars.append(slot);
  }
  chart.append(grid,bars);
  if (tag) tag.textContent = `${points.length} dia(s)`;
}

// Renderização visual do protótipo: linha SVG e barras horizontais.
function formatDashboardDate(value) {
  const match=String(value||'').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[3]}/${match[2]}` : String(value||'');
}

function renderDashboardDistribution(distribution = {}, totalStudents = 0) {
  const list = document.querySelector('.level-list');
  if (!list) return;
  while (list.querySelectorAll('.level-row').length < 4) {
    const row = document.createElement('div');
    row.className = 'level-row';
    list.append(row);
  }
  const entries = [
    ['Regular','regular'],
    ['Atenção','attention'],
    ['Alerta','alert'],
    ['Sem dados','no-data']
  ];
  const total = Number(totalStudents);
  list.querySelectorAll('.level-row').forEach((row,index) => {
    const [label,key] = entries[index];
    const count = Number(distribution[label]);
    const percentage = total > 0 && Number.isFinite(count) ? (count / total) * 100 : null;
    row.className = `level-row level-bar-row ${key}`;
    row.replaceChildren();
    const name = document.createElement('span');
    name.className = 'level-label';
    name.textContent = label;
    const track = document.createElement('span');
    track.className = 'level-bar-track';
    const fill = document.createElement('span');
    fill.className = 'level-bar-fill';
    fill.style.width = `${percentage === null ? 0 : Math.max(0,Math.min(100,percentage))}%`;
    track.append(fill);
    const value = document.createElement('strong');
    value.className = 'level-percentage';
    value.textContent = percentage === null ? '—' : metricFormat(percentage,true);
    value.setAttribute('aria-label',`${label}: ${value.textContent}`);
    row.append(name,track,value);
  });
}

function renderDashboardTimeline(points = []) {
  const chart = document.querySelector('.empty-chart');
  const tag = document.querySelector('.trend-panel .panel-tag');
  chart.replaceChildren();
  if (!points.length) {
    chart.className = 'empty-chart';
    const empty = document.createElement('div');
    empty.className = 'empty-content';
    empty.innerHTML = '<div class="empty-glyph" aria-hidden="true">⌁</div><strong>Sem registros no período</strong><p>A frequência aparecerá quando houver dados para as datas selecionadas.</p>';
    chart.append(empty);
    if (tag) tag.textContent = 'Sem dados';
    return;
  }
  const width = 760;
  const height = 250;
  const padding = {top:18,right:18,bottom:30,left:34};
  const innerWidth = width-padding.left-padding.right;
  const innerHeight = height-padding.top-padding.bottom;
  const values = points.map((point)=>Number(point.attendance_percentage)).filter(Number.isFinite);
  if (!values.length) return renderDashboardTimeline([]);
  const minValue=Math.min(...values);
  const maxValue=Math.max(...values);
  const span=Math.max(10,maxValue-minValue);
  let yMin=Math.max(0,Math.floor((minValue-span*.2)/5)*5);
  let yMax=Math.min(100,Math.ceil((maxValue+span*.2)/5)*5);
  if (yMax-yMin<10) {
    yMin=Math.max(0,Math.min(90,Math.floor(((minValue+maxValue)/2-5)/5)*5));
    yMax=Math.min(100,yMin+10);
    yMin=Math.max(0,yMax-10);
  }
  const range=yMax-yMin;
  const x = (index) => padding.left+(points.length===1 ? innerWidth/2 : index*innerWidth/(points.length-1));
  const y = (value) => padding.top+innerHeight-((Math.max(yMin,Math.min(yMax,value))-yMin)/range)*innerHeight;
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.classList.add('dashboard-line-chart');
  svg.setAttribute('viewBox',`0 0 ${width} ${height}`);
  svg.setAttribute('role','img');
  svg.setAttribute('aria-label','Evolução da frequência no período selecionado');
  const ticks=4;
  for (let index=0; index<=ticks; index+=1) {
    const tick=yMin+(range*index/ticks);
    const line = document.createElementNS('http://www.w3.org/2000/svg','line');
    line.setAttribute('x1',padding.left);line.setAttribute('x2',width-padding.right);
    line.setAttribute('y1',y(tick));line.setAttribute('y2',y(tick));line.classList.add('dashboard-chart-grid-line');svg.append(line);
    const label=document.createElementNS('http://www.w3.org/2000/svg','text');
    label.setAttribute('x',padding.left-8);label.setAttribute('y',y(tick)+4);label.setAttribute('text-anchor','end');label.classList.add('dashboard-chart-axis-label');label.textContent=metricFormat(tick,true);svg.append(label);
  }
  const linePoints = points.map((point,index)=>`${x(index)},${y(Number(point.attendance_percentage)||0)}`).join(' ');
  const area = document.createElementNS('http://www.w3.org/2000/svg','polygon');
  area.setAttribute('points',`${padding.left},${height-padding.bottom} ${linePoints} ${width-padding.right},${height-padding.bottom}`);area.classList.add('dashboard-chart-area');svg.append(area);
  const line = document.createElementNS('http://www.w3.org/2000/svg','polyline');
  line.setAttribute('points',linePoints);line.classList.add('dashboard-chart-line');svg.append(line);
  const labelStep=Math.max(1,Math.ceil(points.length/8));
  points.forEach((point,index)=>{
    const value=Number(point.attendance_percentage);
    if (!Number.isFinite(value)) return;
    const circle=document.createElementNS('http://www.w3.org/2000/svg','circle');
    circle.setAttribute('cx',x(index));circle.setAttribute('cy',y(value));circle.setAttribute('r','4.5');circle.classList.add('dashboard-chart-point');
    circle.setAttribute('tabindex','0');circle.setAttribute('aria-label',`${point.record_date}: ${metricFormat(value,true)}`);
    const title=document.createElementNS('http://www.w3.org/2000/svg','title');title.textContent=`${formatDashboardDate(point.record_date)}: ${metricFormat(value,true)}`;circle.append(title);svg.append(circle);
    if (index%labelStep===0 || index===points.length-1) {
      const label=document.createElementNS('http://www.w3.org/2000/svg','text');label.setAttribute('x',x(index));label.setAttribute('y',height-8);label.setAttribute('text-anchor','middle');label.classList.add('dashboard-chart-axis-label');label.textContent=formatDashboardDate(point.record_date);svg.append(label);
    }
  });
  chart.className='empty-chart dashboard-line-container';chart.append(svg);
  if (tag) tag.textContent=`${points.length} dia(s)`;
}

function setDashboardData(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new TypeError('setDados espera um objeto com resumo e estudantes.');
  }
  const summary = payload.resumo && typeof payload.resumo === 'object' ? payload.resumo : payload;
  const values = [
    ['metric-students',summary.alunosAtivos ?? summary.totalAlunos ?? summary.totalEstudantes],
    ['metric-attendance',summary.frequenciaMedia ?? summary.mediaFrequencia,true],
    ['metric-regular',summary.estudantesRegulares ?? summary.regulares],
    ['metric-attention',summary.estudantesEmAtencao ?? summary.emAtencao],
    ['metric-risk',summary.estudantesEmAlerta ?? summary.emAlerta ?? summary.altoRisco],
    ['metric-pending',summary.acompanhamentosPendentes ?? summary.pendentes]
  ];
  for (const [id,value,isPercent] of values) {
    const target = document.getElementById(id);
    target.textContent = metricFormat(value,isPercent);
    target.setAttribute('aria-label',target.textContent === '—' ? 'Dado não disponível' : target.textContent);
  }
  const students = payload.alunos ?? payload.estudantes;
  if (students !== undefined && !Array.isArray(students)) throw new TypeError('alunos/estudantes precisa ser uma lista.');
  if (Array.isArray(students)) renderDashboardStudents(students);
  renderDashboardDistribution(payload.distribuicao || summary.distribution || {},summary.alunosAtivos ?? summary.totalAlunos ?? summary.totalEstudantes ?? summary.total_students);
  renderDashboardTimeline(payload.tendencia ?? payload.timeline ?? []);
  const apiState = document.querySelector('#dashboard-api-state');
  apiState.textContent = 'Dados recebidos do adaptador de API.';
  apiState.removeAttribute('data-error');
}
window.EduAlertaDashboard = Object.freeze({
  setDados: setDashboardData,
  setCarregando() {
    ['metric-students','metric-attendance','metric-regular','metric-attention','metric-risk','metric-pending'].forEach(id=>{
      const metric=document.getElementById(id);
      metric.textContent='—';
      metric.setAttribute('aria-label','Dado não disponível');
    });
    renderDashboardStudents([]);
    renderDashboardDistribution({});
    renderDashboardTimeline([]);
    const apiState = document.querySelector('#dashboard-api-state');
    apiState.textContent = 'Carregando indicadores…';
    apiState.removeAttribute('data-error');
  },
  setErro(message) {
    ['metric-students','metric-attendance','metric-regular','metric-attention','metric-risk','metric-pending'].forEach(id=>{
      const metric=document.getElementById(id);
      metric.textContent='—';
      metric.setAttribute('aria-label','Dado não disponível');
    });
    renderDashboardStudents([]);
    renderDashboardDistribution({});
    renderDashboardTimeline([]);
    const apiState = document.querySelector('#dashboard-api-state');
    apiState.textContent = String(message || 'Não foi possível carregar os indicadores.');
    apiState.dataset.error = 'true';
  }
});
if (window.EDUALERTA_DASHBOARD_DATA) setDashboardData(window.EDUALERTA_DASHBOARD_DATA);

let dashboardRequestId = 0;
const dashboardQuery = (period = {}) => {
  const params = new URLSearchParams();
  if (period.inicio) params.set('start_date',period.inicio);
  if (period.fim) params.set('end_date',period.fim);
  return params.toString();
};

async function loadAllStudents() {
  const all = [];
  let page = 1;
  let totalPages = 1;
  do {
    const query = new URLSearchParams({page:String(page),page_size:'100',is_active:'true'});
    const response = await window.EduAlertaAPI.get(`/students?${query}`);
    all.push(...(Array.isArray(response.items) ? response.items : []));
    totalPages = Number(response.total_pages) || 0;
    page += 1;
  } while (page <= totalPages);
  return all;
}

function buildAttentionStudents(alertResponse, students) {
  const classes = new Map(students.map((student)=>[student.id,student.class_name]));
  const unique = new Map();
  for (const item of (alertResponse?.items || [])) {
    const classification = item.classification;
    const consecutiveRisk = Number(item.consecutive_absence_records) >= 5;
    if (!['Atenção','Alerta'].includes(classification) && !consecutiveRisk) continue;
    if (unique.has(item.student_id)) continue;
    unique.set(item.student_id,{
      id:item.student_id,
      name:item.student_name,
      turma:classes.get(item.student_id) || (item.class_id ? `Turma ${item.class_id}` : null),
      frequencia:item.attendance_percentage,
      situacao:classification === 'Regular' && consecutiveRisk ? 'Alerta' : classification
    });
  }
  return [...unique.values()];
}

async function loadDashboardData(period = {}) {
  if (!window.EduAlertaAPI) {
    window.EduAlertaDashboard.setErro('Cliente da API não carregado.');
    return;
  }
  const requestId = ++dashboardRequestId;
  window.EduAlertaDashboard.setCarregando();
  try {
    const query = dashboardQuery(period);
    const [summary,timeline,alerts,pending,students] = await Promise.all([
      window.EduAlertaAPI.get(`/attendance/summary${query ? `?${query}` : ''}`),
      window.EduAlertaAPI.get(`/attendance/timeline${query ? `?${query}` : ''}`),
      window.EduAlertaAPI.get(`/attendance/alerts${query ? `?${query}` : ''}`),
      window.EduAlertaAPI.get('/follow-up-cases?status=pending&page=1&page_size=1'),
      loadAllStudents()
    ]);
    if (requestId !== dashboardRequestId) return;
    window.EduAlertaDashboard.setDados({
      resumo:{
        totalEstudantes:summary.total_students,
        frequenciaMedia:summary.attendance_percentage,
        estudantesRegulares:summary.distribution?.Regular,
        estudantesEmAtencao:summary.distribution?.['Atenção'],
        estudantesEmAlerta:summary.distribution?.Alerta,
        acompanhamentosPendentes:pending.total,
        distribution:summary.distribution
      },
      distribuicao:summary.distribution,
      tendencia:timeline.points,
      alunos:buildAttentionStudents(alerts,students)
    });
    const state = document.querySelector('#dashboard-api-state');
    state.textContent = 'Indicadores atualizados pela API.';
  } catch (error) {
    if (requestId === dashboardRequestId) window.EduAlertaDashboard.setErro(error.message || 'Não foi possível carregar o dashboard.');
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const updateUserInformation = () => {
    const user = window.EduAlertaAuth?.user;

    if (!user) {
      return;
    }

    const userName = document.querySelector("#user-name");
    const userRole = document.querySelector("#user-role");
    const userAvatar = document.querySelector("#user-avatar");
    const userEmail = document.querySelector("#account-user-email");

    if (userName) {
      userName.textContent = user.name;
    }

    if (userRole) {
      userRole.textContent = user.role;
    }

    if (userAvatar) {
      userAvatar.textContent = user.name
        .split(" ")
        .filter(Boolean)
        .slice(0, 2)
        .map(name => name[0].toUpperCase())
        .join("");
    }

    if (userEmail) {
      userEmail.textContent = user.email;
    }
  };

  updateUserInformation();

  window.addEventListener("auth:authenticated", updateUserInformation);
  window.addEventListener('auth:authenticated',()=>loadDashboardData());
  if (window.EduAlertaAuth?.user) loadDashboardData();
});
