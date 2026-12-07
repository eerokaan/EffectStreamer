const PROTOCOL_VERSION = 1;
const ACTIONS = Object.freeze([
    'ready', 'setupComplete', 'setupInvalidated', 'pretest',
    'submitRating', 'nextView', 'stopCondition', 'leave',
    'mediaPrepared', 'mediaStarted', 'mediaStopped', 'mediaFailed',
    'recordingsFinalized', 'signal', 'resume',
]);
const eventNames = [
    'snapshot', 'action', 'mediaCommand', 'mediaResult',
    'signal', 'recordingRequest', 'recordingReceipt',
];
const EVENTS = Object.freeze(Object.fromEntries(
    eventNames.map(name => [name, 'est-event:' + name])
));

function object(value, name) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new Error('Invalid ' + name);
    }
    return value;
}

function identifier(value, name) {
    if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) {
        throw new Error('Invalid ' + name);
    }
    return value;
}

function validateScope(scope, { prePair = false } = {}) {
    object(scope, 'scope');
    identifier(scope.participantId, 'participantId');
    if (prePair && scope.sessionId === null && scope.attemptId === null) {
        return scope;
    }

    identifier(scope.sessionId, 'sessionId');
    if (scope.attemptId !== null) {
        identifier(scope.attemptId, 'attemptId');
    }
    return scope;
}

function validateEnvelope(envelope) {
    validateScope(envelope, { prePair: true });
    if (envelope.version !== PROTOCOL_VERSION) {
        throw new Error('Unsupported protocol version');
    }
    identifier(envelope.requestId, 'requestId');

    if (!ACTIONS.includes(envelope.type)) {
        throw new Error('Unknown action');
    }
    object(envelope.payload, 'payload');
    return envelope;
}

module.exports = { PROTOCOL_VERSION, ACTIONS, EVENTS, object, identifier, validateScope, validateEnvelope };
