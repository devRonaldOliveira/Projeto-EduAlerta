// EduAlerta - Relatórios integrados à API.
(() => {
  'use strict';
  const $ = (selector) => document.querySelector(selector);
  const node = (tag, className = '', value) => { const element = document.createElement(tag); if (className) element.className = className; if (value !== undefined) element.textContent = String(value); return element; };
  const number = (value) => { if (value === undefined || value === null || value === '') return null; const parsed = Number(String(value).replace('%', '').replace(',', '.')); return Number.isFinite(parsed) ? parsed : null; };
  const fmt = (value) => number(value) === null ? '—' : number(value).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  const percent = (value) => number(value) === null ? '—' : `${number(value).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
  const unique = (values) => [...new Set(values.filter(Boolean).map(String))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const state = { classes: [], students: [], rows: [], resumo: {}, distribuicao: {}, evolucao: [], loading: false, error: null, requestId: 0 };
  const classFilter = $('#filter-class'), studentFilter = $('#filter-student'), periodFilter = $('#filter-period'), statusFilter = $('#filter-attendance-status');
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
  window.addEventListener('auth:authenticated', () => renderAuthenticatedHeader(window.EduAlertaAuth?.user));
  if (window.EduAlertaAuth?.user) renderAuthenticatedHeader(window.EduAlertaAuth.user);

  // Primeira versão para uma escola: remove controles e coluna que dependem de rede multi-escola.
  $('#filter-school')?.closest('.reports-filter-field')?.remove();
  $('.reports-kpi-schools')?.remove();
  statusFilter?.closest('.reports-filter-field')?.remove();
  $('.reports-table')?.querySelector('thead tr th:nth-child(2)')?.remove();
  const classChartTitle = $('#schools-title');
  if (classChartTitle) { const icon = classChartTitle.querySelector('svg'); classChartTitle.replaceChildren(icon, node('span', '', 'Frequência por turma')); }
  const trendSeries = $('#trend-series');
  if (trendSeries) { trendSeries.replaceChildren(Object.assign(node('option', '', 'Frequência média'), { value: 'frequencia' })); trendSeries.disabled = true; }
  $('#reports-data-state').textContent = 'Aguardando dados da API';
  $('#reports-footer').textContent = 'EduAlerta · Relatórios.';

  function queryString(parameters) { const params = new URLSearchParams(); for (const [key, value] of Object.entries(parameters)) if (value !== null && value !== undefined && value !== '') params.set(key, value); return params.toString(); }
  function setSelect(select, values, allLabel) {
    if (!select) return;
    const previous = select.value; select.replaceChildren(); select.append(Object.assign(node('option', '', allLabel), { value: '' }));
    for (const value of unique(values)) select.append(Object.assign(node('option', '', value), { value }));
    select.value = values.includes(previous) ? previous : '';
  }
  function configurePeriods() {
    if (!periodFilter) return;
    const today = new Date(), iso = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    const start = new Date(today.getFullYear(), today.getMonth(), 1), last30 = new Date(today); last30.setDate(last30.getDate() - 29);
    periodFilter.replaceChildren(Object.assign(node('option', '', 'Todos os períodos'), { value: '' }), Object.assign(node('option', '', 'Mês atual'), { value: `${iso(start)}|${iso(today)}` }), Object.assign(node('option', '', 'Últimos 30 dias'), { value: `${iso(last30)}|${iso(today)}` }));
  }
  function periodQuery() { const [start, end] = String(periodFilter?.value || '|').split('|'); return { start_date: start || null, end_date: end || null }; }
  async function getAllStudents() {
    const students = []; let page = 1, totalPages = 0;
    do { const response = await window.EduAlertaAPI.get(`/students?${queryString({ page, page_size: 100, is_active: true })}`); students.push(...(response.items || [])); totalPages = Number(response.total_pages) || 0; page += 1; } while (page <= totalPages);
    return students;
  }
  function updateFilters() {
    setSelect(classFilter, state.classes.filter((item) => item.active !== false).map((item) => item.name), 'Todas as turmas');
    const classById = new Map(state.classes.map((item) => [String(item.id), item.name]));
    const students = state.students.filter((student) => !classFilter?.value || classById.get(String(student.class_id)) === classFilter.value);
    if (studentFilter) { const previous = studentFilter.value; studentFilter.replaceChildren(Object.assign(node('option', '', students.length ? 'Todos os estudantes' : 'Estudantes indisponíveis'), { value: '' })); for (const student of students) studentFilter.append(Object.assign(node('option', '', [student.name, student.enrollment_code].filter(Boolean).join(' · ')), { value: String(student.id) })); studentFilter.disabled = !students.length; studentFilter.value = students.some((student) => String(student.id) === previous) ? previous : ''; }
    if (statusFilter) { statusFilter.value = ''; statusFilter.disabled = true; statusFilter.title = 'Filtro de situação por período depende de endpoint ainda não disponível.'; }
  }
  function distribution(distribution = {}, total = 0) { const regular = Number(distribution.Regular) || 0, attention = Number(distribution['Atenção']) || 0, alert = Number(distribution.Alerta) || 0; return { Regular: regular, Atenção: attention, Alerta: alert, 'Sem dados': Number(distribution['Sem dados']) || Math.max(0, Number(total) - regular - attention - alert) }; }
  function selectedStudent() { return state.students.find((student) => String(student.id) === String(studentFilter?.value || '')) || null; }
  async function classRows(period) {
    const selected = state.classes.find((item) => item.name === classFilter?.value), classes = selected ? [selected] : state.classes.filter((item) => item.active !== false);
    const summaries = await Promise.all(classes.map((item) => window.EduAlertaAPI.get(`/classes/${item.id}/attendance/summary?${queryString(period)}`)));
    return classes.map((item, index) => { const summary = summaries[index]; return { turma: item.name, frequencia: summary.attendance_percentage, atencao: summary.distribution?.['Atenção'] || 0, total: summary.total_students || 0 }; });
  }
  async function loadReport() {
    if (!window.EduAlertaAPI) return setError('Cliente da API não carregado.');
    const requestId = ++state.requestId; state.loading = true; setLoading();
    try {
      const period = periodQuery(), student = selectedStudent(); let summary, evolution, rows;
      if (student) {
        const studentSummary = await window.EduAlertaAPI.get(`/students/${student.id}/attendance/summary?${queryString(period)}`);
        const classification = studentSummary.classification || 'Sem dados';
        summary = { total_students: 1, attendance_percentage: studentSummary.attendance_percentage, distribution: { Regular: classification === 'Regular' ? 1 : 0, Atenção: classification === 'Atenção' ? 1 : 0, Alerta: classification === 'Alerta' ? 1 : 0, 'Sem dados': classification === 'Sem dados' ? 1 : 0 } };
        const monthly = await window.EduAlertaAPI.get(`/students/${student.id}/attendance/monthly?${queryString(period)}`);
        evolution = (monthly.months || []).map((item) => ({ periodo: `${String(item.month).padStart(2, '0')}/${item.year}`, frequencia: item.attendance_percentage }));
        rows = [{ turma: state.classes.find((item) => String(item.id) === String(student.class_id))?.name || 'Turma não informada', frequencia: summary.attendance_percentage, atencao: summary.distribution.Atenção, total: 1 }];
      } else {
        const classId = state.classes.find((item) => item.name === classFilter?.value)?.id || null;
        summary = await window.EduAlertaAPI.get(`/attendance/summary?${queryString({ ...period, class_id: classId })}`);
        const timeline = await window.EduAlertaAPI.get(`/attendance/timeline?${queryString({ ...period, class_id: classId })}`);
        evolution = (timeline.points || []).map((item) => ({ periodo: String(item.record_date).slice(5), frequencia: item.attendance_percentage }));
        rows = await classRows(period);
      }
      if (requestId !== state.requestId) return;
      state.resumo = summary; state.distribuicao = distribution(summary.distribution, summary.total_students); state.evolucao = evolution; state.rows = rows; state.error = null; state.loading = false; render();
    } catch (error) { if (requestId === state.requestId) setError(error.message); }
  }
  function setLoading() { state.error = null; state.resumo = {}; state.distribuicao = {}; state.evolucao = []; state.rows = []; $('#reports-data-state').textContent = 'Carregando relatórios…'; $('#reports-data-state').removeAttribute('data-error'); $('#reports-footer').textContent = 'EduAlerta · Relatórios.'; renderEmpty(); }
  function setError(message) { state.error = String(message || 'Não foi possível carregar os relatórios.'); state.loading = false; $('#reports-data-state').textContent = state.error; $('#reports-data-state').dataset.error = 'true'; renderEmpty(); }
  function renderEmpty() { $('#kpi-attendance').textContent = '—'; $('#kpi-risk').textContent = '—'; $('#kpi-attendance-note').textContent = 'Dados indisponíveis'; $('#kpi-risk-note').textContent = 'Dados indisponíveis'; $('#risk-legend').replaceChildren(); $('#risk-donut').style.background = '#e7edf4'; $('#school-bars').replaceChildren(); $('#school-labels').replaceChildren(); $('#trend-chart').replaceChildren(); $('#trend-chart').hidden = true; $('#trend-empty').hidden = false; $('#reports-tbody').replaceChildren(Object.assign(node('tr'), { innerHTML: '<td colspan="4" class="reports-empty-row">Nenhum registro disponível.</td>' })); }
  function renderRisk() {
    const total = Object.values(state.distribuicao).reduce((sum, value) => sum + value, 0), legend = $('#risk-legend'); legend.replaceChildren();
    const entries = [['Alerta', 'red'], ['Atenção', 'yellow'], ['Regular', 'green'], ['Sem dados', 'gray']];
    for (const [label, color] of entries) { const item = node('div'); item.append(node('i', color), node('span', '', label), node('span', '', total ? `(${fmt(state.distribuicao[label])})` : '—')); legend.append(item); }
    if (!total) { $('#risk-donut').style.background = '#e7edf4'; return; }
    let cursor = 0; const colors = { Alerta: '#d53332', Atenção: '#ffca51', Regular: '#26a885', 'Sem dados': '#9aa8b8' }; const segments = entries.map(([label]) => { const start = cursor; cursor += state.distribuicao[label] / total * 100; return `${colors[label]} ${start}% ${cursor}%`; }); $('#risk-donut').style.background = `conic-gradient(from 90deg,${segments.join(',')})`;
  }
  function renderSchools() { const bars = $('#school-bars'), labels = $('#school-labels'); bars.replaceChildren(); labels.replaceChildren(); for (const row of state.rows) { const slot = node('div', 'reports-bar-column'); slot.append(node('span', 'reports-bar-number', percent(row.frequencia))); const bar = node('div', 'reports-bar'); bar.style.height = `${Math.max(0, Math.min(100, number(row.frequencia) || 0))}%`; bar.title = `${row.turma}: ${percent(row.frequencia)}`; slot.append(bar); bars.append(slot); labels.append(node('span', '', row.turma)); } $('.reports-bars-layout').hidden = !state.rows.length; $('#schools-empty').hidden = !!state.rows.length; }
  function renderTrend() { const chart = $('#trend-chart'); chart.replaceChildren(); const values = state.evolucao.filter((item) => number(item.frequencia) !== null); $('#trend-empty').hidden = !!values.length; chart.hidden = !values.length; if (!values.length) return; const width = 450, height = 116, left = 32, right = 10, top = 10, bottom = 24, x = (index) => left + (width - left - right) * (values.length === 1 ? 0.5 : index / (values.length - 1)), y = (value) => top + (height - top - bottom) * (1 - Math.max(0, Math.min(100, value)) / 100), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', `0 0 ${width} ${height}`); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Evolução da frequência no período'); for (let tick = 0; tick <= 4; tick += 1) { const value = tick * 25, yy = y(value), grid = document.createElementNS('http://www.w3.org/2000/svg', 'line'); grid.setAttribute('x1', left); grid.setAttribute('y1', yy); grid.setAttribute('x2', width - right); grid.setAttribute('y2', yy); grid.setAttribute('stroke', '#e5ecf5'); svg.append(grid); } const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline'); line.setAttribute('fill', 'none'); line.setAttribute('stroke', '#2e83ed'); line.setAttribute('stroke-width', '3'); line.setAttribute('points', values.map((item, index) => `${x(index)},${y(item.frequencia)}`).join(' ')); svg.append(line); values.forEach((item, index) => { const point = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); point.setAttribute('cx', x(index)); point.setAttribute('cy', y(item.frequencia)); point.setAttribute('r', '3'); const title = document.createElementNS('http://www.w3.org/2000/svg', 'title'); title.textContent = `${item.periodo}: ${percent(item.frequencia)}`; point.append(title); svg.append(point); const label = document.createElementNS('http://www.w3.org/2000/svg', 'text'); label.setAttribute('x', x(index)); label.setAttribute('y', height - 5); label.setAttribute('text-anchor', 'middle'); label.textContent = item.periodo; svg.append(label); }); chart.append(svg); }
  function renderTable() {
    const tbody = $('#reports-tbody');
    tbody.replaceChildren();
    for (const row of state.rows) {
      const tableRow = node('tr');
      for (const value of [row.turma, percent(row.frequencia), fmt(row.atencao), fmt(row.total)]) {
        tableRow.append(node('td', '', value));
      }
      tbody.append(tableRow);
    }
    if (!state.rows.length) tbody.append(Object.assign(node('tr'), { innerHTML: '<td colspan="4" class="reports-empty-row">Nenhum registro para os filtros selecionados.</td>' }));
    $('#reports-count').textContent = `${state.rows.length} turma(s) na consulta`;
  }
  function render() { if (state.error) return renderEmpty(); $('#kpi-attendance').textContent = percent(state.resumo.attendance_percentage); $('#kpi-risk').textContent = fmt(state.distribuicao.Alerta); $('#kpi-attendance-note').textContent = state.resumo.attendance_percentage === null ? 'Sem dados de frequência' : 'Frequência ponderada no período'; $('#kpi-risk-note').textContent = 'Classificação abaixo de 60%'; $('#reports-data-state').textContent = 'Informações atualizadas'; renderRisk(); renderSchools(); renderTrend(); renderTable(); }
  function filterSummary() { const values = [['Turma', classFilter], ['Estudante', studentFilter], ['Período', periodFilter]].filter(([, select]) => select?.value).map(([label, select]) => `${label}: ${select.selectedOptions[0].textContent}`); return values.length ? `Filtros aplicados — ${values.join(' · ')}` : 'Filtros aplicados — sem restrições.'; }
  classFilter?.addEventListener('change', () => { updateFilters(); loadReport(); }); studentFilter?.addEventListener('change', loadReport); periodFilter?.addEventListener('change', loadReport); statusFilter?.addEventListener('change', () => { statusFilter.value = ''; toast('O filtro de situação por período ainda não é suportado pela API.'); });
  $('#generate-report').addEventListener('click', () => { $('#reports-filter-summary').textContent = filterSummary(); window.print(); });
  $('#download-report').addEventListener('click', () => { const csv = [['Turma', 'Frequência (%)', 'Alunos em atenção', 'Total de alunos'], ...state.rows.map((row) => [row.turma, fmt(row.frequencia), fmt(row.atencao), fmt(row.total)])].map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(';')).join('\r\n'); const link = node('a'), url = URL.createObjectURL(new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8' })); link.href = url; link.download = 'edu-alerta-relatorio.csv'; document.body.append(link); link.click(); link.remove(); URL.revokeObjectURL(url); toast('CSV exportado com os dados atuais.'); });
  function toast(message) { const target = $('#toast'); target.textContent = message; target.hidden = false; setTimeout(() => { target.hidden = true; }, 4000); }
  function setDados(value) { state.resumo = value.resumo || {}; state.distribuicao = distribution(value.distribuicao || {}, state.resumo.total_students || state.resumo.totalEstudantes); state.evolucao = value.evolucao || []; state.rows = value.turmas || []; state.error = null; render(); }
  window.EduAlertaRelatorios = Object.freeze({ setDados, setCarregando: setLoading, setErro: setError });
  window.addEventListener('auth:authenticated', async () => { try { state.classes = await window.EduAlertaAPI.get('/classes'); state.students = await getAllStudents(); updateFilters(); await loadReport(); } catch (error) { setError(error.message); } });
  configurePeriods();
  if (window.EduAlertaAuth?.user) window.dispatchEvent(new Event('auth:authenticated'));
})();
