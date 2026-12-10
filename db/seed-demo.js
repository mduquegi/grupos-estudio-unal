/**
 * Seeder de datos de demostración — Grupos de Estudio UNAL
 *
 * Uso (con los contenedores encendidos):
 *   node db/seed-demo.js
 *
 * Crea 5 estudiantes @unal.edu.co y 6 grupos de estudio variados
 * (presenciales, virtuales, abiertos, con 1 último cupo, llenos y cancelados)
 * usando la API real a través de Nginx (http://localhost:8080/api).
 */

const BASE = process.env.BASE_URL || 'http://localhost:8080/api';
const CLAVE_DEMO = 'unal1234';

const USUARIOS_DEMO = [
  { nombre: 'Mariana Duque',   correo: 'mduque@unal.edu.co',   carrera: 'Ingeniería de Sistemas y Computación' },
  { nombre: 'Carlos Ramírez',  correo: 'cramirez@unal.edu.co', carrera: 'Ingeniería Electrónica' },
  { nombre: 'Laura Gómez',     correo: 'lgomez@unal.edu.co',   carrera: 'Estadística' },
  { nombre: 'Andrés Torres',   correo: 'atorres@unal.edu.co',  carrera: 'Ciencias de la Computación' },
  { nombre: 'Valentina Rojas', correo: 'vrojas@unal.edu.co',   carrera: 'Matemáticas' },
];

// Genera una fecha futura en hora de Colombia (UTC-5) a "dias" desde hoy
function fechaFuturaColombia(dias, hora = '14:00') {
  const fecha = new Date();
  fecha.setDate(fecha.getDate() + dias);
  const yyyy = fecha.getFullYear();
  const mm = String(fecha.getMonth() + 1).padStart(2, '0');
  const dd = String(fecha.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hora}:00-05:00`;
}

async function api(metodo, ruta, token = null, body = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${BASE}${ruta}`, {
    method: metodo,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const datos = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, datos };
}

async function asegurarUsuario(u) {
  // Intenta registrar; si ya existe (409), simplemente inicia sesión
  const reg = await api('POST', '/usuarios/registro', null, {
    nombre: u.nombre,
    correo: u.correo,
    password: CLAVE_DEMO,
    carrera: u.carrera,
  });

  if (!reg.ok && reg.status !== 409) {
    throw new Error(`Error registrando ${u.correo}: ${reg.datos.error || reg.status}`);
  }

  const login = await api('POST', '/usuarios/login', null, {
    correo: u.correo,
    password: CLAVE_DEMO,
  });

  if (!login.ok) {
    throw new Error(`No se pudo iniciar sesión con ${u.correo}: ${login.datos.error || login.status}`);
  }

  return login.datos.token;
}

async function main() {
  console.log('Verificando conexión con http://localhost:8080 ...');
  try {
    const salud = await api('GET', '/usuarios/salud');
    if (!salud.ok) throw new Error(`Estado HTTP ${salud.status}`);
  } catch {
    console.error('\n[ERROR] No se pudo conectar a http://localhost:8080.');
    console.error('Asegúrate de tener Docker Desktop abierto y ejecutar primero:');
    console.error('  docker compose up -d --build\n');
    process.exit(1);
  }

  console.log('1. Creando o recuperando estudiantes de demostración...');
  const tokens = {};
  for (const u of USUARIOS_DEMO) {
    tokens[u.correo] = await asegurarUsuario(u);
    console.log(`   [OK] ${u.nombre} <${u.correo}>`);
  }

  const tMariana   = tokens['mduque@unal.edu.co'];
  const tCarlos    = tokens['cramirez@unal.edu.co'];
  const tLaura     = tokens['lgomez@unal.edu.co'];
  const tAndres    = tokens['atorres@unal.edu.co'];
  const tValentina = tokens['vrojas@unal.edu.co'];

  // Obtenemos el catálogo real de materias para mapear código -> id
  const resMaterias = await api('GET', '/grupos/materias', tMariana);
  const idMateria = Object.fromEntries(resMaterias.datos.map(m => [m.codigo, m.id]));

  // Revisamos si los grupos demo ya existen para no duplicarlos si se corre dos veces
  const existentes = await api('GET', '/grupos', tMariana);
  const temasExistentes = new Set((existentes.datos || []).map(g => g.tema));

  const definiciones = [
    {
      creador: tMariana,
      inscritosExtra: [tLaura, tAndres],
      datos: {
        materia_id: idMateria['CALC-DIF'],
        tema: 'Taller de optimización y regla de la cadena',
        descripcion: 'Vamos a resolver el taller 3 y ejercicios de parciales anteriores. Traigan calculadora y apuntes.',
        fecha_hora: fechaFuturaColombia(1, '14:00'),
        modalidad: 'presencial',
        lugar_o_enlace: 'Biblioteca Central, piso 2 — mesas grupales',
        cupo_maximo: 5,
      },
    },
    {
      // Queda con 3/4 inscritos (1 último cupo libre) para probar "Unirse" con Mariana en vivo
      creador: tCarlos,
      inscritosExtra: [tLaura, tValentina],
      datos: {
        materia_id: idMateria['PROG-1'],
        tema: 'Simulacro Parcial 2: recursión y arreglos',
        descripcion: 'Resolveremos 4 problemas tipo parcial compartiendo pantalla paso a paso.',
        fecha_hora: fechaFuturaColombia(2, '18:00'),
        modalidad: 'virtual',
        lugar_o_enlace: 'https://meet.google.com/una-prog-est',
        cupo_maximo: 4,
      },
    },
    {
      // Queda lleno (2/2) para mostrar la etiqueta "Lleno" en el buscador
      creador: tLaura,
      inscritosExtra: [tAndres],
      datos: {
        materia_id: idMateria['ALG-LIN'],
        tema: 'Valores y vectores propios — ejercicios tipo parcial',
        descripcion: 'Repaso intensivo de diagonalización y polinomio característico.',
        fecha_hora: fechaFuturaColombia(3, '10:00'),
        modalidad: 'presencial',
        lugar_o_enlace: 'Edificio 453 (Aulas de Ingeniería), sala de estudio piso 1',
        cupo_maximo: 2,
      },
    },
    {
      // Mariana está inscrita como participante (aparece en "Mis grupos -> Me uní")
      creador: tValentina,
      inscritosExtra: [tMariana],
      datos: {
        materia_id: idMateria['PROB-EST'],
        tema: 'Variables aleatorias continuas y teorema de Bayes',
        descripcion: 'Repaso de distribuciones normal y exponencial antes del quiz.',
        fecha_hora: fechaFuturaColombia(4, '16:00'),
        modalidad: 'virtual',
        lugar_o_enlace: 'https://meet.google.com/est-unal-bay',
        cupo_maximo: 6,
      },
    },
    {
      creador: tAndres,
      inscritosExtra: [tCarlos],
      datos: {
        materia_id: idMateria['FIS-MEC'],
        tema: 'Conservación de energía y cantidad de movimiento',
        descripcion: 'Ejercicios de colisiones elásticas e inelásticas del libro de Sears.',
        fecha_hora: fechaFuturaColombia(5, '09:00'),
        modalidad: 'presencial',
        lugar_o_enlace: 'Hemeroteca Nacional Universitaria, sala grupal',
        cupo_maximo: 5,
      },
    },
    {
      // Grupo cancelado por Mariana (aparece en "Mis grupos -> Creados por mí" con estado Cancelado)
      creador: tMariana,
      inscritosExtra: [],
      cancelar: true,
      datos: {
        materia_id: idMateria['CALC-INT'],
        tema: 'Integración por fracciones parciales (sesión reprogramada)',
        descripcion: 'Se movió de horario por cruce con laboratorio.',
        fecha_hora: fechaFuturaColombia(2, '11:00'),
        modalidad: 'presencial',
        lugar_o_enlace: 'Edificio 404 (Matemáticas y Física), piso 2',
        cupo_maximo: 4,
      },
    },
  ];

  console.log('\n2. Sembrando grupos de estudio...');
  const miosMariana = await api('GET', '/grupos/mios', tMariana);
  const temasMios = new Set((miosMariana.datos || []).map(g => g.tema));

  for (const def of definiciones) {
    if (temasExistentes.has(def.datos.tema) || temasMios.has(def.datos.tema)) {
      console.log(`   [Ya existe] ${def.datos.tema}`);
      continue;
    }

    const creado = await api('POST', '/grupos', def.creador, def.datos);
    if (!creado.ok) {
      console.error(`   [Error] No se pudo crear "${def.datos.tema}":`, creado.datos);
      continue;
    }

    const grupoId = creado.datos.id;
    for (const tokenInvitado of def.inscritosExtra) {
      await api('POST', `/grupos/${grupoId}/unirse`, tokenInvitado);
    }

    if (def.cancelar) {
      await api('DELETE', `/grupos/${grupoId}`, def.creador);
      console.log(`   [Creado y cancelado] ${def.datos.tema}`);
    } else {
      console.log(`   [Creado] ${def.datos.tema}`);
    }
  }

  console.log('\n=============================================================');
  console.log(' ¡Datos de demostración listos en http://localhost:8080 !');
  console.log('=============================================================');
  console.log(` Contraseña para todas las cuentas demo: ${CLAVE_DEMO}\n`);
  console.log(' Cuenta principal sugerida (ventana normal):');
  console.log('   Correo: mduque@unal.edu.co');
  console.log('   Clave:  unal1234\n');
  console.log(' Segunda cuenta sugerida (ventana incógnito):');
  console.log('   Correo: cramirez@unal.edu.co');
  console.log('   Clave:  unal1234');
  console.log('=============================================================\n');
}

main().catch(err => {
  console.error('\n[ERROR]', err.message);
  process.exit(1);
});
