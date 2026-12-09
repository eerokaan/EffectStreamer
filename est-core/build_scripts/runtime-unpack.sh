#!/usr/bin/env bash

runtime_plugins() {
    local target=$1
    local extension=so audio_plugin=alsa
    if [[ $target == win ]]; then
        extension=dll
        audio_plugin=wasapi2
    fi

    local script_dir plugin
    script_dir=$(dirname -- "${BASH_SOURCE[0]}")
    while IFS= read -r plugin; do
        printf 'libgst%s.%s\n' "$plugin" "$extension"
    done < "$script_dir/../../meta-common/gstreamer-plugins.txt"
    printf '%s\n' "libgst$audio_plugin.$extension" "libestnetsim.$extension"
}

# GStreamer import names in dependency order, independent of ZIP contents.
runtime_libraries() {
    local target=$1
    local suffix=-1.0.so.0
    if [[ $target == win ]]; then
        suffix=-1.0-0.dll
    fi

    local script_dir library required_target
    script_dir=$(dirname -- "${BASH_SOURCE[0]}")
    while read -r library required_target; do
        if [[ -z $required_target || $required_target == "$target" ]]; then
            printf 'lib%s%s\n' "$library" "$suffix"
        fi
    done < "$script_dir/../../meta-common/gstreamer-libraries.txt"
}

# Keep the release libraries and selected plugins, without packaging the SDK
# debug symbols, static archives, build tools or unrelated plugin collection.
runtime_unpack() (
    set -euo pipefail
    local archive=$1 target=$2 destination=$3
    local runtime_platform=x86_64-linux-gnu library_subdir=lib executable_extension=''
    if [[ $target == win ]]; then
        runtime_platform=x86_64-windows
        library_subdir=bin
        executable_extension=.exe
    fi

    local archive_root="gst-lib/$runtime_platform"
    local plugin_dir="$archive_root/lib/gstreamer-1.0"
    local -a selected_members=("$archive_root/bin/gst-inspect-1.0$executable_extension")
    local plugin
    while IFS= read -r plugin; do
        selected_members+=("$plugin_dir/$plugin")
    done < <(runtime_plugins "$target")

    # Include shared libraries directly under lib/ or bin/, including versioned .so files.
    local -a shared_libraries
    mapfile -t shared_libraries < <(
        unzip -Z1 "$archive" |
            grep -E "^$archive_root/(lib|bin)/[^/]+\.(so(\.[0-9]+)*|[dD][lL][lL])$"
    )
    unzip -q "$archive" "${selected_members[@]}" "${shared_libraries[@]}" -d "$destination"

    local library_dir="$archive_root/$library_subdir"
    local library
    while IFS= read -r library; do
        if [[ ! -f $destination/$library_dir/$library ]]; then
            echo "Missing bundled GStreamer library: $library_dir/$library" >&2
            return 1
        fi
    done < <(runtime_libraries "$target")
)
