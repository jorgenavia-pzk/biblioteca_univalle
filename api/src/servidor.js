// servidor.js — punto de entrada: verifica los roles de la base y levanta la API
//   npm start        (o npm run dev: se reinicia solo al guardar; las sesiones se pierden con cada reinicio)

import { app } from './app.js';
import { verificarRoles, cerrarPools } from './db.js';

const PUERTO = Number(process.env.PUERTO ?? process.env.PORT ?? 3000);

try {
  await verificarRoles();
} catch (err) {
  console.error('\nNo se pudo arrancar la API:', err.message);
  console.error('¿Está arriba la base y se corrieron api.sql y roles.sql? (README, sección "API REST")\n');
  await cerrarPools().catch(() => {});
  process.exit(1);
}

const servidor = app.listen(PUERTO, () => {
  console.log(`API en http://localhost:${PUERTO} · documentación en http://localhost:${PUERTO}/docs`);
});

// Ctrl+C o "docker compose stop": cerrar el servidor y las conexiones a la base
for (const senal of ['SIGINT', 'SIGTERM']) {
  process.on(senal, () => {
    servidor.close(() => cerrarPools().finally(() => process.exit(0)));
  });
}
