#define _WIN32_WINNT 0x0602
#include <windows.h>
#include <strsafe.h>
#include <stdio.h>
#include <wchar.h>

#include "launcher.h"

int main(int argc, char **argv) {
    wchar_t executable[32768], library_dir[32768], module_path[32768];
    DWORD length = GetModuleFileNameW(NULL, executable, ARRAYSIZE(executable));
    if (!length || length >= ARRAYSIZE(executable)) {
        fprintf(stderr, "Cannot resolve the executable path (Windows error %lu)\n", GetLastError());
        return 1;
    }
    wchar_t *slash = wcsrchr(executable, L'\\');
    if (!slash) return 1;
    *slash = L'\0';
    wchar_t *name = slash + 1;
    wchar_t *extension = wcsrchr(name, L'.');
    if (extension) *extension = L'\0';

    if (FAILED(StringCchPrintfW(library_dir, ARRAYSIZE(library_dir), L"%ls\\gst-lib\\x86_64-windows\\bin", executable)) ||
        FAILED(StringCchPrintfW(module_path, ARRAYSIZE(module_path), L"%ls\\gst-lib\\%ls.dll", executable, name))) {
        fprintf(stderr, "Bundled runtime path is too long\n");
        return 1;
    }
    if (!SetDefaultDllDirectories(LOAD_LIBRARY_SEARCH_USER_DIRS | LOAD_LIBRARY_SEARCH_SYSTEM32) ||
        !AddDllDirectory(library_dir)) {
        fprintf(stderr, "Cannot configure bundled DLL search (Windows error %lu)\n", GetLastError());
        return 1;
    }
    return run_bundled_application(library_dir, module_path, argc, argv);
}
