#!/usr/bin/env bash
# meta-test/est-core/build.sh sources this script to build its peer with the same
# compiler, flags, and output lock as the application.
set -euo pipefail

checkout=$(cd -L -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd -P)
root="$checkout/est-core"
source "$checkout/meta-common/paths-build.sh"

target=${TARGET_OS:-linux}
case "$target" in
    linux)
        sdk_name=linux_x86_64
        sdk_lib_subdir=lib/x86_64-linux-gnu
        compiler=${CC:-gcc}
        platform=linux
        extension=''
        ;;
    win)
        sdk_name=mingw_x86_64
        sdk_lib_subdir=lib
        compiler=${CC:-x86_64-w64-mingw32-gcc}
        platform=windows
        extension=.exe
        ;;
    *)
        echo "TARGET_OS must be linux or win" >&2
        exit 1
        ;;
esac

sdk=${SDK:-"$root/gst-sdk/build/dist/$sdk_name"}
if [[ ! -d "$sdk/include/gstreamer-1.0" ]]; then
    echo "GStreamer SDK headers not found at $sdk; set SDK to the matching $target SDK" >&2
    exit 1
fi
sdk=$(cd -- "$sdk" && pwd)
sdk_lib="$sdk/$sdk_lib_subdir"
export PKG_CONFIG_LIBDIR="$sdk_lib/pkgconfig:$sdk/share/pkgconfig${EST_PKG_CONFIG_EXTRA_PATH:+:$EST_PKG_CONFIG_EXTRA_PATH}"
export PKG_CONFIG_PATH="$PKG_CONFIG_LIBDIR"
export PKG_CONFIG_SYSROOT_DIR="$sdk"
export LIBRARY_PATH="$sdk_lib"

est_build_prepare "$root"
default_output="$EST_BUILD_ROOT/$target/est-core$extension"
output=$(est_build_path "${EST_CORE_OUTPUT:-$default_output}")
lock_dir=$(est_build_path "$EST_BUILD_ROOT/locks/$target.lock")
mkdir -p -- "$(dirname -- "$lock_dir")"
if ! mkdir -- "$lock_dir"; then
    echo "Build lock exists: $lock_dir; stop its owner before removing a stale lock" >&2
    exit 1
fi
trap 'rmdir -- "$lock_dir"' EXIT

# Link in scratch, then replace the output. A failed build leaves the old
# executable intact, and replacing it does not modify any other hard links.
compile_binary() {
    local destination=$1
    local staged_binary="$EST_BUILD_RUN_DIR/compiled$extension"
    shift

    mkdir -p -- "$(dirname -- "$destination")"
    "$compiler" "$@" -o "$staged_binary"
    mv -fT -- "$staged_binary" "$destination"
}

gst_flags_text=$(pkg-config --cflags --libs gstreamer-1.0 gstreamer-sdp-1.0 gstreamer-webrtc-1.0)
read -r -a gst_flags <<< "$gst_flags_text"
link_flags=()
if [[ "$target" == linux ]]; then
    # Link against the SDK now; at runtime, look beside the bundled executable.
    link_flags=("-Wl,-rpath-link,$sdk_lib" '-Wl,-rpath,$ORIGIN/gst-lib/x86_64-linux-gnu/lib')
fi

source_dir="$root/src"
cjson_dir="$root/deps/cJSON"
sources=(
    "$source_dir/main.c"
    "$source_dir/transient.c"
    "$source_dir/modes/sender.c"
    "$source_dir/modes/receiver.c"
    "$source_dir/stdin/receiverstdin.c"
    "$source_dir/device/deviceutils.c"
    "$source_dir/platform/$platform.c"
    "$source_dir/control/control.c"
    "$source_dir/lifecycle.c"
    "$source_dir/recording/wav.c"
    "$source_dir/device/discovery.c"
    "$source_dir/device/devicecheck.c"
    "$source_dir/device/webrtc.c"
    "$cjson_dir/cJSON.c"
)

compile_binary "$output" \
    -DGST_USE_UNSTABLE_API -Wall -Wextra \
    -I"$source_dir" -I"$source_dir/stdin" -I"$cjson_dir" \
    "${sources[@]}" "${gst_flags[@]}" "${link_flags[@]}"
echo "Built $output (GStreamer $(pkg-config --modversion gstreamer-1.0))"
