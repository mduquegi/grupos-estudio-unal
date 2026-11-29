const form = document.getElementById('form-crear');
const selectMateria = document.getElementById('select-materia');
const inputFecha = document.getElementById('fecha');
const selectModalidad = document.getElementById('modalidad');
const etiquetaLugar = document.getElementById('etiqueta-lugar');
const inputLugar = document.getElementById('lugar');
const mensaje = document.getElementById('mensaje');

function mostrarMensaje(texto, tipo = 'error') {
  mensaje.textContent = texto;
  mensaje.className = `mensaje ${tipo}`;
}

async function cargarMaterias() {
  try {
    const materias = await peticion('/grupos/materias');
    selectMateria.innerHTML += materias
      .map(m => `<option value="${m.id}">${escapar(m.nombre)}</option>`)
      .join('');
  } catch (err) {
    mostrarMensaje('No se pudieron cargar las materias');
  }
}

// El calendario no deja elegir fechas pasadas
function fijarFechaMinima() {
  const ahora = new Date();
  ahora.setMinutes(ahora.getMinutes() - ahora.getTimezoneOffset()); // pasa a hora local
  inputFecha.min = ahora.toISOString().slice(0, 16);                // formato 2026-12-10T16:00
}

// El campo "Lugar" cambia según la modalidad
selectModalidad.addEventListener('change', () => {
  const virtual = selectModalidad.value === 'virtual';
  etiquetaLugar.textContent = virtual ? 'Enlace de la reunión' : 'Lugar';
  inputLugar.placeholder = virtual
    ? 'Ej: meet.google.com/abc-defg-hij'
    : 'Ej: Biblioteca Central, piso 2';
});

form.addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const datos = Object.fromEntries(new FormData(form));

  // datetime-local no incluye zona horaria: le decimos que es hora de Colombia (UTC-5)
  datos.fecha_hora = `${datos.fecha_hora}:00-05:00`;
  datos.materia_id = Number(datos.materia_id);
  datos.cupo_maximo = Number(datos.cupo_maximo);

  const boton = form.querySelector('button[type="submit"]');
  boton.disabled = true; // evita crear el grupo dos veces con doble clic

  try {
    const grupo = await peticion('/grupos', { method: 'POST', body: datos });
    location.href = `grupo.html?id=${grupo.id}`; // lleva directo al grupo creado
  } catch (err) {
    mostrarMensaje(err.message);
    boton.disabled = false;
  }
});

if (iniciarPaginaPrivada()) {
  cargarMaterias();
  fijarFechaMinima();
}