package es.ual.carpooling;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

// ¿Tiene esta compilación el google-services.json de Firebase? Sin él, el
// plugin de notificaciones llama a Firebase sin inicializar al registrarse y
// Android cierra la app; con esta comprobación, la app ni lo intenta. El
// plugin de Google Services convierte el JSON en el recurso google_app_id
@CapacitorPlugin(name = "PushSupport")
public class PushSupportPlugin extends Plugin {

    @PluginMethod
    public void isConfigured(PluginCall call) {
        int appId = getContext().getResources().getIdentifier("google_app_id", "string", getContext().getPackageName());
        JSObject result = new JSObject();
        result.put("configured", appId != 0);
        call.resolve(result);
    }
}
