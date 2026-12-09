#define _WIN32_WINNT 0x0602
#include <windows.h>
#include <strsafe.h>
#include <stdio.h>
#include <wchar.h>

#include "launcher.h"

bool load_bundled_library(const wchar_t *library_dir, const wchar_t *filename) {
    wchar_t path[32768];
    if (FAILED(StringCchPrintfW(path, ARRAYSIZE(path), L"%ls\\%ls", library_dir, filename))) {
        fwprintf(stderr, L"Bundled library path is too long: %ls\n", filename);
        return false;
    }
    if (!LoadLibraryExW(path, NULL, LOAD_LIBRARY_SEARCH_USER_DIRS | LOAD_LIBRARY_SEARCH_SYSTEM32)) {
        fwprintf(stderr, L"Cannot load bundled GStreamer library %ls (Windows error %lu)\n", path, GetLastError());
        return false;
    }
    return true;
}

ApplicationMain load_application_entry(const wchar_t *module_path) {
    HMODULE application = LoadLibraryExW(module_path, NULL, LOAD_LIBRARY_SEARCH_USER_DIRS | LOAD_LIBRARY_SEARCH_SYSTEM32);
    if (!application) {
        fwprintf(stderr, L"Cannot load bundled application %ls (Windows error %lu)\n", module_path, GetLastError());
        return NULL;
    }
    ApplicationMain entry = (ApplicationMain)(void *)GetProcAddress(application, "est_application_main");
    if (!entry) fwprintf(stderr, L"Missing application entry point in %ls\n", module_path);
    return entry;
}
