const express = require('express');
const pool = require('./db');
const verificarToken = require('./auth');

const app = express();
app.use(express.json());

const PUERTO = process.env.PORT || 3002;
const MODALIDADES = ['presencial', 'virtual'];

// Error "esperado" del negocio (grupo lleno, no eres el creador, etc.)
class ErrorNegocio extends Error {
  constructor(status, mensaje) {
    super(mensaje);
    this.status = status;
  }
}

function manejarError(res, err) {
  if (err instanceof ErrorNegocio) {
    return res.status(err.status).json({ error: err.message });
  }
  console.error(err);
  res.status(500).json({ error: 'Error interno del servidor' });
}

// Consulta base: grupo + materia + cupos ocupados + estado calculado.
// Si la fecha ya pasó, el grupo se muestra como 'finalizado' automáticamente.
const SELECT_GRUPO = `
  SELECT g.id, g.tema, g.descripcion, g.fecha_hora, g.modalidad, g.lugar_o_enlace,
         g.cupo_maximo, g.creador_id, g.creador_nombre,
         m.id AS materia_id, m.codigo AS materia_codigo, m.nombre AS materia,
         CASE WHEN g.estado IN ('abierto', 'lleno') AND g.fecha_hora < NOW()
              THEN 'finalizado' ELSE g.estado END AS estado,
         (SELECT COUNT(*) FROM grupos.inscripciones i WHERE i.grupo_id = g.id)::int AS inscritos
  FROM grupos.grupos g
  JOIN grupos.materias m ON m.id = g.materia_id
`;

async function obtenerGrupo(id) {
  const r = await pool.query(`${SELECT_GRUPO} WHERE g.id = $1`, [id]);
  return r.rows[0];
}

function leerId(req) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new ErrorNegocio(400, 'Id de grupo inválido');
  return id;
}

// ---------- Salud (pública) ----------
app.get('/api/grupos/salud', (req, res) => {
  res.json({ estado: 'ok', servicio: 'ms-grupos' });
});

// ---------- De aquí para abajo, TODAS las rutas exigen token ----------
app.use('/api/grupos', verificarToken);

// ---------- Lista de materias ----------
app.get('/api/grupos/materias', async (req, res) => {
  try {
    const r = await pool.query('SELECT id, codigo, nombre FROM grupos.materias ORDER BY nombre');
    res.json(r.rows);
  } catch (err) { manejarError(res, err); }
});

// ---------- Mis grupos (creados + inscritos) ----------
app.get('/api/grupos/mios', async (req, res) => {
  try {
    const r = await pool.query(
      `${SELECT_GRUPO}
       WHERE g.creador_id = $1
          OR EXISTS (SELECT 1 FROM grupos.inscripciones i
                     WHERE i.grupo_id = g.id AND i.usuario_id = $1)
       ORDER BY g.fecha_hora DESC`,
      [req.usuario.id]
    );
    res.json(r.rows.map(g => ({ ...g, es_creador: g.creador_id === req.usuario.id })));
  } catch (err) { manejarError(res, err); }
});

// ---------- Buscar grupos (con filtros opcionales) ----------
// Ejemplo: /api/grupos?materia=1&modalidad=presencial&fecha=2026-12-10
app.get('/api/grupos', async (req, res) => {
  try {
    const { materia, modalidad, fecha } = req.query;
    const condiciones = ["g.estado <> 'cancelado'", 'g.fecha_hora >= NOW()'];
    const valores = [];

    // Los filtros se validan antes de llegar a la BD: un valor mal formado es un 400, no un 500
    if (materia) {
      const materiaId = Number(materia);
      if (!Number.isInteger(materiaId) || materiaId <= 0) throw new ErrorNegocio(400, 'Materia inválida');
      valores.push(materiaId);
      condiciones.push(`g.materia_id = $${valores.length}`);
    }
    if (modalidad) {
      if (!MODALIDADES.includes(modalidad)) throw new ErrorNegocio(400, 'Modalidad inválida');
      valores.push(modalidad);
      condiciones.push(`g.modalidad = $${valores.length}`);
    }
    if (fecha) {
      // Debe ser una fecha real con formato AAAA-MM-DD (rechaza "no-es-fecha" y "2026-02-30")
      const valida = /^\d{4}-\d{2}-\d{2}$/.test(fecha) &&
        !isNaN(Date.parse(fecha)) && new Date(fecha).toISOString().slice(0, 10) === fecha;
      if (!valida) throw new ErrorNegocio(400, 'Fecha inválida: usa el formato AAAA-MM-DD');
      valores.push(fecha);
      // Comparamos el día en hora de Colombia, no en UTC
      condiciones.push(`(g.fecha_hora AT TIME ZONE 'America/Bogota')::date = $${valores.length}`);
    }

    const r = await pool.query(
      `${SELECT_GRUPO} WHERE ${condiciones.join(' AND ')} ORDER BY g.fecha_hora ASC`,
      valores
    );
    res.json(r.rows);
  } catch (err) { manejarError(res, err); }
});

// ---------- Detalle de un grupo ----------
app.get('/api/grupos/:id', async (req, res) => {
  try {
    const id = leerId(req);
    const grupo = await obtenerGrupo(id);
    if (!grupo) throw new ErrorNegocio(404, 'El grupo no existe');

    const r = await pool.query(
      `SELECT usuario_id, usuario_nombre, fecha_inscripcion
       FROM grupos.inscripciones WHERE grupo_id = $1 ORDER BY fecha_inscripcion`,
      [id]
    );
    res.json({
      ...grupo,
      integrantes: r.rows,
      estoy_inscrito: r.rows.some(i => i.usuario_id === req.usuario.id),
    });
  } catch (err) { manejarError(res, err); }
});

// ---------- Crear grupo ----------
app.post('/api/grupos', async (req, res) => {
  const { materia_id, tema, descripcion, fecha_hora, modalidad, lugar_o_enlace, cupo_maximo } = req.body;
  const cliente = await pool.connect();

  try {
    if (!materia_id || !tema || !fecha_hora || !modalidad || !lugar_o_enlace || !cupo_maximo) {
      throw new ErrorNegocio(400, 'Faltan campos obligatorios');
    }
    const materiaId = Number(materia_id);
    if (!Number.isInteger(materiaId)) throw new ErrorNegocio(400, 'Materia inválida');
    if (!MODALIDADES.includes(modalidad)) throw new ErrorNegocio(400, 'Modalidad inválida');

    const cupo = Number(cupo_maximo);
    if (!Number.isInteger(cupo) || cupo < 2 || cupo > 20) {
      throw new ErrorNegocio(400, 'El cupo debe estar entre 2 y 20');
    }

    const fecha = new Date(fecha_hora);
    if (isNaN(fecha)) throw new ErrorNegocio(400, 'Fecha inválida');
    if (fecha <= new Date()) throw new ErrorNegocio(400, 'La fecha debe ser futura');

    // TRANSACCIÓN: o se crean el grupo Y la inscripción del creador, o ninguna de las dos
    await cliente.query('BEGIN');

    const r = await cliente.query(
      `INSERT INTO grupos.grupos
         (materia_id, creador_id, creador_nombre, tema, descripcion,
          fecha_hora, modalidad, lugar_o_enlace, cupo_maximo)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id`,
      [materiaId, req.usuario.id, req.usuario.nombre, tema, descripcion || null,
       fecha, modalidad, lugar_o_enlace, cupo]
    );
    const grupoId = r.rows[0].id;

    // El creador queda inscrito automáticamente
    await cliente.query(
      'INSERT INTO grupos.inscripciones (grupo_id, usuario_id, usuario_nombre) VALUES ($1, $2, $3)',
      [grupoId, req.usuario.id, req.usuario.nombre]
    );

    await cliente.query('COMMIT');
    res.status(201).json(await obtenerGrupo(grupoId));
  } catch (err) {
    await cliente.query('ROLLBACK');
    if (err.code === '23503') return res.status(400).json({ error: 'La materia no existe' });
    manejarError(res, err);
  } finally {
    cliente.release();
  }
});

// ---------- Unirse a un grupo ----------
app.post('/api/grupos/:id/unirse', async (req, res) => {
  const cliente = await pool.connect();

  try {
    const id = leerId(req);
    await cliente.query('BEGIN');

    // FOR UPDATE bloquea la fila del grupo hasta el COMMIT.
    // Si dos personas intentan tomar el último cupo al mismo tiempo,
    // la segunda ESPERA aquí hasta que la primera termine.
    const rg = await cliente.query(
      'SELECT cupo_maximo, estado, fecha_hora FROM grupos.grupos WHERE id = $1 FOR UPDATE',
      [id]
    );
    const grupo = rg.rows[0];

    if (!grupo) throw new ErrorNegocio(404, 'El grupo no existe');
    if (grupo.estado === 'cancelado') throw new ErrorNegocio(400, 'Este grupo fue cancelado');
    if (grupo.fecha_hora < new Date()) throw new ErrorNegocio(400, 'Este grupo ya finalizó');

    const ya = await cliente.query(
      'SELECT 1 FROM grupos.inscripciones WHERE grupo_id = $1 AND usuario_id = $2',
      [id, req.usuario.id]
    );
    if (ya.rowCount > 0) throw new ErrorNegocio(409, 'Ya estás inscrito en este grupo');

    const rc = await cliente.query(
      'SELECT COUNT(*)::int AS total FROM grupos.inscripciones WHERE grupo_id = $1',
      [id]
    );
    const inscritos = rc.rows[0].total;
    if (inscritos >= grupo.cupo_maximo) throw new ErrorNegocio(409, 'El grupo está lleno');

    await cliente.query(
      'INSERT INTO grupos.inscripciones (grupo_id, usuario_id, usuario_nombre) VALUES ($1, $2, $3)',
      [id, req.usuario.id, req.usuario.nombre]
    );

    // Si con esta inscripción se completó el cupo, el grupo pasa a 'lleno'
    if (inscritos + 1 === grupo.cupo_maximo) {
      await cliente.query("UPDATE grupos.grupos SET estado = 'lleno' WHERE id = $1", [id]);
    }

    await cliente.query('COMMIT');
    res.json(await obtenerGrupo(id));
  } catch (err) {
    await cliente.query('ROLLBACK');
    manejarError(res, err);
  } finally {
    cliente.release();
  }
});

// ---------- Salirse de un grupo ----------
app.delete('/api/grupos/:id/salir', async (req, res) => {
  const cliente = await pool.connect();

  try {
    const id = leerId(req);
    await cliente.query('BEGIN');

    const rg = await cliente.query(
      'SELECT creador_id, estado FROM grupos.grupos WHERE id = $1 FOR UPDATE',
      [id]
    );
    const grupo = rg.rows[0];

    if (!grupo) throw new ErrorNegocio(404, 'El grupo no existe');
    if (grupo.creador_id === req.usuario.id) {
      throw new ErrorNegocio(400, 'Eres el creador: si no puedes asistir, cancela el grupo');
    }

    const borrado = await cliente.query(
      'DELETE FROM grupos.inscripciones WHERE grupo_id = $1 AND usuario_id = $2',
      [id, req.usuario.id]
    );
    if (borrado.rowCount === 0) throw new ErrorNegocio(404, 'No estás inscrito en este grupo');

    // Se liberó un cupo: si estaba lleno, vuelve a abrirse
    if (grupo.estado === 'lleno') {
      await cliente.query("UPDATE grupos.grupos SET estado = 'abierto' WHERE id = $1", [id]);
    }

    await cliente.query('COMMIT');
    res.json(await obtenerGrupo(id));
  } catch (err) {
    await cliente.query('ROLLBACK');
    manejarError(res, err);
  } finally {
    cliente.release();
  }
});

// ---------- Cancelar un grupo (solo el creador) ----------
app.delete('/api/grupos/:id', async (req, res) => {
  try {
    const id = leerId(req);
    const r = await pool.query('SELECT creador_id, estado FROM grupos.grupos WHERE id = $1', [id]);
    const grupo = r.rows[0];

    if (!grupo) throw new ErrorNegocio(404, 'El grupo no existe');
    if (grupo.creador_id !== req.usuario.id) {
      throw new ErrorNegocio(403, 'Solo el creador puede cancelar el grupo');
    }
    if (grupo.estado === 'cancelado') throw new ErrorNegocio(400, 'El grupo ya estaba cancelado');

    // No se borra: se marca como cancelado (se conserva el historial)
    await pool.query("UPDATE grupos.grupos SET estado = 'cancelado' WHERE id = $1", [id]);
    res.json({ mensaje: 'Grupo cancelado' });
  } catch (err) { manejarError(res, err); }
});

app.listen(PUERTO, () => {
  console.log(`ms-grupos escuchando en el puerto ${PUERTO}`);
});