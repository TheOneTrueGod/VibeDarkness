import { useCallback, useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { useWebRtcMesh } from '../../../../../contexts/WebRtcMeshContext';
import type { AdminCommandMessage, BattleNet } from '../../../game/battlenet';
import {
    ADMIN_COMMAND_ID_PATTERN,
    adminCommandOf,
    buildAdminCommandOrder,
} from '../../../game/admin/adminCommandTypes';

/** WebRTC event type for {@link AdminCommandMessage} (admin command requests and host results). */
export const ADMIN_COMMAND_EVENT = 'admin_command';

/**
 * Parses a peer event into an admin command message, or null when malformed. A request's command is validated and
 * normalized through `adminCommandOf` (the same path the engine uses). The issuer is the mesh sender, not part of the
 * event, so a placeholder issuer is used only for validation.
 */
export function parseAdminCommandMessage(event: Record<string, unknown>): AdminCommandMessage | null {
    const { kind, commandId } = event;
    if (typeof commandId !== 'string' || !ADMIN_COMMAND_ID_PATTERN.test(commandId)) return null;
    if (kind === 'admin-command-request') {
        const payload = adminCommandOf(
            buildAdminCommandOrder({
                commandId,
                issuerPlayerId: 'mesh',
                command: event.command as never,
            }),
        );
        if (!payload) return null;
        return { kind, commandId, command: payload.command };
    }
    if (kind === 'admin-command-result') {
        const { accepted, atTick, reason } = event;
        if (typeof accepted !== 'boolean') return null;
        if (atTick !== null && (typeof atTick !== 'number' || !Number.isFinite(atTick))) return null;
        const message: AdminCommandMessage = { kind, commandId, accepted, atTick };
        if (typeof reason === 'string') message.reason = reason;
        return message;
    }
    return null;
}

/**
 * Bridges admin command hints over the WebRTC mesh. Returns a stable sender for
 * `createBattleNet({ sendAdminCommandMessage })`; inbound messages go to
 * `netRef.current.handleAdminCommandMessage`. Hints only (see `AdminCommandController`).
 */
export function useAdminCommandMessages(netRef: RefObject<BattleNet | null>): {
    sendAdminCommandMessage: (message: AdminCommandMessage) => void;
} {
    const { sendTransientEvent, subscribePeerEvent } = useWebRtcMesh();
    const sendRef = useRef(sendTransientEvent);
    sendRef.current = sendTransientEvent;

    useEffect(
        () =>
            subscribePeerEvent(ADMIN_COMMAND_EVENT, (fromPlayerId, event) => {
                const message = parseAdminCommandMessage(event);
                if (message) netRef.current?.handleAdminCommandMessage(fromPlayerId, message);
            }),
        [subscribePeerEvent, netRef],
    );

    const sendAdminCommandMessage = useCallback((message: AdminCommandMessage) => {
        sendRef.current({ type: ADMIN_COMMAND_EVENT, transient: true, ...message });
    }, []);
    return { sendAdminCommandMessage };
}
