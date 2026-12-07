#!/usr/bin/env bash
set -euo pipefail

checkout=$(cd -L -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd -P)
server_dir="$checkout/est-server"
dist_dir="$server_dir/dist"
source "$checkout/meta-common/build-paths.sh"

target=${TARGET_OS:-linux}
case "$target" in
    linux) destination="$dist_dir/est-server" ;;
    win)   destination="$dist_dir/est-server.exe" ;;
    *)
        echo 'TARGET_OS must be linux or win' >&2
        exit 1
        ;;
esac

if [[ -L "$dist_dir" ]]; then
    echo "Refusing to build through symlink: $dist_dir" >&2
    exit 1
fi
if [[ -e "$destination" || -L "$destination" ]]; then
    echo "Refusing to overwrite $destination; move the existing output before rebuilding" >&2
    exit 1
fi

est_build_prepare "$server_dir"
build_dir=$EST_BUILD_RUN_DIR
mkdir -p -- "$dist_dir"
cd -- "$server_dir"

# Bundle the JavaScript and turn it into a Node single executable application (SEA) blob.
# ncc refreshes V8 caches beside its own scripts, including its loaders.
cp -RL --reflink=auto -- "$server_dir/node_modules/@vercel/ncc" "$build_dir/ncc"
node "$build_dir/ncc/dist/ncc/cli.js" \
    build "$server_dir/src/index.js" -o "$build_dir/bundle"

node - "$build_dir" <<'JS'
const fs = require('node:fs');
const path = require('node:path');
const buildDir = process.argv[2];
const config = {
    main: path.join(buildDir, 'bundle/index.js'),
    output: path.join(buildDir, 'sea.blob'),
    disableExperimentalSEAWarning: true
};
fs.writeFileSync(path.join(buildDir, 'sea.json'), JSON.stringify(config));
JS
node --experimental-sea-config "$build_dir/sea.json"

# Embed the blob in a copy of the target platform's Node executable.
temp_binary=$(mktemp -- "$build_dir/est-server-$target.XXXXXXXX")
trap 'rm -f -- "$temp_binary"' EXIT
if [[ "$target" == linux ]]; then
    cp -- "$(command -v node)" "$temp_binary"
else
    node_version=${NODE_VERSION:-$(node -p 'process.versions.node')}
    curl --fail --location "https://nodejs.org/dist/v$node_version/win-x64/node.exe" -o "$temp_binary"
fi
node "$server_dir/node_modules/postject/dist/cli.js" \
    "$temp_binary" NODE_SEA_BLOB "$build_dir/sea.blob" \
    --sentinel-fuse NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2
chmod 755 "$temp_binary"

# If another build published first, mv -n leaves our temporary file in place.
mv -nT -- "$temp_binary" "$destination"
if [[ -e "$temp_binary" ]]; then
    echo "Refusing to overwrite $destination" >&2
    exit 1
fi
echo "Built $destination"
