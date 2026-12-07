const {
    PROTOCOL_VERSION,
    ACTIONS,
    EVENTS,
    object,
    identifier,
    validateScope,
    validateEnvelope,
} = require('./protocol-session.cjs');
const { RECORDING_TRACKS, validateManifest } = require('./protocol-recording.cjs');

module.exports = {
    PROTOCOL_VERSION,
    RECORDING_TRACKS,
    ACTIONS,
    EVENTS,
    object,
    identifier,
    validateScope,
    validateEnvelope,
    validateManifest,
};
