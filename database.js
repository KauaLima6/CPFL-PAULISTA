const { Pool } = require('pg');

const pool = process.env.DATABASE_URL
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: {
        rejectUnauthorized: false,
      },
    })
  : new Pool({
      host: 'localhost',
      port: 5432,
      user: 'postgres',
      password: 'root',
      database: 'database',
    });

pool.on('error', (err) => {
  console.error('Erro inesperado no PostgreSQL:', err);
});

module.exports = pool;