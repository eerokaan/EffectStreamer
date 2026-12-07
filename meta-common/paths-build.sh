#!/usr/bin/env bash
# Bash builders share the checkout with other developers. Only the per-build
# scratch directory is private; the component and build directories can be shared.
est_build_path() {
    local absolute current
    absolute=$(realpath -ms -- "$1") || return

    if [[ $absolute != "$EST_BUILD_ROOT"/* ]]; then
        echo "Build output must be inside $EST_BUILD_ROOT: $1" >&2
        return 1
    fi

    current=$absolute

    while [[ $current != "${EST_BUILD_ROOT%/*}" ]]; do
        if [[ -L $current ]]; then
            echo "Refusing to build through symlink: $current" >&2
            return 1
        fi
        current=${current%/*}
    done

    printf '%s\n' "$absolute"
}

est_build_prepare() {
    local component=$1 runs

    if [[ -L $component ]]; then
        echo "Refusing to build through symlink: $component" >&2
        return 1
    fi

    EST_BUILD_ROOT="$component/build"
    runs=$(est_build_path "$EST_BUILD_ROOT/runs") || return
    mkdir -p -- "$runs" || return

    EST_BUILD_RUN_DIR=$(mktemp -d -- "$runs/run-XXXXXXXX") || return
    TMPDIR="$EST_BUILD_RUN_DIR/tmp"
    TMP=$TMPDIR
    TEMP=$TMPDIR
    XDG_CACHE_HOME="$EST_BUILD_RUN_DIR/cache"
    NODE_COMPILE_CACHE="$XDG_CACHE_HOME/node"

    mkdir -p -- "$TMPDIR" "$NODE_COMPILE_CACHE" || return
    export TMPDIR TMP TEMP XDG_CACHE_HOME NODE_COMPILE_CACHE
}
