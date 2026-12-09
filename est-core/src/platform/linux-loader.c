#define _GNU_SOURCE
#include <dlfcn.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "launcher.h"

bool load_bundled_library(const char *library_dir, const char *filename) {
    char *path;
    if (asprintf(&path, "%s/%s", library_dir, filename) < 0) {
        perror("Bundled library path");
        return false;
    }
    void *library = dlopen(path, RTLD_NOW | RTLD_GLOBAL);
    if (!library) fprintf(stderr, "Cannot load bundled GStreamer library %s: %s\n", path, dlerror());
    free(path);
    return library != NULL;
}

ApplicationMain load_application_entry(const char *module_path) {
    void *application = dlopen(module_path, RTLD_NOW | RTLD_GLOBAL);
    if (!application) {
        fprintf(stderr, "Cannot load bundled application %s: %s\n", module_path, dlerror());
        return NULL;
    }
    ApplicationMain entry = (ApplicationMain)dlsym(application, "est_application_main");
    if (!entry) fprintf(stderr, "Missing application entry point in %s\n", module_path);
    return entry;
}

int main(int argc, char **argv) {
    /* /proc identifies this private loader; linux-start preserves the public
     * executable's name in argv[0] so the core and test peer can share it. */
    char *directory = realpath("/proc/self/exe", NULL);
    if (!directory) {
        perror("/proc/self/exe");
        return 1;
    }
    *strrchr(directory, '/') = '\0';
    const char *slash = strrchr(argv[0], '/');
    const char *name = slash ? slash + 1 : argv[0];
    char *library_dir;
    char *module_path;
    if (asprintf(&library_dir, "%s/x86_64-linux-gnu/lib", directory) < 0 ||
        asprintf(&module_path, "%s/%s.so", directory, name) < 0) {
        perror("Bundled runtime path");
        return 1;
    }
    free(directory);
    int status = run_bundled_application(library_dir, module_path, argc, argv);
    free(module_path);
    free(library_dir);
    return status;
}
