#!/usr/bin/env bash

# With no argument, replace est-gui/build/runtime. The desktop packager passes
# a fresh destination instead. The platform ZIP contains the runtime and NetSim.
runtime_bundle() (
    set -euo pipefail

    if (( $# > 1 )); then
        echo 'Usage: runtime-bundle.sh [new package directory]' >&2
        exit 1
    fi
    checkout=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd -P)
    source "$checkout/est-core/build_scripts/runtime-unpack.sh"

    default_destination="$checkout/est-gui/build/runtime"
    destination=${1:-"$default_destination"}
    target=${TARGET_OS:-linux}

    case "$target" in
        linux)
            runtime_platform=x86_64-linux-gnu
            library_extension=.so
            executable_extension=''
            ;;
        win)
            runtime_platform=x86_64-windows
            library_extension=.dll
            executable_extension=.exe
            ;;
        *)
            echo 'TARGET_OS must be linux or win' >&2
            exit 1
            ;;
    esac
    archive="$checkout/est-gui/build/$target/gst-lib.zip"
    if [[ ! -f $archive ]]; then
        echo "Missing GStreamer runtime archive: $archive" >&2
        exit 1
    fi

    # Assemble beside the destination so the completed bundle can be renamed into place.
    bundle_parent=$(dirname -- "$destination")
    if [[ $destination == "$default_destination" && $(realpath -m -- "$bundle_parent") != "$bundle_parent" ]]; then
        echo "Refusing to bundle through a symlink: $bundle_parent" >&2
        exit 1
    fi
    mkdir -p -m 700 -- "$bundle_parent"
    staging_dir=$(mktemp -d -- "$bundle_parent/.est-bundle.XXXXXXXX")
    new_bundle="$staging_dir/new"
    previous_bundle="$staging_dir/previous"

    clean_up_staging_dir() {
        # If publication failed after moving the old bundle, put it back first.
        if [[ -d $previous_bundle && ! -e $destination && ! -L $destination ]]; then
            mv -T -- "$previous_bundle" "$destination" || return 1
        fi
        # Copied SDK licenses can be read-only. Make the staged directories removable.
        find "$staging_dir" -xdev -type d \
            \( ! -readable -o ! -writable -o ! -executable \) \
            -exec chmod u+rwx -- {} \;
        rm -rf --one-file-system -- "$staging_dir"
    }
    trap clean_up_staging_dir EXIT
    mkdir -m 700 -- "$new_bundle"

    core_name="est-core$executable_extension"
    core_binary=${EST_CORE_OUTPUT:-"$checkout/est-core/build/$target/$core_name"}
    core_build_dir=$(dirname -- "$core_binary")
    core_stem=$(basename -- "$core_binary" "$executable_extension")
    build_lib_dir="$core_build_dir/gst-lib"
    bundle_lib_dir="$new_bundle/gst-lib"
    bundled_core="$new_bundle/$core_name"
    bundled_module="$bundle_lib_dir/est-core$library_extension"
    bundled_loader="$bundle_lib_dir/est-runtime-loader"
    runtime_dir="$bundle_lib_dir/$runtime_platform"
    netsim_plugin="$runtime_dir/lib/gstreamer-1.0/libestnetsim$library_extension"

    runtime_unpack "$archive" "$target" "$new_bundle"

    # Copy one complete build while the publisher's directory lock is held.
    (
        exec 8<"$core_build_dir"
        flock -s 8
        cp -L -- "$core_binary" "$bundled_core"
        cp -L -- "$build_lib_dir/$core_stem$library_extension" "$bundled_module"
        if [[ $target == linux ]]; then
            cp -pL -- "$build_lib_dir/est-runtime-loader" "$bundled_loader"
            chmod 755 -- "$bundled_loader"
        fi
        build_licenses="$build_lib_dir/$runtime_platform/licenses"
        if [[ -d $build_licenses ]]; then
            cp -rL -- "$build_licenses" "$runtime_dir/licenses"
        fi
    )
    chmod 755 -- "$bundled_core"

    file_digest() {
        sha256sum < "$1" | cut -d ' ' -f 1
    }

    core_hash=$(file_digest "$bundled_core")
    module_hash=$(file_digest "$bundled_module")
    plugin_hash=$(file_digest "$netsim_plugin")
    loader_entry=''
    if [[ $target == linux ]]; then
        loader_hash=$(file_digest "$bundled_loader")
        loader_entry="  \"coreLoaderSha256\": \"$loader_hash\","
    fi
    cat > "$new_bundle/build-inputs.json" <<JSON
{
  "target": "$target",
  "coreSha256": "$core_hash",
  "coreModuleSha256": "$module_hash",
$loader_entry
  "netsimSha256": "$plugin_hash"
}
JSON

    # Readers lock the parent because the runtime directory itself is replaced.
    if [[ $destination == "$default_destination" ]]; then
        exec 9<"$bundle_parent"
        flock -x 9
        if [[ -L $destination || ( -e $destination && ! -d $destination ) ]]; then
            echo "Expected a bundle directory: $destination" >&2
            exit 1
        fi
        if [[ -d $destination ]]; then
            mv -T -- "$destination" "$previous_bundle"
        fi
    fi
    # For an explicit packaging destination, mv -T refuses a nonempty directory.
    mv -T -- "$new_bundle" "$destination"
    printf 'Bundled %s runtime: %s\n' "$target" "$destination"
)

if [[ ${BASH_SOURCE[0]} == "$0" ]]; then
    runtime_bundle "$@"
fi
