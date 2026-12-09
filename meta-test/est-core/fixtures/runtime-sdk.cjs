const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');

function runtimeFixture(root, target = 'linux') {
    const windows = target === 'win';
    const directory = path.join(root, 'archive-' + target);
    const runtime = path.join(directory, 'gst-lib', windows ? 'x86_64-windows' : 'x86_64-linux-gnu');
    const plugins = path.join(runtime, 'lib/gstreamer-1.0');
    fs.mkdirSync(plugins, {recursive: true});
    const extension = windows ? '.dll' : '.so';
    fs.mkdirSync(path.join(runtime, 'bin'), {recursive: true});
    fs.writeFileSync(path.join(runtime, 'bin', 'gst-inspect-1.0' + (windows ? '.exe' : '')), 'inspection tool');
    const names = ['coreelements','app','audiotestsrc','audioconvert','audioresample','audiobuffersplit','adder','volume','rawparse','wavenc','wavparse','webrtc','opus','nice','dtls','srtp','rtp','rtpmanager','udp', windows ? 'wasapi2' : 'alsa'];
    for (const name of names) fs.writeFileSync(path.join(plugins, 'libgst' + name + extension), name);
    fs.writeFileSync(path.join(plugins, 'libestnetsim' + extension), 'netsim');
    const libraries = path.join(runtime, windows ? 'bin' : 'lib');
    fs.mkdirSync(libraries, {recursive: true});
    const gstLibraries = ['gstreamer','gstbase','gstallocators','gstsctp','gstrtp','gsttag','gstapp','gstnet','gstvideo','gstaudio','gstpbutils','gstriff','gstsdp','gstwebrtc','gstwebrtcnice'];
    for (const name of gstLibraries) fs.writeFileSync(path.join(libraries, 'lib' + name + (windows ? '-1.0-0.dll' : '-1.0.so.0')), 'library');
    const executable = path.join(root, windows ? 'input-core.exe' : 'input-core');
    fs.writeFileSync(executable, 'source-built-core');
    return {target, directory, executable};
}

function runtimeCheckout(root, input, files) {
    const checkout = path.join(root, 'checkout');
    const repo = path.resolve(__dirname, '../../..');
    for (const file of [...files, 'meta-common/gstreamer-plugins.txt', 'meta-common/gstreamer-libraries.txt', 'est-core/build_scripts/runtime-unpack.sh']) {
        const destination = path.join(checkout, file);
        fs.mkdirSync(path.dirname(destination), {recursive: true});
        fs.copyFileSync(path.join(repo, file), destination);
    }
    const build = path.join(checkout, 'est-core/build', input.target);
    fs.mkdirSync(build, {recursive: true});
    fs.copyFileSync(input.executable, path.join(build, input.target === 'win' ? 'est-core.exe' : 'est-core'));
    fs.mkdirSync(path.join(build, 'gst-lib'), {recursive: true});
    fs.writeFileSync(path.join(build, 'gst-lib', input.target === 'win' ? 'est-core.dll' : 'est-core.so'), 'application');
    if (input.target === 'linux') fs.writeFileSync(path.join(build, 'gst-lib/est-runtime-loader'), 'loader');
    const resources = path.join(checkout, 'est-gui/build', input.target);
    fs.mkdirSync(resources, {recursive: true});
    const archive = path.join(resources, 'gst-lib.zip');
    execFileSync('zip', ['-qr', archive, 'gst-lib'], {cwd: input.directory});
    return {checkout, archive};
}
module.exports = {runtimeFixture, runtimeCheckout};
