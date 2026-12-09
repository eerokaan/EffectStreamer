#!/usr/bin/env bash
# Source the application build to share its SDK setup and retain its output lock
# until the integration peer has finished compiling.
source "$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)/est-core/build_scripts/build.sh"

fixtures="$root/../meta-test/est-core/fixtures"
fixtures=$(cd -- "$fixtures" && pwd)
peer=$(est_build_path "$(dirname -- "$output")/webrtc-peer$extension")
compile_binary "$peer" -DGST_USE_UNSTABLE_API -Wall -Wextra -I"$source_dir" -I"$source_dir/stdin" -I"$cjson_dir" \
    "$fixtures/webrtc-peer.c" "$source_dir/transient.c" "$source_dir/gstreamer-runtime.c" "$source_dir/control/control.c" "$source_dir/platform/$platform.c" \
    "$source_dir/stdin/receiverstdin.c" "$cjson_dir/cJSON.c" "$fixtures/peer-support.c" \
    "${gst_flags[@]}" "${link_flags[@]}"
