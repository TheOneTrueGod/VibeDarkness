import { useCallback, useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { useWebRtcMesh } from '../../../../../contexts/WebRtcMeshContext';
import { PeerLinkTracker } from '../../../game/battlenet/PeerLinkTracker';
import type { RealtimeBattleNet } from '../../../game/realtimenet/RealtimeBattleNet';
import { parseRealtimeMessage } from '../../../game/realtimenet/realtimeMessages';
import { REALTIME_EVENT, type RealtimeMessage } from '../../../game/realtimenet/realtimeNetTypes';

/**
 * Bridges {@link RealtimeBattleNet} over the WebRTC mesh. Returns a stable sender (every message is a broadcast) and a
 * stable {@link PeerLinkTracker} kept in step with the mesh's link state for `peerIds`. Inbound messages go to
 * `netRef.current.handleMessage`, with the mesh's own peer id as the sender.
 *
 * It also asks for the links: a real-time battle has no other way to reach the players, and the app does not always
 * open them by itself.
 */
export function useRealtimeMessages(
    netRef: RefObject<RealtimeBattleNet | null>,
    peerIds: readonly string[],
): { sendRealtimeMessage: (message: RealtimeMessage) => void; peerLinks: PeerLinkTracker } {
    const { sendTransientEvent, subscribePeerEvent, peerConnected, requestPeerLinks } = useWebRtcMesh();
    const sendRef = useRef(sendTransientEvent);
    sendRef.current = sendTransientEvent;
    const peerLinksRef = useRef<PeerLinkTracker | null>(null);
    peerLinksRef.current ??= new PeerLinkTracker();
    const peerLinks = peerLinksRef.current;

    const peerIdsKey = peerIds.join('|');
    useEffect(() => {
        peerLinks.update(peerIdsKey === '' ? [] : peerIdsKey.split('|'), peerConnected);
    }, [peerLinks, peerIdsKey, peerConnected]);
    useEffect(
        () => (peerIdsKey === '' ? undefined : requestPeerLinks(peerIdsKey.split('|'))),
        [peerIdsKey, requestPeerLinks],
    );

    useEffect(
        () =>
            subscribePeerEvent(REALTIME_EVENT, (fromPlayerId, event) => {
                const message = parseRealtimeMessage(event);
                if (message) netRef.current?.handleMessage(fromPlayerId, message);
            }),
        [subscribePeerEvent, netRef],
    );

    const sendRealtimeMessage = useCallback((message: RealtimeMessage) => {
        sendRef.current({ type: REALTIME_EVENT, transient: true, ...message });
    }, []);
    return { sendRealtimeMessage, peerLinks };
}
