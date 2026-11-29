const formFiltros = document.getElementById('filtros');
const selectMateria = document.getElementById('select-materia');
const resultados = document.getElementById('resultados');

// Llena el <select> con las materias que vienen de la base de datos
async function cargarMaterias() {
  try {
    const materias = await peticion('/grupos/materias');
    selectMateria.innerHTML += materias
      .map(m => `<option value="${m.id}">${escapar(m.nombre)}</option>`)
      .join('');
  } catch (err) {
    console.error(err);
  }
}

async function buscar() {
  // Arma la consulta solo con los filtros que tienen valor: ?materia=1&modalidad=virtual
  const filtros = new URLSearchParams();
  for (const [campo, valor] of new FormData(formFiltros)) {
    if (valor) filtros.append(campo, valor);
  }
  const consulta = filtros.toString();

  resultados.innerHTML = '<p class="vacio">Buscando…</p>';

  try {
    const grupos = await peticion('/grupos' + (consulta ? `?${consulta}` : ''));
    resultados.innerHTML = grupos.length
      ? grupos.map(tarjetaGrupo).join('')
      : '<div class="vacio">No hay grupos con esos filtros.<br><a href="crear.html">¡Crea el primero!</a></div>';
  } catch (err) {
    resultados.innerHTML = `<p class="vacio error">${escapar(err.message)}</p>`;
  }
}

formFiltros.addEventListener('submit', (evento) => {
  evento.preventDefault();
  buscar();
});

document.getElementById('limpiar').addEventListener('click', () => {
  formFiltros.reset();
  buscar();
});

if (iniciarPaginaPrivada()) {
  cargarMaterias();
  buscar();
}