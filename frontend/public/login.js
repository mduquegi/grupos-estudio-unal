// Si ya hay sesión, no tiene sentido mostrar el login
if (obtenerToken()) location.href = 'index.html';

const formLogin = document.getElementById('form-login');
const formRegistro = document.getElementById('form-registro');
const tabLogin = document.getElementById('tab-login');
const tabRegistro = document.getElementById('tab-registro');
const mensaje = document.getElementById('mensaje');

function mostrarMensaje(texto, tipo = 'error') {
  mensaje.textContent = texto;
  mensaje.className = `mensaje ${tipo}`;
}

function mostrarFormulario(cual) {
  const esLogin = cual === 'login';
  formLogin.hidden = !esLogin;
  formRegistro.hidden = esLogin;
  tabLogin.classList.toggle('activa', esLogin);
  tabRegistro.classList.toggle('activa', !esLogin);
  mostrarMensaje('');
}

tabLogin.addEventListener('click', () => mostrarFormulario('login'));
tabRegistro.addEventListener('click', () => mostrarFormulario('registro'));

async function iniciarSesion(correo, password) {
  const datos = await peticion('/usuarios/login', {
    method: 'POST',
    body: { correo, password },
  });
  guardarSesion(datos.token, datos.usuario);
  location.href = 'index.html';
}

formLogin.addEventListener('submit', async (evento) => {
  evento.preventDefault(); // evita que el formulario recargue la página
  const datos = Object.fromEntries(new FormData(formLogin));
  try {
    await iniciarSesion(datos.correo, datos.password);
  } catch (err) {
    mostrarMensaje(err.message);
  }
});

formRegistro.addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const datos = Object.fromEntries(new FormData(formRegistro));

  // Validación en el navegador: no hace falta llamar al servidor para esto
  if (datos.password !== datos.confirmar) {
    mostrarMensaje('Las contraseñas no coinciden');
    return;
  }
  delete datos.confirmar; // el backend no necesita este campo

  try {
    await peticion('/usuarios/registro', { method: 'POST', body: datos });
    await iniciarSesion(datos.correo, datos.password); // entra directo tras registrarse
  } catch (err) {
    mostrarMensaje(err.message);
  }
});