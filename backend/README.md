# Backend EduAlerta

## Ambiente local

O backend utiliza Python 3.12 e um ambiente virtual próprio em `.venv`. Os
comandos abaixo são executados no PowerShell, a partir da pasta `backend`.

Crie e ative o ambiente virtual e instale as dependências:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

Crie o arquivo local de configuração a partir do exemplo e preencha os dados
do banco e uma chave JWT aleatória longa. Não use o valor de exemplo como chave
em produção; `.env` não deve ser versionado.

```powershell
Copy-Item .env.example .env
```

Para servir o frontend localmente, abra outro terminal na pasta `frontend` e
execute:

```powershell
py -3.12 -m http.server 5500 --bind 127.0.0.1
```

Abra `http://127.0.0.1:5500/pages/login.html`. O frontend usa a mesma máquina
do navegador para localizar a API na porta `8000`; a API aceita as origens
locais `127.0.0.1:5500` e `localhost:5500`. Não abra as páginas diretamente
como `file://`, pois essa origem não é autorizada pelo CORS.

## Criar manualmente o primeiro usuário

Após configurar o arquivo `.env` e preparar o banco, crie o usuário inicial.
A senha é solicitada de forma oculta e armazenada com hash Argon2id; ela não
deve ser incluída em comandos, arquivos de configuração ou commits.

Na pasta `backend`, com o ambiente virtual ativado e as dependências instaladas:

```powershell
python -m scripts.create_initial_user
```

Informe nome, e-mail e função quando solicitado, confirme a senha e digite
`CRIAR` para autorizar a gravação (maiúsculas ou minúsculas). O comando verifica e-mails duplicados antes
de inserir o usuário.

## Executar manualmente a API

A partir da pasta `backend`, com o ambiente virtual ativado:

```powershell
python -m uvicorn app.main:app --reload
```

Depois, abra:

- `http://127.0.0.1:8000/health` para verificar a API e o banco;
- `http://127.0.0.1:8000/docs` para abrir o Swagger.

## Executar manualmente os testes

```powershell
python -m pytest
```

Os testes de `health` substituem a sessão real por uma sessão falsa. Assim, eles não alteram o MySQL existente.

## Frequência (Sprint 3)

Os endpoints de frequência documentados no Swagger incluem:

- `POST /attendance` para registrar a frequência diária;
- `GET /attendance` para consultar registros com filtros e paginação;
- `GET /attendance/summary` e `GET /attendance/timeline` para dados agregados;
- `GET /attendance/alerts` para alertas calculados sob demanda;
- `GET /students/{student_id}/attendance/summary` e `/monthly` para o histórico individual;
- `GET /classes/{class_id}/attendance/summary` para o resumo da turma.

Os filtros de período usam limites inclusivos. A classificação é `Regular` (75% ou mais), `Atenção` (60% a menos de 75%), `Alerta` (abaixo de 60%) ou `Sem dados`. Os alertas não são persistidos em uma tabela: a API calcula a faixa percentual e registros consecutivos de ausência a cada consulta.
