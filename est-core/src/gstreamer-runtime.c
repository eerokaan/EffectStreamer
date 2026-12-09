#include "gstreamer-runtime.h"

gboolean effectstreamer_gst_init(GError **error) {
    static const char *const files[] = {
#include "bundled-plugins.inc"
    };
    const char *directory = g_getenv("GST_PLUGIN_PATH_1_0");
    /* Build the in-memory registry from explicit bundle members. A stale
     * registry or an unrelated module next to the plugins cannot add factories. */
    if (!gst_init_check(NULL, NULL, error)) return FALSE;
    for (gsize i = 0; i < G_N_ELEMENTS(files); ++i) {
        g_autofree char *file = g_build_filename(directory, files[i], NULL);
        GstPlugin *plugin = gst_plugin_load_file(file, error);
        if (!plugin) return FALSE;
        gst_object_unref(plugin);
    }
    return TRUE;
}
