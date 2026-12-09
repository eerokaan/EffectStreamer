/* A static first stage: even LD_PRELOAD is ignored until we have selected
 * the bundled libraries. exec preserves the managed core's PID and stdio. */
#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

int main(int argc, char **argv) {
    (void)argc;
    char *exe = realpath("/proc/self/exe", NULL);
    if (!exe) { perror("/proc/self/exe"); return 1; }
    argv[0] = strdup(exe);
    if (!argv[0]) return 1;
    *strrchr(exe, '/') = '\0';
    char *loader;
    if (asprintf(&loader, "%s/gst-lib/est-runtime-loader", exe) < 0) return 1;
    unsetenv("LD_PRELOAD");
    unsetenv("LD_AUDIT");
    /* glibc expands ORIGIN after splitting the search list, so an install
     * directory containing a space or colon still identifies a single path. */
    if (!setenv("LD_LIBRARY_PATH", "$ORIGIN/x86_64-linux-gnu/lib", 1)) execv(loader, argv);
    perror(loader);
    return 1;
}
