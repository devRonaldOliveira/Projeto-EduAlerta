const isLocal = ["localhost", "127.0.0.1"].includes(window.location.hostname);

const API_BASE_URL = isLocal
  ? "http://127.0.0.1:8000"
  : "https://projeto-edu-alerta.vercel.app";

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,

    
    credentials: "include",

    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  if (response.status === 204) {
    return null;
  }

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      data.detail || `Erro na requisição: ${response.status}`
    );
  }

  return data;
}

window.EduAlertaAPI = {
  get(path) {
    return request(path, {
      method: "GET",
    });
  },

  post(path, body) {
    return request(path, {
      method: "POST",
      body: JSON.stringify(body),
    });
  },

  patch(path, body) {
    return request(path, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
  },

  delete(path) {
    return request(path, {
      method: "DELETE",
    });
  },
};
