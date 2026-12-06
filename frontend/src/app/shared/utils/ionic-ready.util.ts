// Cada cuánto y cuántas veces se mira si Ionic ya ha dibujado un componente
const CHECK_MS = 20;
const MAX_CHECKS = 50;

// Espera a que Ionic haya dibujado un componente suyo (le pone la clase
// «hydrated»), como mucho un segundo. Con los componentes sueltos de Ionic
// (los de @ionic/angular) no existe componentOnReady(). Recién creado (una
// ventana que se abre, las casillas del código que aparecen), su interior aún
// no está y no se le puede dar el foco ni ponerle un nombre
export function whenIonicReady(element: HTMLElement): Promise<void> {
  return new Promise((resolve) => {
    let checks = 0;
    const check = (): void => {
      if (element.classList.contains('hydrated') || ++checks >= MAX_CHECKS) {
        resolve();
        return;
      }
      setTimeout(check, CHECK_MS);
    };
    check();
  });
}
