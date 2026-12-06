import { Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

// Mensaje del plugin Share cuando el usuario cierra el menú sin elegir nada:
// no es un error, el fichero sigue en la caché y puede volver a pulsar
const SHARE_CANCELED_MESSAGE = 'Share canceled';

export interface TextFile {
  fileName: string;
  content: string;
  mimeType: string;
  // Título del menú de compartir de Android
  shareTitle: string;
}

// Guardar un fichero de texto que se genera en la app (p. ej. «Descargar mis
// datos»). En la web y la PWA, la descarga del navegador con un enlace
// temporal. En la app Android el WebView no descarga: se escribe en la caché
// (que el FileProvider de file_paths.xml ya expone) y se abre el menú de
// compartir para guardarlo en Archivos, Drive o mandarlo. Como servicio, se
// sustituye fácilmente en los tests
@Injectable({ providedIn: 'root' })
export class FileSavePlugin {
  async save(file: TextFile): Promise<void> {
    if (Capacitor.isNativePlatform()) {
      await this.shareFromCache(file);
      return;
    }
    this.download(file);
  }

  private download(file: TextFile): void {
    const url = URL.createObjectURL(new Blob([file.content], { type: file.mimeType }));
    const link = document.createElement('a');
    link.href = url;
    link.download = file.fileName;
    link.click();
    URL.revokeObjectURL(url);
  }

  private async shareFromCache(file: TextFile): Promise<void> {
    const uri = await this.writeToCache(file);
    try {
      await this.openShareSheet(file.shareTitle, uri);
    } catch (error) {
      if (!(error instanceof Error && error.message === SHARE_CANCELED_MESSAGE)) {
        throw error;
      }
    }
  }

  // Las dos llamadas a los plugins nativos, aparte para sustituirlas en los
  // tests (los plugins de Capacitor son un Proxy y no se pueden espiar)
  async writeToCache(file: TextFile): Promise<string> {
    const { uri } = await Filesystem.writeFile({
      path: file.fileName,
      data: file.content,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
    return uri;
  }

  async openShareSheet(title: string, uri: string): Promise<void> {
    await Share.share({ title, files: [uri] });
  }
}
