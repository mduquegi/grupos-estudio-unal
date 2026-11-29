const API = '/api';

// ---------- Sesión (se guarda en el navegador) ----------
function obtenerToken() {
  return localStorage.getItem('token');
}

function obtenerUsuario() {
  return JSON.parse(localStorage.getItem('usuario') || 'null');
}

function guardarSesion(token, usuario) {
  localStorage.setItem('token', token);
  localStorage.setItem('usuario', JSON.stringify(usuario));
}

function cerrarSesion() {
  localStorage.removeItem('token');
  localStorage.removeItem('usuario');
  location.href = 'login.html';
}

// ---------- Llamar a la API ----------
// Agrega el token automáticamente y convierte los errores en excepciones
async function peticion(ruta, opciones = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const token = obtenerToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const respuesta = await fetch(API + ruta, {
    method: opciones.method || 'GET',
    headers,
    body: opciones.body ? JSON.stringify(opciones.body) : undefined,
  });

  const datos = await respuesta.json().catch(() => ({}));

  // Si el token venció, se cierra la sesión
  if (respuesta.status === 401 && token) {
    cerrarSesion();
  }
  if (!respuesta.ok) {
    throw new Error(datos.error || 'Ocurrió un error inesperado');
  }
  return datos;
}

// ---------- Páginas que exigen sesión ----------
function iniciarPaginaPrivada() {
  if (!obtenerToken()) {
    location.href = 'login.html';
    return false;
  }
  document.getElementById('saludo').textContent = `Hola, ${obtenerUsuario().nombre}`;
  document.getElementById('salir').addEventListener('click', cerrarSesion);
  return true;
}

// ---------- Utilidades ----------
// Evita que un texto escrito por un usuario se ejecute como HTML (ataque XSS)
function escapar(texto) {
  const div = document.createElement('div');
  div.textContent = texto ?? '';
  return div.innerHTML;
}

// Muestra la fecha UTC del backend en hora de Colombia
function formatearFecha(fechaIso) {
  return new Date(fechaIso).toLocaleString('es-CO', {
    timeZone: 'America/Bogota',
    weekday: 'short', day: 'numeric', month: 'short',
    hour: 'numeric', minute: '2-digit',
  });
}