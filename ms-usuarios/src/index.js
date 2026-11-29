const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('./db');

const app = express();
app.use(express.json()); // permite leer JSON en el cuerpo de las peticiones

const JWT_SECRET = process.env.JWT_SECRET;
const PUERTO = process.env.PORT || 3001;

// ---------- Middleware: verifica el token ----------
function verificarToken(req, res, next) {
  const encabezado = req.headers.authorization || '';
  const token = encabezado.startsWith('Bearer ') ? encabezado.slice(7) : null;

  if (!token) return res.status(401).json({ error: 'Debes iniciar sesión' });

  try {
    req.usuario = jwt.verify(token, JWT_SECRET); // { id, nombre }
    next();
  } catch {
    return res.status(401).json({ error: 'Token inválido o vencido' });
  }
}

// ---------- Salud: para comprobar que el servicio está vivo ----------
app.get('/api/usuarios/salud', (req, res) => {
  res.json({ estado: 'ok', servicio: 'ms-usuarios' });
});

// ---------- Registro ----------
app.post('/api/usuarios/registro', async (req, res) => {
  const { nombre, correo, password, carrera } = req.body;

  if (!nombre || !correo || !password) {
    return res.status(400).json({ error: 'Nombre, correo y contraseña son obligatorios' });
  }
  if (!correo.toLowerCase().endsWith('@unal.edu.co')) {
    return res.status(400).json({ error: 'Debes usar tu correo @unal.edu.co' });
  }
  if (password.length < 8) {
    return res.status(400).json({ error: 'La contraseña debe tener al menos 8 caracteres' });
  }

  try {
    const hash = await bcrypt.hash(password, 10);
    const resultado = await pool.query(
      `INSERT INTO usuarios.usuarios (nombre, correo, password_hash, carrera)
       VALUES ($1, $2, $3, $4)
       RETURNING id, nombre, correo, carrera`,
      [nombre, correo.toLowerCase(), hash, carrera || null]
    );
    res.status(201).json(resultado.rows[0]);
  } catch (err) {
    if (err.code === '23505') { // código de PostgreSQL para "valor duplicado"
      return res.status(409).json({ error: 'Ese correo ya está registrado' });
    }
    console.error(err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// ---------- Inicio de sesión ----------
app.post('/api/usuarios/login', async (req, res) => {
  const { correo, password } = req.body;

  if (!correo || !password) {
    return res.status(400).json({ error: 'Correo y contraseña son obligatorios' });
  }

  try {
    const resultado = await pool.query(
      'SELECT * FROM usuarios.usuarios WHERE correo = $1',
      [correo.toLowerCase()]
    );
    const usuario = resultado.rows[0];

    // Mismo mensaje si no existe o si la contraseña está mal (no damos pistas)
    if (!usuario || !(await bcrypt.compare(password, usuario.password_hash))) {
      return res.status(401).json({ error: 'Correo o contraseña incorrectos' });
    }

    const token = jwt.sign(
      { id: usuario.id, nombre: usuario.nombre },
      JWT_SECRET,
      { expiresIn: '8h' }
    );

    res.json({
      token,
      usuario: { id: usuario.id, nombre: usuario.nombre, correo: usuario.correo, carrera: usuario.carrera }
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// ---------- Perfil (ruta protegida) ----------
app.get('/api/usuarios/perfil', verificarToken, async (req, res) => {
  try {
    const resultado = await pool.query(
      'SELECT id, nombre, correo, carrera, creado_en FROM usuarios.usuarios WHERE id = $1',
      [req.usuario.id]
    );
    if (!resultado.rows[0]) return res.status(404).json({ error: 'Usuario no encontrado' });
    res.json(resultado.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

app.listen(PUERTO, () => {
  console.log(`ms-usuarios escuchando en el puerto ${PUERTO}`);
});