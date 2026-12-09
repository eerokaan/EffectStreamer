#ifndef EST_CORE_LAUNCHER_H
#define EST_CORE_LAUNCHER_H

#include <stdbool.h>
#include <stddef.h>

#ifdef _WIN32
typedef wchar_t LauncherChar;
#define FILE_NAME(name) L##name
#else
typedef char LauncherChar;
#define FILE_NAME(name) name
#endif

typedef int (*ApplicationMain)(int argc, char **argv);

int run_bundled_application(const LauncherChar *library_dir, const LauncherChar *module_path, int argc, char **argv);

/* The native loader keeps successful loads resident for the application's lifetime. */
bool load_bundled_library(const LauncherChar *library_dir, const LauncherChar *filename);
ApplicationMain load_application_entry(const LauncherChar *module_path);

#endif
