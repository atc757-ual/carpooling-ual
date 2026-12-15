// Se carga antes de cada fichero de tests (setupFiles de Jest). Los tests entran
// en el panel como administrador solo con la contraseña, así que el doble factor
// se apaga aquí si no viene indicado: no se hereda del .env local, que lo trae
// encendido. totp.e2e-spec.ts lo enciende por su cuenta
process.env.ADMIN_TOTP_REQUIRED ??= 'false';
