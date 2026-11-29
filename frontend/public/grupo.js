const idGrupo = new URLSearchParams(location.search).get('id');
const detalle = document.getElementById('detalle');
const mensaje = document.getElementById('mensaje');

function mostrarMensaje(texto, tipo = 'error') {
  mensaje.textContent = texto;
  mensaje.className = `mensaje ${tipo}`;
}

// Solo se permiten enlaces http(s). Así nadie puede crear un enlace "javascript:..." malicioso
function enlaceSeguro(texto) {
  return /^https?:\/\//i.test(texto) ? texto : `https://${texto}`;
}

// Decide qué botón mostrar según quién soy y el estado del grupo
function botonAccion(g) {
  const yo = obtenerUsuario();
  const activo = g.estado === 'abierto' || g.estado === 'lleno';

  if (!activo) {
    return `<p class="aviso">Este grupo está ${ETIQUETAS_ESTADO[g.estado].toLowerCase()}.</p>`;
  }
  if (g.creador_id === yo.id) {
    return '<button class="boton-peligro" data-accion="cancelar">Cancelar grupo</button>';
  }
  if (g.estoy_inscrito) {
    return '<button class="boton-secundario" data-accion="salir">Salirme del grupo</button>';
  }
  if (g.estado === 'lleno') {
    return '<button class="boton-principal" disabled>Grupo lleno</button>';
  }
  return '<button class="boton-principal" data-accion="unirse">Unirme al grupo</button>';
}

function pintarGrupo(g) {
  const esVirtual = g.modalidad === 'virtual';
  const lugar = esVirtual
    ? `<a href="${escapar(enlaceSeguro(g.lugar_o_enlace))}" target="_blank" rel="noopener">${escapar(g.lugar_o_enlace)}</a>`
    : escapar(g.lugar_o_enlace);

  const integrantes = g.integrantes.map(i => `
    <li>
      ${escapar(i.usuario_nombre)}
      ${i.usuario_id === g.creador_id ? '<span class="insignia">Organiza</span>' : ''}
    </li>`).join('');

  detalle.innerHTML = `
    <article class="tarjeta detalle">
      <div class="grupo-cabecera">
        <span class="materia">${escapar(g.materia)}</span>
        <span class="estado estado-${g.estado}">${ETIQUETAS_ESTADO[g.estado]}</span>
      </div>
      <h2>${escapar(g.tema)}</h2>
      ${g.descripcion ? `<p class="descripcion">${escapar(g.descripcion)}</p>` : ''}

      <dl class="datos">
        <dt>Fecha</dt>      <dd>${formatearFecha(g.fecha_hora)}</dd>
        <dt>Modalidad</dt>  <dd>${esVirtual ? 'Virtual' : 'Presencial'}</dd>
        <dt>${esVirtual ? 'Enlace' : 'Lugar'}</dt> <dd>${lugar}</dd>
        <dt>Cupos</dt>      <dd>${g.inscritos} de ${g.cupo_maximo}</dd>
        <dt>Organiza</dt>   <dd>${escapar(g.creador_nombre)}</dd>
      </dl>

      <div class="acciones">${botonAccion(g)}</div>
    </article>

    <section class="tarjeta">
      <h3>Integrantes (${g.integrantes.length})</h3>
      <ul class="integrantes">${integrantes}</ul>
    </section>`;
}

async function cargarGrupo() {
  try {
    pintarGrupo(await peticion(`/grupos/${idGrupo}`));
  } catch (err) {
    detalle.innerHTML = `<p class="vacio error">${escapar(err.message)}</p>`;
  }
}

// Un solo "escuchador" para todos los botones (delegación de eventos)
detalle.addEventListener('click', async (evento) => {
  const accion = evento.target.dataset.accion;
  if (!accion) return;

  if (accion === 'cancelar' &&
      !confirm('¿Seguro que quieres cancelar este grupo? No se puede deshacer.')) {
    return;
  }

  evento.target.disabled = true; // evita doble clic
  mostrarMensaje('');

  try {
    if (accion === 'unirse') {
      await peticion(`/grupos/${idGrupo}/unirse`, { method: 'POST' });
      mostrarMensaje('¡Te uniste al grupo!', 'exito');
    }
    if (accion === 'salir') {
      await peticion(`/grupos/${idGrupo}/salir`, { method: 'DELETE' });
      mostrarMensaje('Saliste del grupo.', 'exito');
    }
    if (accion === 'cancelar') {
      await peticion(`/grupos/${idGrupo}`, { method: 'DELETE' });
      mostrarMensaje('Grupo cancelado.', 'exito');
    }
  } catch (err) {
    mostrarMensaje(err.message);
  }

  // Siempre se vuelve a pedir el grupo, para mostrar el estado REAL del servidor
  await cargarGrupo();
});

if (iniciarPaginaPrivada()) {
  if (idGrupo) {
    cargarGrupo();
  } else {
    location.href = 'index.html';
  }
}