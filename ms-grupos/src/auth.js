const jwt = require('jsonwebtoken');

// Verifica el token SIN preguntarle a ms-usuarios:
// basta con conocer el mismo JWT_SECRET para comprobar la firma.
function verificarToken(req, res, next) {
  const encabezado = req.headers.authorization || '';
  const token = encabezado.startsWith('Bearer ') ? encabezado.slice(7) : null;

  if (!token) return res.status(401).json({ error: 'Debes iniciar sesión' });

  try {
    req.usuario = jwt.verify(token, process.env.JWT_SECRET); // { id, nombre }
    next();
  } catch {
    return res.status(401).json({ error: 'Token inválido o vencido' });
  }
}

module.exports = verificarToken;