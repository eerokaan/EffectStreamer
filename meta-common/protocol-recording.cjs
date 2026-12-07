const { identifier, validateScope } = require('./protocol-session.cjs');

const RECORDING_TRACKS = Object.freeze(['microphone', 'headphones']);
const manifestFields = new Set([
    'recordingId', 'sessionId', 'participantId', 'attemptId',
    'track', 'filename', 'source', 'contentType', 'byteLength', 'sha256', 'status',
]);

function validateManifest(manifest) {
    validateScope(manifest);
    identifier(manifest.attemptId, 'attemptId');
    identifier(manifest.recordingId, 'recordingId');

    if (Object.keys(manifest).some(key => !manifestFields.has(key))) {
        throw new Error('Unknown recording manifest field');
    }
    if (!RECORDING_TRACKS.includes(manifest.track) || manifest.filename !== manifest.track + '.wav') {
        throw new Error('Invalid recording track or filename');
    }
    if (!['local-file', 'browser-memory'].includes(manifest.source) || manifest.contentType !== 'audio/wav') {
        throw new Error('Invalid recording source or content type');
    }
    if (!Number.isSafeInteger(manifest.byteLength) || manifest.byteLength < 44) {
        throw new Error('Invalid recording byteLength');
    }
    if (typeof manifest.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(manifest.sha256)) {
        throw new Error('Invalid recording sha256');
    }
    if (!['complete', 'interrupted'].includes(manifest.status)) {
        throw new Error('Invalid recording status');
    }
    return manifest;
}

module.exports = { RECORDING_TRACKS, validateManifest };
