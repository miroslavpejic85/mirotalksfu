'use strict';

function isConfiguredPresenter(authenticatedUsername, presenterList) {
    return (
        typeof authenticatedUsername === 'string' &&
        authenticatedUsername.length > 0 &&
        Array.isArray(presenterList) &&
        presenterList.includes(authenticatedUsername)
    );
}

// OIDC identities usable in presenters.list: the verified email (case-insensitive) or the stable `sub`.
// The wildcard '*' matches any authenticated OIDC user (OIDC only, never host logins or display names).
function isOidcConfiguredPresenter(oidcUser, presenterList) {
    if (!oidcUser || !Array.isArray(presenterList) || presenterList.length === 0) return false;

    const { email, email_verified: emailVerified, sub } = oidcUser;
    const lowerList = presenterList.map((entry) => String(entry).toLowerCase());
    const hasSub = typeof sub === 'string' && sub.length > 0;

    if (hasSub && presenterList.includes('*')) return true;

    if (hasSub && presenterList.includes(sub)) return true;

    return (
        typeof email === 'string' &&
        email.length > 0 &&
        emailVerified !== false &&
        emailVerified !== 'false' &&
        lowerList.includes(email.toLowerCase())
    );
}

// Who can be presenter without being in presenters.list (first to join, or fallback when the host leaves):
// where a login is configured only logged-in peers, never guests. Both values are server-owned, set on join:
// authUser once the token and the room permission are verified, isOidcUser from the OIDC session.
function canBePresenter({ authUser, isOidcUser }, hostCfg, isOidcEnabled) {
    if (hostCfg.protected || hostCfg.user_auth) return Boolean(authUser);
    if (isOidcEnabled) return Boolean(authUser || isOidcUser);
    return true;
}

function assignFallbackPresenter(roomId, room, presenters, hostCfg, isOidcEnabled) {
    if (!hostCfg?.presenters?.join_first || !room || roomId.includes('_breakout_') || room.getPeersCount() === 0)
        return null;

    if (!(roomId in presenters)) presenters[roomId] = Object.create(null);
    if (Object.keys(presenters[roomId]).length > 0) return null;

    const peer = [...room.getPeers().values()].find(
        (candidate) =>
            !candidate.peer_lobby && !candidate.isMediaOnly && canBePresenter(candidate, hostCfg, isOidcEnabled)
    );
    if (!peer) return null;

    presenters[roomId][peer.id] = {
        peer_ip: peer.peer_info?.peer_ip || '',
        peer_name: peer.peer_name,
        peer_uuid: peer.peer_uuid,
        is_presenter: true,
    };

    peer.updatePeerInfo({ type: 'presenter', status: true });
    room.sendToAll('setPresenterRole', {
        peer_id: peer.id,
        peer_name: peer.peer_name,
        is_presenter: true,
        from_peer_name: 'Room',
    });

    return peer;
}

module.exports = { assignFallbackPresenter, canBePresenter, isConfiguredPresenter, isOidcConfiguredPresenter };
