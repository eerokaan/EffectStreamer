#!/usr/bin/env bash
# meta-test/est-core/build.sh sources this script to build its peer with the same
# compiler, flags, and output lock as the application.
set -euo pipefail

checkout=$(cd -L -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd -P)
root="$checkout/est-core"
runtime_unpack_script="$root/build_scripts/runtime-unpack.sh"
source "$checkout/meta-common/paths-build.sh"
source "$runtime_unpack_script"

target=${TARGET_OS:-linux}
case "$target" in
    linux)
        sdk_name=linux_x86_64
        sdk_lib_subdir=lib/x86_64-linux-gnu
        compiler=${CC:-gcc}
        platform=linux
        extension=''
        module_extension=.so
        runtime_platform=x86_64-linux-gnu
        ;;
    win)
        sdk_name=mingw_x86_64
        sdk_lib_subdir=lib
        compiler=${CC:-x86_64-w64-mingw32-gcc}
        platform=windows
        extension=.exe
        module_extension=.dll
        runtime_platform=x86_64-windows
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

# Publish a compiled launcher and its matching files only after all inputs are
# ready. After the output directory, arguments are pairs: staged path and final path.
publish_outputs() (
    local directory=$1
    shift

    # The bundler takes a shared lock on this same output directory.
    exec 8<"$directory"
    flock -x 8
    local backup_dir
    backup_dir=$(mktemp -d -- "$EST_BUILD_RUN_DIR/previous.XXXXXXXX")
    local -a changed_paths=()

    finish_publication() {
        local status=$?
        local index destination backup
        if (( status != 0 )); then
            # Undo each replacement in reverse order while still holding the lock.
            for ((index = ${#changed_paths[@]} - 1; index >= 0; index--)); do
                destination=${changed_paths[index]}
                backup="$backup_dir/$index"
                if [[ -e $destination ]]; then
                    mv -T -- "$destination" "$backup_dir/rejected-$index"
                fi
                if [[ -e $backup ]]; then
                    mv -T -- "$backup" "$destination"
                fi
            done
        fi
        rm -rf -- "$backup_dir"
    }
    trap finish_publication EXIT

    local staged_path destination backup
    while (( $# > 0 )); do
        staged_path=$1
        destination=$2
        backup="$backup_dir/${#changed_paths[@]}"
        if [[ -d $staged_path && -d $destination ]]; then
            mv -T -- "$destination" "$backup"
        elif [[ -f $destination ]]; then
            cp -p -- "$destination" "$backup"
        elif [[ -e $destination ]]; then
            echo "Unexpected build output: $destination" >&2
            exit 1
        fi
        changed_paths+=("$destination")
        mv -fT -- "$staged_path" "$destination"
        shift 2
    done
)

compile_binary() {
    local destination=$1
    shift
    local output_dir binary_stem module
    local staged="$EST_BUILD_RUN_DIR/compiled"
    output_dir=$(dirname -- "$destination")
    binary_stem=$(basename -- "$destination" "$extension")
    module=$(est_build_path "$output_dir/gst-lib/$binary_stem$module_extension")
    mkdir -p -- "$(dirname -- "$module")"
    "$compiler" -shared -fPIC -I"$EST_BUILD_RUN_DIR" "$@" -o "$staged$module_extension"

    local start_source="$source_dir/platform/$platform-start.c"
    local -a launcher_args=(
        -Wall -Wextra
        -I"$source_dir" -I"$EST_BUILD_RUN_DIR"
        "$source_dir/launcher.c"
        "$source_dir/platform/$platform-loader.c"
    )
    local -a output_pairs=()
    if [[ -d $staged_runtime ]]; then
        output_pairs+=("$staged_runtime" "$runtime")
    fi

    if [[ $target == linux ]]; then
        local loader
        loader=$(est_build_path "$output_dir/gst-lib/est-runtime-loader")
        "$compiler" "${launcher_args[@]}" -ldl -o "$staged.loader"
        "$compiler" -static -Wall -Wextra "$start_source" -o "$staged"
        output_pairs+=("$staged.loader" "$loader")
    else
        "$compiler" "$start_source" "${launcher_args[@]}" -o "$staged$extension"
    fi

    output_pairs+=(
        "$staged$module_extension" "$module"
        "$staged$extension" "$destination"
    )
    publish_outputs "$output_dir" "${output_pairs[@]}"
}

# Pin the GStreamer imports used transitively by the selected plugins.
runtime_libraries "$target" |
    sed -E 's|^(.*)$|FILE_NAME("\1"),|' > "$EST_BUILD_RUN_DIR/bundled-libraries.inc"
runtime_plugins "$target" |
    sed -E 's|^(.*)$|"\1",|' > "$EST_BUILD_RUN_DIR/bundled-plugins.inc"

# Development runs and integration tests use the same release archive as a
# package. Only replace trees we previously unpacked in this build directory.
archive="$checkout/est-gui/build/$target/gst-lib.zip"
selection_inputs=(
    "$runtime_unpack_script"
    "$checkout/meta-common/gstreamer-plugins.txt"
    "$checkout/meta-common/gstreamer-libraries.txt"
)
archive_hash=$(sha256sum < "$archive")
selection_hash=$(cat -- "${selection_inputs[@]}" | sha256sum)
runtime_key="${archive_hash%% *} ${selection_hash%% *}"

runtime=$(est_build_path "$(dirname -- "$output")/gst-lib/$runtime_platform")
staged_runtime="$EST_BUILD_RUN_DIR/gst-lib/$runtime_platform"
marker_name=.effectstreamer-archive.sha256
installed_marker="$runtime/$marker_name"
if [[ -e $runtime && ! -f $installed_marker ]]; then
    echo "Refusing to replace an unmanaged runtime: $runtime" >&2
    exit 1
fi
if [[ ! -f $installed_marker || $(<"$installed_marker") != "$runtime_key" ]]; then
    runtime_unpack "$archive" "$target" "$EST_BUILD_RUN_DIR"
    if [[ -d $sdk/share/licenses ]]; then
        cp -rL -- "$sdk/share/licenses" "$staged_runtime/licenses"
    fi
    echo "$runtime_key" > "$staged_runtime/$marker_name"
fi

gst_flags_text=$(pkg-config --cflags --libs gstreamer-1.0 gstreamer-sdp-1.0 gstreamer-webrtc-1.0)
read -r -a gst_flags <<< "$gst_flags_text"
link_flags=()
if [[ "$target" == linux ]]; then
    # Resolve SDK link dependencies without embedding an SDK runtime path.
    link_flags=("-Wl,-rpath-link,$sdk_lib")
fi

source_dir="$root/src"
cjson_dir="$root/deps/cJSON"
sources=(
    "$source_dir/main.c"
    "$source_dir/transient.c"
    "$source_dir/gstreamer-runtime.c"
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
