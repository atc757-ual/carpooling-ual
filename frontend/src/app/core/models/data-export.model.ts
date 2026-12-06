// «Descargar mis datos» (RGPD, arts. 15 y 20): el JSON de
// POST /api/users/me/data-export/confirm. La app no lo interpreta: lo guarda
// tal cual en un fichero; solo usa la fecha para el nombre
export interface DataExport {
  '@type': 'DataExport';
  formatVersion: number;
  generatedAt: string;
  [section: string]: unknown;
}
