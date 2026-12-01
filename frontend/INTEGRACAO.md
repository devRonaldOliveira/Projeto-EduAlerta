# Integração do frontend EduAlerta

## Situação atual

O frontend usa `../js/api.js` para chamar a API local em `http://<host-do-frontend>:8000`, envia credenciais por cookie e depende de páginas servidas por HTTP. O CORS do backend permite somente `http://127.0.0.1:5500` e `http://localhost:5500`. Os endpoints protegidos exigem autenticação; os formulários de cadastro/edição que ainda não estão conectados emitem eventos DOM ou mantêm dados apenas na memória.

As telas já conectadas e os limites atuais são descritos abaixo. Dados de estudantes e responsáveis não são gravados em `localStorage` ou `sessionStorage`; as preferências gerais da tela Configurações continuam usando armazenamento local.

## Cadastro e diretório de alunos

O diretório consulta `GET /students` com paginação, busca e filtros e atualiza a tabela e os indicadores a partir da resposta. Também estão disponíveis `window.EduAlertaAlunos.setAlunos(alunos, resumo, catalogo)`, `setCarregando()` e `setErro(mensagem)` para dados fornecidos por adaptadores. O catálogo pode fornecer `escolas: [{ nome, turmas: ['5º A'] }]`.

Após validar o cadastro, a página emite `edualerta:student-registration`, com os campos do formulário em `event.detail`; esse formulário ainda não chama `POST /students`. A ação separada de inclusão na fila emite `edualerta:queue-add`, com identificador, registro selecionado, motivo, prioridade e observação; ela também não grava dados por si só.

Os registros de aluno devem incluir um identificador estável (`id`, `studentId` ou `alunoId`); a matrícula é aceita como alternativa para compatibilidade. O link de perfil usa esse identificador na query `id`.

## Perfil e acompanhamentos

`window.EduAlertaPerfil.setPerfil(perfil)` recebe `id`, `nome`, `matricula`, `dataNascimento`, `escola`, `serie`, `turma`, `turno`, `anoLetivo`, `situacaoMatricula`, `responsavel`, `telefoneResponsavel`, `emailResponsavel` e, opcionalmente, indicadores, histórico e eventos. `setCarregando()` e `setErro(mensagem)` representam estados de consulta.

O perfil consulta `GET /students/{student_id}` e casos de acompanhamento; para casos vinculados, consulta intervenções e próximas ações. O formulário de edição ainda emite `edualerta:student-update` e não chama `PATCH /students/{student_id}`. O formulário de acompanhamento envia a intervenção e a próxima ação a endpoints próprios quando há um caso integrado; são duas gravações separadas, portanto uma pode ser persistida mesmo se a outra falhar. Parte dos dados/avisos continua temporária na sessão.

## Fila e notificações

A fila consulta `GET /attendance/alerts` e transforma os alertas de frequência na apresentação atual. `window.EduAlertaFila.setAlertas(lista)` continua disponível para adaptadores externos, assim como `setCarregando()` e `setErro(mensagem)`. Os casos manuais de acompanhamento não são os alertas calculados por frequência.

`window.EduAlertaNotificacoes.setNotificacoes(lista)` aceita itens com `id`, `tipo` (`frequencia`, `acompanhamento` ou `retorno`), `titulo`, `descricao`, `data`, identificador do estudante e `lida`. Há também `setCarregando()`, `setErro(mensagem)` e `adicionarPrevia(item)`.

Marcar como lida atualiza o estado apenas na página atual e emite `edualerta:notification-read` com o identificador do item. A integração deve persistir essa mudança no serviço e reenviar a lista atualizada; o frontend não persiste notificações localmente.

## Dashboard

O dashboard consulta `GET /attendance/summary`, `/attendance/timeline` e `/attendance/alerts`, além de `/follow-up-cases` para a métrica de casos pendentes. `window.EduAlertaDashboard.setDados({ resumo, alunos })`, `setCarregando()` e `setErro(mensagem)` também podem receber dados por adaptador. Aplicar o período emite `edualerta:dashboard-filter` com `inicio` e `fim` em formato ISO (`YYYY-MM-DD`) ou `null` quando removido. O carregamento atual usa o mesmo intervalo para as consultas de frequência.

## Relatórios

Os relatórios consultam `/classes`, `/students` paginado e os endpoints de resumo/timeline de frequência por período; quando um estudante é selecionado, usam os endpoints individuais de resumo e histórico mensal. A tela remove os filtros de escola e situação, que não são fornecidos pelo backend atual. `window.EduAlertaRelatorios.setDados({ resumo, escolas, turmas, estudantes, distribuicao, evolucao, periodos })`, `setCarregando()` e `setErro(mensagem)` continuam disponíveis para adaptadores.

As categorias de frequência seguem os limites já apresentados pelo produto: regular a partir de 75%, atenção de 60% a menos de 75% e alerta abaixo de 60%; se o serviço fornecer uma situação explícita, ela tem precedência. CSV e impressão/PDF usam a seleção aplicada. A impressão do navegador permite escolher “Salvar como PDF”.

## Pendências para integração

- Confirmar com o backend os contratos, identificadores, regras de autorização e tratamento de erros; nenhum endpoint foi presumido.
- Definir o catálogo oficial de escolas, séries, turmas, turnos, anos letivos e situações de matrícula.
- Definir validação, normalização e regras de privacidade para dados de estudantes e responsáveis.
- Implementar confirmação de gravação e atualização do diretório, perfil, histórico, fila e notificações somente após resposta bem-sucedida do serviço.
- Definir a persistência de leitura de notificações e os critérios e prazos para alertas e retornos.
- Definir a origem, os limites e a granularidade temporal dos indicadores e relatórios.
- Definir uma matriz de permissões por papel para os endpoints. Atualmente, estudantes, turmas e frequência exigem autenticação; casos, intervenções e próximas ações exigem também papel de coordenação.

## Casos de acompanhamento (backend disponível)

Os casos manuais de acompanhamento possuem contrato próprio e não devem ser
misturados com os alertas calculados de frequência exibidos pela fila. A API
disponibiliza `POST /follow-up-cases`, `GET /follow-up-cases`,
`GET /follow-up-cases/{id}`, `PATCH /follow-up-cases/{id}` e
`PATCH /follow-up-cases/{id}/status`, todos autenticados.

O retorno contém `student_id`, `student_name`, `enrollment_code`, turma,
`title`, `description`, `status`, `priority`, responsável e as datas de abertura
e conclusão. A tela atual `EduAlertaFila.setAlertas` continua reservada para
alertas de frequência; a integração de casos deve receber uma apresentação
própria ou um adaptador separado, sem usar `priority` como classificação de
risco. A criação é sempre manual e não é disparada por `/attendance/alerts`.
