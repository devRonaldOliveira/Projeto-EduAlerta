
async function checkAuthentication() {
  try {
    const user = await EduAlertaAPI.get("/auth/me");

    window.EduAlertaAuth.user = user;
    window.dispatchEvent(new Event("auth:authenticated"));

    console.log("Usuário autenticado:", user.name);

    return true;
  } catch (error) {
    console.warn("Sessão inválida ou expirada:", error.message);

    window.location.replace("login.html");

    return false;
  }
}

async function logout() {
  try {
    await EduAlertaAPI.post("/auth/logout");

    window.location.replace("login.html");
  } catch (error) {
    console.error("Erro ao encerrar sessão:", error);

    alert("Não foi possível encerrar a sessão. Tente novamente.");
  }
}

window.EduAlertaAuth = {
  user: null,
  check: checkAuthentication,
  logout: logout,
};

checkAuthentication();

document.addEventListener("click", (event) => {
  const logoutLink = event.target.closest("[data-logout]");

  if (logoutLink) {
    event.preventDefault();
    logout();
  }
});
