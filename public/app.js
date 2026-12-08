const estado = { token: "", usuario: null, salas: [], editandoId: null };

const TIPOS = { CLASSROOM: "Sala de aula", LABORATORY: "Laboratório" };

const $ = (id) => document.getElementById(id);

const formLogin = $("form-login");
const formCadastro = $("form-cadastro");
const formSala = $("form-sala");
const formReserva = $("form-reserva");
const formCancelarReservaAdmin = $("form-cancelar-reserva-admin");
let ultimaConsultaDeReservas = 0;

const HORARIOS = [];
for (let minutos = 7 * 60; minutos <= 22 * 60; minutos += 30) {
  HORARIOS.push(`${String(Math.floor(minutos / 60)).padStart(2, "0")}:${String(minutos % 60).padStart(2, "0")}`);
}

async function api(metodo, rota, corpo, exibirResposta = true) {
  const token = estado.token;
  const headers = {};
  if (corpo !== undefined) headers["Content-Type"] = "application/json";
  if (estado.token) headers.Authorization = `Bearer ${estado.token}`;

  let resposta;
  try {
    resposta = await fetch(rota, {
      method: metodo,
      headers,
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
  } catch {
    if (exibirResposta && estado.token === token) mostrarResposta(metodo, rota, null, null);
    return { ok: false, status: 0, dados: null, mensagem: "Não foi possível falar com a API. Verifique se ela está rodando." };
  }

  let dados = null;
  if (resposta.status !== 204) {
    try {
      dados = await resposta.json();
    } catch {
      dados = null;
    }
  }

  if (estado.token === token) {
    if (resposta.status === 401 && token && rota !== "/auth/login") {
      sair("Sua sessão expirou ou o token é inválido. Entre novamente.");
    }
    if (exibirResposta) mostrarResposta(metodo, rota, resposta.status, dados, resposta.ok);
  }

  return { ok: resposta.ok, status: resposta.status, dados, mensagem: mensagemDe(dados) };
}

function mensagemDe(dados) {
  if (!dados) return "";
  if (Array.isArray(dados.errors) && dados.errors.length > 0) {
    const detalhes = dados.errors.map((erro) => `${erro.field}: ${erro.message}`).join("; ");
    return `${dados.message}. ${detalhes}`;
  }
  return dados.message ?? "";
}

function mostrarResposta(metodo, rota, status, dados, ok = false) {
  const linha = $("resposta-linha");
  const corpo = $("resposta-corpo");

  if (status === null) {
    linha.textContent = `${metodo} ${rota} → sem resposta`;
    linha.className = "resposta-linha erro";
    corpo.textContent = "";
    return;
  }

  linha.textContent = `${metodo} ${rota} → HTTP ${status}`;
  linha.className = `resposta-linha ${ok ? "ok" : "erro"}`;

  if (dados === null) {
    corpo.textContent = "(sem conteúdo)";
    return;
  }

  const exibido = rota === "/auth/login" && dados.token ? { ...dados, token: "(recebido e guardado em memória)" } : dados;
  corpo.textContent = JSON.stringify(exibido, null, 2);
}

function mostrarMensagem(id, texto, tipo) {
  const elemento = $(id);
  elemento.textContent = texto;
  elemento.className = `mensagem ${tipo}`;
  elemento.hidden = !texto;
}

function limparMensagens() {
  mostrarMensagem("conta-msg", "", "ok");
  mostrarMensagem("salas-msg", "", "ok");
  mostrarMensagem("reservas-msg", "", "ok");
  mostrarMensagem("lista-reservas-msg", "", "ok");
}

async function verificarApi() {
  const selo = $("api-status");
  selo.textContent = "Verificando API...";
  selo.className = "badge";

  const resultado = await api("GET", "/health");
  if (resultado.ok) {
    selo.textContent = "API online";
    selo.className = "badge ok";
  } else {
    selo.textContent = "API offline";
    selo.className = "badge erro";
  }
}

function ehAdmin() {
  return estado.usuario?.role === "ADMIN";
}

function mostrarAcoesDeAdmin() {
  return ehAdmin() || $("mostrar-admin").checked;
}

function atualizarTela() {
  const logado = Boolean(estado.usuario);

  $("area-visitante").hidden = logado;
  $("area-logado").hidden = !logado;
  $("salas-aviso").hidden = logado;
  $("area-salas").hidden = !logado;
  $("reservas-aviso").hidden = logado;
  formReserva.hidden = !logado;
  $("area-minhas-reservas").hidden = !logado;
  formCancelarReservaAdmin.hidden = !ehAdmin();

  if (logado) {
    $("usuario-nome").textContent = estado.usuario.name;
    $("usuario-email").textContent = estado.usuario.email;

    const papel = $("usuario-papel");
    papel.textContent = estado.usuario.role;
    papel.className = `badge ${ehAdmin() ? "admin" : ""}`;
  }

  atualizarPermissoes();
}

function atualizarPermissoes() {
  const acoes = mostrarAcoesDeAdmin();

  $("aviso-papel").hidden = !estado.usuario || ehAdmin();
  formSala.hidden = !acoes;
  $("coluna-acoes").hidden = !acoes;

  renderizarSalas();
}

function sair(motivo = "") {
  estado.token = "";
  estado.usuario = null;
  estado.salas = [];
  $("reservas-corpo").replaceChildren();
  $("reservas-vazio").hidden = true;
  formCancelarReservaAdmin.reset();
  $("resposta-linha").className = "resposta-linha";
  $("resposta-linha").textContent = "Nenhuma requisição da sessão atual.";
  $("resposta-corpo").textContent = "";
  $("mostrar-admin").checked = false;
  prepararFormularioReserva();
  cancelarEdicao();
  atualizarTela();
  limparMensagens();
  if (motivo) mostrarMensagem("conta-msg", motivo, "erro");
}

formLogin.onsubmit = async (evento) => {
  evento.preventDefault();
  limparMensagens();

  const { email, password } = Object.fromEntries(new FormData(formLogin));
  const resultado = await api("POST", "/auth/login", { email, password });

  if (!resultado.ok) {
    mostrarMensagem("conta-msg", resultado.mensagem || "Não foi possível entrar.", "erro");
    return;
  }

  estado.token = resultado.dados.token;
  estado.usuario = resultado.dados.user;
  formLogin.reset();
  atualizarTela();
  await carregarSalas();
  await carregarMinhasReservas();
};

formCadastro.onsubmit = async (evento) => {
  evento.preventDefault();
  limparMensagens();

  const { name, email, password } = Object.fromEntries(new FormData(formCadastro));
  const resultado = await api("POST", "/users", { name, email, password });

  if (!resultado.ok) {
    mostrarMensagem("conta-msg", resultado.mensagem || "Não foi possível cadastrar.", "erro");
    return;
  }

  formCadastro.reset();
  formLogin.elements.namedItem("email").value = resultado.dados.email;
  formLogin.elements.namedItem("password").focus();
  mostrarMensagem("conta-msg", 'Conta criada. Agora entre com ela no formulário "Entrar".', "ok");
};

$("perfil").onclick = () => api("GET", "/auth/me");
$("sair").onclick = () => sair();
$("health").onclick = verificarApi;

async function carregarSalas() {
  const resultado = await api("GET", "/rooms");

  if (!resultado.ok) {
    if (resultado.status !== 401) {
      mostrarMensagem("salas-msg", resultado.mensagem || "Não foi possível carregar as salas.", "erro");
    }
    return;
  }

  estado.salas = resultado.dados;
  renderizarSalas();
}

function celula(texto) {
  const td = document.createElement("td");
  td.textContent = texto;
  return td;
}

function botao(texto, classe, aoClicar) {
  const elemento = document.createElement("button");
  elemento.type = "button";
  elemento.textContent = texto;
  elemento.className = `pequeno ${classe}`;
  elemento.onclick = aoClicar;
  return elemento;
}

function renderizarSalas() {
  preencherSalasDaReserva();

  const corpo = $("salas-corpo");
  const acoes = mostrarAcoesDeAdmin();

  corpo.replaceChildren();
  $("salas-vazio").hidden = !estado.usuario || estado.salas.length > 0;

  for (const sala of estado.salas) {
    const linha = document.createElement("tr");
    if (sala.id === estado.editandoId) linha.className = "editando";

    linha.append(
      celula(sala.id),
      celula(TIPOS[sala.type] ?? sala.type),
      celula(sala.number),
      celula(sala.active ? "Ativa" : "Inativa"),
    );

    if (acoes) {
      const colunaAcoes = document.createElement("td");
      colunaAcoes.className = "acoes";
      colunaAcoes.append(
        botao("Editar", "secundario", () => iniciarEdicao(sala)),
        botao("Excluir", "perigo", () => excluirSala(sala)),
      );
      linha.append(colunaAcoes);
    }

    corpo.append(linha);
  }
}

function iniciarEdicao(sala) {
  estado.editandoId = sala.id;
  formSala.elements.namedItem("number").value = sala.number;
  formSala.elements.namedItem("type").value = sala.type;
  formSala.elements.namedItem("active").value = String(sala.active);

  $("form-sala-titulo").textContent = `Editar sala #${sala.id}`;
  $("salvar-sala").textContent = "Salvar alterações";
  $("cancelar-edicao").hidden = false;
  mostrarMensagem("salas-msg", "", "ok");
  renderizarSalas();
  formSala.scrollIntoView({ behavior: "smooth", block: "center" });
}

function cancelarEdicao() {
  estado.editandoId = null;
  formSala.reset();
  $("form-sala-titulo").textContent = "Nova sala";
  $("salvar-sala").textContent = "Criar sala";
  $("cancelar-edicao").hidden = true;
  renderizarSalas();
}

formSala.onsubmit = async (evento) => {
  evento.preventDefault();
  mostrarMensagem("salas-msg", "", "ok");

  const { number, type, active } = Object.fromEntries(new FormData(formSala));
  const corpo = { number: Number(number), type, active: active === "true" };
  const editando = estado.editandoId !== null;

  const resultado = editando
    ? await api("PATCH", `/rooms/${estado.editandoId}`, corpo)
    : await api("POST", "/rooms", corpo);

  if (!resultado.ok) {
    mostrarMensagem("salas-msg", resultado.mensagem || "Não foi possível salvar a sala.", "erro");
    return;
  }

  mostrarMensagem("salas-msg", editando ? "Sala atualizada." : "Sala criada.", "ok");
  cancelarEdicao();
  await carregarSalas();
};

async function excluirSala(sala) {
  const nome = `${TIPOS[sala.type] ?? sala.type} ${sala.number}`;
  if (!confirm(`Excluir "${nome}"? Esta ação não pode ser desfeita.`)) return;

  const resultado = await api("DELETE", `/rooms/${sala.id}`);

  if (!resultado.ok) {
    mostrarMensagem("salas-msg", resultado.mensagem || "Não foi possível excluir a sala.", "erro");
    return;
  }

  if (estado.editandoId === sala.id) cancelarEdicao();
  mostrarMensagem("salas-msg", "Sala excluída.", "ok");
  await carregarSalas();
}

function nomeDaSala(sala) {
  return `${TIPOS[sala.type] ?? sala.type} ${sala.number}`;
}

function preencherSalasDaReserva() {
  const seletor = formReserva.elements.namedItem("roomId");
  const selecionada = seletor.value;

  const opcoes = estado.salas.map((sala) => {
    const opcao = document.createElement("option");
    opcao.value = sala.id;
    opcao.textContent = sala.active ? nomeDaSala(sala) : `${nomeDaSala(sala)} (inativa)`;
    opcao.disabled = !sala.active;
    return opcao;
  });

  const vazia = document.createElement("option");
  vazia.value = "";
  vazia.textContent = estado.salas.length > 0 ? "Selecione" : "Nenhuma sala cadastrada";

  seletor.replaceChildren(vazia, ...opcoes);
  if (estado.salas.some((sala) => String(sala.id) === selecionada)) seletor.value = selecionada;
}

function formatarDataHora(iso) {
  return new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

function renderizarMinhasReservas(reservas) {
  const corpo = $("reservas-corpo");
  corpo.replaceChildren();
  $("reservas-vazio").hidden = reservas.length > 0;

  for (const reserva of reservas) {
    const linha = document.createElement("tr");
    const acao = document.createElement("td");
    if (reserva.status === "ACTIVE") {
      acao.append(botao("Cancelar", "perigo", () => cancelarReserva(reserva.id)));
    }

    linha.append(
      celula(reserva.id),
      celula(nomeDaSala(reserva.room)),
      celula(formatarDataHora(reserva.start)),
      celula(formatarDataHora(reserva.end)),
      celula(reserva.status === "ACTIVE" ? "Ativa" : "Cancelada"),
      acao,
    );
    corpo.append(linha);
  }
}

async function carregarMinhasReservas(exibirResposta = false) {
  const token = estado.token;
  if (!token) return;
  const consulta = ++ultimaConsultaDeReservas;
  const resultado = await api("GET", "/reservations/me", undefined, exibirResposta);
  if (token !== estado.token || consulta !== ultimaConsultaDeReservas) return;

  if (!resultado.ok) {
    mostrarMensagem("lista-reservas-msg", resultado.mensagem || "Não foi possível carregar suas reservas.", "erro");
    return;
  }

  mostrarMensagem("lista-reservas-msg", "", "ok");
  renderizarMinhasReservas(resultado.dados);
}

async function cancelarReserva(id) {
  if (!confirm(`Cancelar a reserva #${id}?`)) return;

  const token = estado.token;
  const resultado = await api("PATCH", `/reservations/${id}/cancel`);
  if (token !== estado.token) return;

  if (!resultado.ok) {
    mostrarMensagem("reservas-msg", resultado.mensagem || "Não foi possível cancelar a reserva.", "erro");
    if (resultado.status === 409) await carregarMinhasReservas();
    return;
  }

  mostrarMensagem("reservas-msg", `Reserva #${id} cancelada.`, "ok");
  formCancelarReservaAdmin.reset();
  await carregarMinhasReservas();
}

$("atualizar-reservas").onclick = () => carregarMinhasReservas(true);
formCancelarReservaAdmin.onsubmit = (evento) => {
  evento.preventDefault();
  return cancelarReserva(Number(new FormData(formCancelarReservaAdmin).get("id")));
};

formReserva.onsubmit = async (evento) => {
  evento.preventDefault();
  mostrarMensagem("reservas-msg", "", "ok");

  const { roomId, date, start, end } = Object.fromEntries(new FormData(formReserva));
  const corpo = {
    roomId: Number(roomId),
    start: new Date(`${date}T${start}`).toISOString(),
    end: new Date(`${date}T${end}`).toISOString(),
  };

  const token = estado.token;
  const resultado = await api("POST", "/reservations", corpo);
  if (token !== estado.token) return;

  if (!resultado.ok) {
    mostrarMensagem("reservas-msg", resultado.mensagem || "Não foi possível criar a reserva.", "erro");
    return;
  }

  const sala = estado.salas.find((item) => item.id === resultado.dados.roomId);
  const onde = sala ? nomeDaSala(sala) : `sala #${resultado.dados.roomId}`;
  mostrarMensagem(
    "reservas-msg",
    `Reserva #${resultado.dados.id} criada: ${onde}, de ${formatarDataHora(resultado.dados.start)} a ${formatarDataHora(resultado.dados.end)}.`,
    "ok",
  );
  prepararFormularioReserva();
  await carregarMinhasReservas();
};

function hoje() {
  const agora = new Date();
  const local = new Date(agora.getTime() - agora.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function opcoesDeHorario(seletor, horarios, preferido) {
  seletor.replaceChildren(
    ...horarios.map((horario) => {
      const opcao = document.createElement("option");
      opcao.value = horario;
      opcao.textContent = horario;
      return opcao;
    }),
  );
  seletor.value = horarios.includes(preferido) ? preferido : horarios[0];
}

// Mesmas regras do backend (src/schemas/reservation.schema.ts).
const DURACAO_MINIMA_MIN = 30;
const DURACAO_MAXIMA_MIN = 4 * 60;

function emMinutos(horario) {
  const [horas, minutos] = horario.split(":").map(Number);
  return horas * 60 + minutos;
}

function atualizarHorariosDeInicio() {
  const data = formReserva.elements.namedItem("date").value;
  const inicio = formReserva.elements.namedItem("start");
  const agora = new Date();
  const minutosAgora = agora.getHours() * 60 + agora.getMinutes();
  const disponiveis = HORARIOS.slice(0, -1).filter(
    (horario) => data !== hoje() || emMinutos(horario) > minutosAgora,
  );

  if (disponiveis.length === 0) {
    inicio.replaceChildren();
    formReserva.elements.namedItem("end").replaceChildren();
    mostrarMensagem("reservas-msg", "Não há mais horários disponíveis hoje. Escolha outra data.", "erro");
    return;
  }

  opcoesDeHorario(inicio, disponiveis, inicio.value || "08:00");
  atualizarHorariosDeFim();
}

function atualizarHorariosDeFim() {
  const inicio = formReserva.elements.namedItem("start").value;
  const fim = formReserva.elements.namedItem("end");
  if (!inicio) return;

  const permitidos = HORARIOS.filter((horario) => {
    const duracao = emMinutos(horario) - emMinutos(inicio);
    return duracao >= DURACAO_MINIMA_MIN && duracao <= DURACAO_MAXIMA_MIN;
  });
  const indiceInicio = HORARIOS.indexOf(inicio);
  const preferido = fim.value > inicio ? fim.value : HORARIOS[indiceInicio + (fim.value ? 1 : 2)];
  opcoesDeHorario(fim, permitidos, preferido);
}

function prepararFormularioReserva() {
  formReserva.reset();
  const data = formReserva.elements.namedItem("date");
  data.min = hoje();
  data.value = hoje();
  formReserva.elements.namedItem("start").replaceChildren();
  formReserva.elements.namedItem("end").replaceChildren();
  atualizarHorariosDeInicio();
  preencherSalasDaReserva();
}

formReserva.elements.namedItem("date").onchange = () => {
  mostrarMensagem("reservas-msg", "", "ok");
  atualizarHorariosDeInicio();
};
formReserva.elements.namedItem("start").onchange = atualizarHorariosDeFim;

$("atualizar").onclick = carregarSalas;
$("cancelar-edicao").onclick = cancelarEdicao;
$("mostrar-admin").onchange = atualizarPermissoes;

prepararFormularioReserva();
atualizarTela();
verificarApi();
