
const loginForm = document.querySelector("#login-form");
const formMessage = document.querySelector("#form-message");
const submitButton = document.querySelector("#submit");

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  formMessage.textContent = "";

  const email = loginForm.elements.email;
  const password = loginForm.elements.password;

  // Validação do e-mail.
  if (!email.value.trim() || !email.validity.valid) {
    formMessage.textContent = "Informe um e-mail válido.";
    email.focus();
    return;
  }

  // Validação da senha.
  if (!password.value) {
    formMessage.textContent = "Informe sua senha.";
    password.focus();
    return;
  }

  // Evita múltiplos envios.
  submitButton.disabled = true;
  submitButton.textContent = "Entrando...";

  try {
    const data = await EduAlertaAPI.post("/auth/login", {
      email: email.value.trim().toLowerCase(),
      password: password.value,
    });

    console.log("Login realizado:", data.user);

    formMessage.textContent = "Login realizado com sucesso!";

    // Redireciona para o dashboard.
    window.location.href = "dashboard.html";

  } catch (error) {
    console.error("Erro no login:", error);

    if (error.message === "Invalid email or password") {
      formMessage.textContent = "E-mail ou senha incorretos.";
    } else {
      formMessage.textContent =
        "Não foi possível realizar o login. Verifique sua conexão e tente novamente.";
    }

  } finally {
    submitButton.disabled = false;
    submitButton.innerHTML = 'Entrar <span aria-hidden="true">→</span>';
  }
});
