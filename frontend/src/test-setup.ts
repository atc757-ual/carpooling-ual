// jsdom 31.3 trae window.matchMedia y simula una pantalla de 1024 px: sin
// esto, las consultas de escritorio (min-width: 768px) se cumplen en todos
// los tests y los componentes pintan la versión de escritorio. Los tests se
// escribieron con un jsdom sin matchMedia; se quita para que sigan corriendo
// igual. Los que necesitan una pantalla concreta la simulan con
// vi.stubGlobal('matchMedia', ...).
Object.defineProperty(globalThis, 'matchMedia', {
  configurable: true,
  writable: true,
  value: undefined,
});
