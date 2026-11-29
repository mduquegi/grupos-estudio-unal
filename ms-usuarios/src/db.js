const { Pool } = require('pg');

// La dirección de la BD llega por variable de entorno (desde docker-compose)
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

module.exports = pool;