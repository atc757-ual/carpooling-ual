// npm run demo:dev
// El backend de siempre, con la base de datos de la demo y sin correo ni push.
// Ocupa el mismo puerto: para antes el npm run dev normal. Solo para desarrollo.
// demo-env va primero: cambia la base de datos antes de que arranque la app
import './demo-env';
import '../main';
