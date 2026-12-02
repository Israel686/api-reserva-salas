const conta = document.querySelector("#account");
const salas = document.querySelector("#rooms");
const campoId = salas.elements.namedItem("id");
const resultado = document.querySelector("#result");

let token = "";

async function enviar(metodo, rota, corpo) {
  try {
    const headers = { "Content-Type": "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;

    const resposta = await fetch(rota, {
      method: metodo,
      headers,
      body: JSON.stringify(corpo),
    });

    let dados = resposta.status === 204 ? null : await resposta.json();

    if (rota === "/auth/login") {
      token = resposta.ok ? dados.token : "";
      if (resposta.ok) dados = dados.user;
    }

    const detalhe = dados === null ? "Sem conteúdo" : JSON.stringify(dados, null, 2);
    resultado.textContent = `${metodo} ${rota}\nHTTP ${resposta.status}\n\n${detalhe}`;

    return resposta.ok ? dados : null;
  } catch {
    resultado.textContent = "Não foi possível ler a resposta. Verifique se a API está rodando.";
  }
}

conta.onsubmit = (evento) => {
  evento.preventDefault();
  const { name, email, password } = Object.fromEntries(new FormData(conta));

  if (evento.submitter?.value === "register") {
    enviar("POST", "/users", { name, email, password });
  } else {
    enviar("POST", "/auth/login", { email, password });
  }
};

salas.onsubmit = async (evento) => {
  evento.preventDefault();

  const metodo = evento.submitter?.value ?? "POST";
  if (metodo !== "POST" && (!campoId.value || !campoId.reportValidity())) {
    resultado.textContent = "Informe um ID de sala válido.";
    return;
  }

  const rota = metodo === "POST" ? "/rooms" : `/rooms/${campoId.value}`;
  if (metodo === "GET" || metodo === "DELETE") {
    await enviar(metodo, rota);
    return;
  }

  const { number, type, active } = Object.fromEntries(new FormData(salas));
  const corpo = {};
  if (number) corpo.number = Number(number);
  if (type) corpo.type = type;
  if (active) corpo.active = active === "true";

  const sala = await enviar(metodo, rota, corpo);
  if (metodo === "POST" && sala) campoId.value = sala.id;
};

document.querySelector("#health").onclick = () => enviar("GET", "/health");
document.querySelector("#profile").onclick = () => enviar("GET", "/auth/me");
document.querySelector("#list").onclick = () => enviar("GET", "/rooms");