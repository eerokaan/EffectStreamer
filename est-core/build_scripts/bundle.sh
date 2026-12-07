#!/usr/bin/env bash

# With no argument, replace est-gui/build/runtime. The desktop packager passes
# a fresh destination instead. SDK and EST_NETSIM_PLUGIN must match TARGET_OS.
bundle_runtime() (
    set -euo pipefail
    # An SDK may have no files matching an optional library pattern.
    shopt -s nullglob

    if (( $# > 1 )); then
        echo 'Usage: bundle.sh [new package directory]' >&2
        exit 1
    fi
    checkout=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd -P)
    default_destination="$checkout/est-gui/build/runtime"
    destination=${1:-"$default_destination"}
    target=${TARGET_OS:-linux}

    case "$target" in
        linux)
            runtime_platform=x86_64-linux-gnu
            sdk_lib_subdir="lib/$runtime_platform"
            plugin_extension=.so
            exe_extension=''
            audio_plugin=alsa
            ;;
        win)
            runtime_platform=x86_64-windows
            sdk_lib_subdir=lib
            plugin_extension=.dll
            exe_extension=.exe
            audio_plugin=wasapi2
            ;;
        *)
            echo 'TARGET_OS must be linux or win' >&2
            exit 1
            ;;
    esac
    if [[ -z ${SDK:-} || -z ${EST_NETSIM_PLUGIN:-} ]]; then
        echo 'SDK and EST_NETSIM_PLUGIN inputs are required' >&2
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

    cleanup() {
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
    trap cleanup EXIT
    mkdir -m 700 -- "$new_bundle"

    core_name="est-core$exe_extension"
    core_binary=${EST_CORE_OUTPUT:-"$checkout/est-core/build/$target/$core_name"}
    scanner_path="libexec/gstreamer-1.0/gst-plugin-scanner$exe_extension"
    sdk_lib="$SDK/$sdk_lib_subdir"
    runtime_dir="$new_bundle/gst-lib/$runtime_platform"
    plugin_dir="$runtime_dir/lib/gstreamer-1.0"
    netsim_name="libestnetsim$plugin_extension"

    mkdir -p -- "$plugin_dir" "$runtime_dir/$(dirname -- "$scanner_path")"
    cp -L -- "$core_binary" "$new_bundle/$core_name"
    cp -L -- "$SDK/$scanner_path" "$runtime_dir/$scanner_path"
    chmod 755 -- "$new_bundle/$core_name" "$runtime_dir/$scanner_path"

    # Copy the files behind SDK symlinks so the bundle runs without the SDK.
    for library in "$sdk_lib"/*.so*; do
        if [[ ${library##*/} =~ \.so(\.[0-9]+)*$ ]]; then
            cp -L -- "$library" "$runtime_dir/lib/"
        fi
    done
    if [[ $target == win ]]; then
        mkdir -- "$runtime_dir/bin"
        if [[ ! -d $SDK/bin ]]; then
            echo "Missing SDK directory: $SDK/bin" >&2
            exit 1
        fi
        for library in "$sdk_lib"/*.[dD][lL][lL]; do
            cp -L -- "$library" "$runtime_dir/lib/"
        done
        for library in "$SDK"/bin/*.[dD][lL][lL]; do
            cp -L -- "$library" "$runtime_dir/bin/"
        done
    fi

    required_plugins=(
        coreelements app
        audioconvert audioresample audiobuffersplit adder volume
        rawparse wavenc wavparse
        webrtc opus nice dtls srtp rtp rtpmanager udp
        "$audio_plugin"
    )
    for plugin in "${required_plugins[@]}"; do
        cp -L -- "$sdk_lib/gstreamer-1.0/libgst$plugin$plugin_extension" "$plugin_dir/"
    done
    cp -L -- "$EST_NETSIM_PLUGIN" "$plugin_dir/$netsim_name"
    if [[ -d $SDK/share/licenses ]]; then
        cp -rL -- "$SDK/share/licenses" "$runtime_dir/licenses"
    fi

    # sha256sum prints the digest followed by the input name; record only the digest.
    core_hash=$(sha256sum < "$new_bundle/$core_name")
    plugin_hash=$(sha256sum < "$plugin_dir/$netsim_name")
    cat > "$new_bundle/build-inputs.json" <<JSON
{
  "target": "$target",
  "coreSha256": "${core_hash%% *}",
  "netsimSha256": "${plugin_hash%% *}"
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
    bundle_runtime "$@"
fi
