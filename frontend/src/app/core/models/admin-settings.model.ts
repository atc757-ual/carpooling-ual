import { SearchRangeControl } from './platform-settings.model';

// Los ajustes de la plataforma en el panel (GET/PATCH /api/admin/settings),
// con su último cambio: sin fecha si nadie los ha cambiado y sin quién si su
// cuenta ya no existe
export interface AdminPlatformSettings {
  multiDayPublishing: boolean;
  // Minutos de espera a partir de los que se avisa al pasajero de que su
  // conductor llega tarde (solo en el panel)
  delayThresholdMin: number;
  // Plazas que puede pedir un pasajero en una solicitud (1: solo la suya)
  maxSeatsPerRequest: number;
  // Los correos salen por el servidor SMTP real de las pruebas (solo a las
  // direcciones permitidas); si no, todos van a Mailpit
  externalMailDelivery: boolean;
  // Si el servidor tiene el SMTP real en su .env: sin él no se puede encender
  externalMailAvailable: boolean;
  // Las únicas direcciones que reciben por el servidor real (se cambian aquí)
  externalMailRecipients: string[];
  // Simulación diaria (sintética): un día simulado por fecha en el worker
  dailySimulation: boolean;
  // El escenario que simula cada día (S1 a S5), frente a S0
  dailySimulationScenario: string;
  // Margen horario de la simulación diaria (0: el del escenario); lo puede
  // cambiar una sugerencia del gemelo aceptada
  dailySimulationTimeWindowMin: number;
  // Cómo se elige el rango de horas en Buscar (para probar las dos variantes)
  searchRangeControl: SearchRangeControl;
  updatedAt: string | null;
  updatedBy: { id: string; name: string } | null;
}

// Los ajustes que cambian; los que no van siguen igual
export type PlatformSettingsChange = Partial<
  Pick<
    AdminPlatformSettings,
    | 'multiDayPublishing'
    | 'delayThresholdMin'
    | 'maxSeatsPerRequest'
    | 'externalMailDelivery'
    | 'externalMailRecipients'
    | 'dailySimulation'
    | 'dailySimulationScenario'
    | 'dailySimulationTimeWindowMin'
    | 'searchRangeControl'
  >
>;
