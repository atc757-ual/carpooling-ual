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
  updatedAt: string | null;
  updatedBy: { id: string; name: string } | null;
}

// Los ajustes que cambian; los que no van siguen igual
export type PlatformSettingsChange = Partial<
  Pick<AdminPlatformSettings, 'multiDayPublishing' | 'delayThresholdMin' | 'maxSeatsPerRequest'>
>;
