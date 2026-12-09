#include "launcher.h"

/* Load by absolute path in dependency order, before opening the application
 * module whose GStreamer imports would otherwise be resolved by the OS. */
int run_bundled_application(const LauncherChar *library_dir, const LauncherChar *module_path, int argc, char **argv) {
    static const LauncherChar *const libraries[] = {
#include "bundled-libraries.inc"
    };
    for (size_t i = 0; i < sizeof(libraries) / sizeof(*libraries); ++i) {
        if (!load_bundled_library(library_dir, libraries[i])) return 1;
    }

    ApplicationMain entry = load_application_entry(module_path);
    if (!entry) return 1;
    return entry(argc, argv);
}
