const estado = { token: "", usuario: null, salas: [], reservas: [], editandoId: null, aba: "salas" };

const TIPOS = { CLASSROOM: "Sala de aula", LABORATORY: "Laboratório" };

const TITULO_PADRAO = "Reserva de Salas.";
const SUBTITULO_PADRAO = "Interface de demonstração do backend";

const $ = (id) => document.getElementById(id);

const formLogin = $("form-login");
const formCadastro = $("form-cadastro");
const formSala = $("form-sala");
const formReserva = $("form-reserva");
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
  elemento.dataset.kind = tipo;
  elemento.hidden = !texto;
}

function limparMensagens() {
  for (const id of ["conta-msg", "salas-msg", "reservas-msg", "lista-reservas-msg", "todas-msg"]) mostrarMensagem(id, "", "ok");
}

function saudacao() {
  const hora = new Date().getHours();
  if (hora < 12) return "Bom dia";
  if (hora < 18) return "Boa tarde";
  return "Boa noite";
}

function primeiroNome(nome) {
  return nome.trim().split(/\s+/)[0];
}

let palcoAtual = { titulo: TITULO_PADRAO, meta: SUBTITULO_PADRAO };
let palcoVersao = 0;

function definirPalco(titulo, meta) {
  if (palcoAtual.titulo === titulo && palcoAtual.meta === meta) return;
  palcoAtual = { titulo, meta };
  const versao = ++palcoVersao;

  const elementos = [$("stage-titulo"), $("stage-meta")];
  for (const el of elementos) el.dataset.phase = "leaving";

  setTimeout(() => {
    if (versao !== palcoVersao) return;
    $("stage-titulo").textContent = titulo;
    $("stage-meta").textContent = meta;
    for (const el of elementos) {
      el.dataset.phase = "entering";
      void el.offsetWidth;
    }
    setTimeout(() => {
      if (versao !== palcoVersao) return;
      for (const el of elementos) delete el.dataset.phase;
    }, 30);
  }, 340);
}

function atualizarPalco() {
  if (!estado.usuario) {
    definirPalco(TITULO_PADRAO, SUBTITULO_PADRAO);
    return;
  }

  const ativas = estado.salas.filter((sala) => sala.active).length;
  const reservasAtivas = estado.reservas.filter((reserva) => reserva.status === "ACTIVE").length;
  const plural = (n, singular, pluralTxt) => `${n} ${n === 1 ? singular : pluralTxt}`;

  definirPalco(
    `${saudacao()}, ${primeiroNome(estado.usuario.name)}`,
    `${plural(ativas, "sala ativa", "salas ativas")} · ${plural(reservasAtivas, "reserva ativa", "reservas ativas")}`,
  );
}

async function verificarApi() {
  const selo = $("api-status");
  selo.dataset.state = "checking";
  $("api-status-texto").textContent = "Verificando API";

  const resultado = await api("GET", "/health");
  selo.dataset.state = resultado.ok ? "on" : "off";
  $("api-status-texto").textContent = resultado.ok ? "API online" : "API offline";
}

function ehAdmin() {
  return estado.usuario?.role === "ADMIN";
}

function mostrarAcoesDeAdmin() {
  return ehAdmin() || $("mostrar-admin").checked;
}

function selecionarAbaAuth(qual) {
  for (const aba of document.querySelectorAll("[data-auth]")) {
    aba.setAttribute("aria-selected", String(aba.dataset.auth === qual));
  }
  formLogin.hidden = qual !== "login";
  formCadastro.hidden = qual !== "cadastro";
  mostrarMensagem("conta-msg", "", "ok");
  atualizarPalco();
}

function selecionarAba(qual) {
  estado.aba = qual;
  for (const aba of document.querySelectorAll("[data-tab]")) {
    aba.setAttribute("aria-selected", String(aba.dataset.tab === qual));
  }
  for (const painel of document.querySelectorAll("[data-panel]")) {
    painel.hidden = painel.dataset.panel !== qual;
  }
  if (qual === "todas") carregarTodasReservas();
}

function atualizarTela() {
  const logado = Boolean(estado.usuario);

  $("shell").dataset.view = logado ? "app" : "auth";
  $("view-auth").hidden = logado;
  $("view-app").hidden = !logado;
  $("perfil").hidden = !logado;
  $("badge-cadeado").toggleAttribute("hidden", logado);
  $("badge-calendario").toggleAttribute("hidden", !logado);
  $("aba-todas").hidden = !ehAdmin();

  if (logado) {
    $("usuario-nome").textContent = estado.usuario.name;
    $("usuario-email").textContent = estado.usuario.email;

    const papel = $("usuario-papel");
    papel.textContent = estado.usuario.role;
    papel.className = `tag ${ehAdmin() ? "admin" : ""}`;
  }

  atualizarPermissoes();
  atualizarPalco();
}

function atualizarPermissoes() {
  const acoes = mostrarAcoesDeAdmin();

  $("aviso-papel").hidden = !estado.usuario || ehAdmin();
  formSala.hidden = !acoes;

  renderizarSalas();
}

function sair(motivo = "") {
  estado.token = "";
  estado.usuario = null;
  estado.salas = [];
  estado.reservas = [];
  $("reservas-lista").replaceChildren();
  $("reservas-vazio").hidden = true;
  $("todas-lista").replaceChildren();
  $("todas-vazio").hidden = true;
  $("resposta-linha").className = "resposta-linha";
  $("resposta-linha").textContent = "Nenhuma requisição da sessão atual.";
  $("resposta-corpo").textContent = "";
  $("mostrar-admin").checked = false;
  prepararFormularioReserva();
  cancelarEdicao();
  selecionarAba("salas");
  selecionarAbaAuth("login");
  atualizarTela();
  limparMensagens();
  if (motivo) mostrarMensagem("conta-msg", motivo, "erro");
}

for (const aba of document.querySelectorAll("[data-auth]")) aba.onclick = () => selecionarAbaAuth(aba.dataset.auth);
for (const aba of document.querySelectorAll("[data-tab]")) aba.onclick = () => selecionarAba(aba.dataset.tab);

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
  selecionarAba("salas");
  atualizarTela();
  await Promise.all([carregarSalas(), carregarMinhasReservas()]);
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
  selecionarAbaAuth("login");
  formLogin.elements.namedItem("email").value = resultado.dados.email;
  formLogin.elements.namedItem("password").focus();
  mostrarMensagem("conta-msg", "Conta criada. Agora é só entrar.", "ok");
};

$("perfil").onclick = () => api("GET", "/auth/me");
$("sair").onclick = () => sair();
$("health").onclick = verificarApi;

function nomeDaSala(sala) {
  return `${TIPOS[sala.type] ?? sala.type} ${sala.number}`;
}

function criar(tag, classe, texto) {
  const elemento = document.createElement(tag);
  if (classe) elemento.className = classe;
  if (texto !== undefined) elemento.textContent = texto;
  return elemento;
}

function botaoLink(texto, aoClicar, perigo = false) {
  const elemento = criar("button", `btn-link${perigo ? " danger" : ""}`, texto);
  elemento.type = "button";
  elemento.onclick = aoClicar;
  return elemento;
}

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
  atualizarPalco();
}

function renderizarSalas() {
  preencherSalasDaReserva();

  const lista = $("salas-lista");
  const acoes = mostrarAcoesDeAdmin();

  lista.replaceChildren();
  $("salas-vazio").hidden = !estado.usuario || estado.salas.length > 0;

  for (const sala of estado.salas) {
    const item = criar("li", `item${sala.id === estado.editandoId ? " editando" : ""}`);

    const info = criar("div", "item-info");
    info.append(criar("div", "item-titulo", nomeDaSala(sala)), criar("div", "item-sub", `ID ${sala.id}`));

    const lado = criar("div", "item-acoes");
    lado.append(criar("span", `tag ${sala.active ? "ok" : "off"}`, sala.active ? "Ativa" : "Inativa"));
    if (acoes) {
      lado.append(botaoLink("Editar", () => iniciarEdicao(sala)), botaoLink("Excluir", () => excluirSala(sala), true));
    }

    item.append(info, lado);
    lista.append(item);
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
  if (!confirm(`Excluir "${nomeDaSala(sala)}"? Esta ação não pode ser desfeita.`)) return;

  const resultado = await api("DELETE", `/rooms/${sala.id}`);

  if (!resultado.ok) {
    mostrarMensagem("salas-msg", resultado.mensagem || "Não foi possível excluir a sala.", "erro");
    return;
  }

  if (estado.editandoId === sala.id) cancelarEdicao();
  mostrarMensagem("salas-msg", "Sala excluída.", "ok");
  await carregarSalas();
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

function formatarPeriodo(inicio, fim) {
  const data = new Date(inicio).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" });
  const hora = (iso) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return `${data} · ${hora(inicio)} → ${hora(fim)}`;
}

function renderizarMinhasReservas(reservas) {
  const lista = $("reservas-lista");
  lista.replaceChildren();
  $("reservas-vazio").hidden = reservas.length > 0;

  for (const reserva of reservas) {
    const item = criar("li", "item");

    const info = criar("div", "item-info");
    info.append(
      criar("div", "item-titulo", nomeDaSala(reserva.room)),
      criar("div", "item-sub", `#${reserva.id} · ${formatarPeriodo(reserva.start, reserva.end)}`),
    );

    const ativa = reserva.status === "ACTIVE";
    const lado = criar("div", "item-acoes");
    lado.append(criar("span", `tag ${ativa ? "ok" : "erro"}`, ativa ? "Ativa" : "Cancelada"));
    if (ativa) lado.append(botaoLink("Cancelar", () => cancelarReserva(reserva.id), true));

    item.append(info, lado);
    lista.append(item);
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
  estado.reservas = resultado.dados;
  renderizarMinhasReservas(resultado.dados);
  atualizarPalco();
}

function renderizarTodasReservas(reservas) {
  const lista = $("todas-lista");
  lista.replaceChildren();
  $("todas-vazio").hidden = reservas.length > 0;

  for (const reserva of reservas) {
    const item = criar("li", "item");

    const info = criar("div", "item-info");
    info.append(
      criar("div", "item-titulo", nomeDaSala(reserva.room)),
      criar("div", "item-sub", `#${reserva.id} · ${formatarPeriodo(reserva.start, reserva.end)}`),
      criar("div", "item-sub", `${reserva.user.name} · ${reserva.user.email}`),
    );

    const ativa = reserva.status === "ACTIVE";
    const lado = criar("div", "item-acoes");
    lado.append(criar("span", `tag ${ativa ? "ok" : "erro"}`, ativa ? "Ativa" : "Cancelada"));
    if (ativa) lado.append(botaoLink("Cancelar", () => cancelarReserva(reserva.id, "todas-msg"), true));

    item.append(info, lado);
    lista.append(item);
  }
}

async function carregarTodasReservas(exibirResposta = false) {
  const token = estado.token;
  if (!token || !ehAdmin()) return;
  const resultado = await api("GET", "/reservations", undefined, exibirResposta);
  if (token !== estado.token) return;

  if (!resultado.ok) {
    mostrarMensagem("todas-msg", resultado.mensagem || "Não foi possível carregar as reservas.", "erro");
    return;
  }

  mostrarMensagem("todas-msg", "", "ok");
  renderizarTodasReservas(resultado.dados);
}

async function cancelarReserva(id, mensagemId = "lista-reservas-msg") {
  if (!confirm(`Cancelar a reserva #${id}?`)) return;

  const token = estado.token;
  const resultado = await api("PATCH", `/reservations/${id}/cancel`);
  if (token !== estado.token) return;

  if (!resultado.ok) {
    if (resultado.status === 409) await Promise.all([carregarMinhasReservas(), carregarTodasReservas()]);
    mostrarMensagem(mensagemId, resultado.mensagem || "Não foi possível cancelar a reserva.", "erro");
    return;
  }

  await Promise.all([carregarMinhasReservas(), carregarTodasReservas()]);
  mostrarMensagem(mensagemId, `Reserva #${id} cancelada.`, "ok");
}

$("atualizar-reservas").onclick = () => carregarMinhasReservas(true);
$("atualizar-todas").onclick = () => carregarTodasReservas(true);
$("atualizar").onclick = carregarSalas;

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

function dataPadrao() {
  const agora = new Date();
  const ultimoInicio = emMinutos(HORARIOS[HORARIOS.length - 2]);
  if (agora.getHours() * 60 + agora.getMinutes() < ultimoInicio) return hoje();

  const amanha = new Date(agora.getTime() + 24 * 3600 * 1000 - agora.getTimezoneOffset() * 60000);
  return amanha.toISOString().slice(0, 10);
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
  data.value = dataPadrao();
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

$("cancelar-edicao").onclick = cancelarEdicao;
$("mostrar-admin").onchange = atualizarPermissoes;

prepararFormularioReserva();
atualizarTela();
verificarApi();
