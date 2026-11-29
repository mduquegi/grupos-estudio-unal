const resultados = document.getElementById('resultados');
const pestanas = document.querySelectorAll('.pestanas button');

let misGrupos = [];          // se piden UNA vez al servidor...
let filtroActual = 'creados'; // ...y se filtran aquí al cambiar de pestaña

function pintar() {
  const lista = misGrupos.filter(g =>
    filtroActual === 'creados' ? g.es_creador : !g.es_creador
  );

  if (lista.length) {
    resultados.innerHTML = lista.map(tarjetaGrupo).join('');
  } else if (filtroActual === 'creados') {
    resultados.innerHTML = '<div class="vacio">Aún no has creado grupos.<br><a href="crear.html">Crear uno</a></div>';
  } else {
    resultados.innerHTML = '<div class="vacio">Aún no te has unido a ningún grupo.<br><a href="index.html">Buscar grupos</a></div>';
  }
}

pestanas.forEach(boton => {
  boton.addEventListener('click', () => {
    filtroActual = boton.dataset.filtro;
    pestanas.forEach(b => b.classList.toggle('activa', b === boton));
    pintar();
  });
});

async function cargar() {
  resultados.innerHTML = '<p class="vacio">Cargando…</p>';
  try {
    misGrupos = await peticion('/grupos/mios');
    pintar();
  } catch (err) {
    resultados.innerHTML = `<p class="vacio error">${escapar(err.message)}</p>`;
  }
}

if (iniciarPaginaPrivada()) cargar();