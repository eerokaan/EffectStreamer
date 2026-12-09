#include "transient.h"
#include <glib.h>
int main(int argc, char** argv) {
    (void)argc;
    GError* error=NULL;
    gchar* executable=effectstreamer_executable_path(argv[0], &error);
    if(!executable || !effectstreamer_transient_init(executable,&error)) {g_printerr("%s\n",error?error->message:"transient failure");g_clear_error(&error);g_free(executable);return 1;}
    g_print("{\"tmp\":\"%s\",\"cache\":\"%s\",\"registry\":\"%s\",\"plugins\":\"%s\",\"system\":\"%s\",\"registryDisabled\":\"%s\"}\n",
        g_getenv("TMPDIR"),g_getenv("XDG_CACHE_HOME"),g_getenv("GST_REGISTRY_1_0"),
        g_getenv("GST_PLUGIN_PATH_1_0"),g_getenv("GST_PLUGIN_SYSTEM_PATH_1_0"),g_getenv("GST_REGISTRY_DISABLE"));
    g_free(executable);return 0;
}
