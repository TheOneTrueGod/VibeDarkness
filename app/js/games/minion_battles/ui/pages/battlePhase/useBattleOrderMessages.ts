import { useCallback, useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { useWebRtcMesh } from '../../../../../contexts/WebRtcMeshContext';
import {
    MESH_ORDER_REJECT_REASONS,
    type BattleNet,
    type BattleOrderMeshMessage,
    type MeshOrderRejectReason,
    type MeshOrderRow,
} from '../../../game/battlenet';
import type { BattleOrder } from '../../../game/types';

/** WebRTC event type for {@link BattleOrderMeshMessage} (orders sequenced by the host over the mesh). */
export const BATTLE_ORDER_EVENT = 'battle_order';

function isFiniteNumber(v: unknown): v is number {
    return typeof v === 'number' && Number.isFinite(v);
}

function isNonEmptyString(v: unknown): v is string {
    return typeof v === 'string' && v.length > 0;
}

function parseOrder(v: unknown): BattleOrder | null {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
    if (typeof (v as Record<string, unknown>).unitId !== 'string') return null;
    return v as BattleOrder;
}

function parseRow(v: unknown): MeshOrderRow | null {
    if (typeof v !== 'object' || v === null) return null;
    const r = v as Record<string, unknown>;
    const order = parseOrder(r.order);
    if (!order || !isFiniteNumber(r.atTick) || !isNonEmptyString(r.playerId) || !isNonEmptyString(r.idHash)) return null;
    if (typeof r.finalized !== 'boolean') return null;
    return { atTick: r.atTick, playerId: r.playerId, idHash: r.idHash, order, finalized: r.finalized };
}

/** Parses a peer event into a battle-order mesh message, or null when malformed. */
export function parseBattleOrderMeshMessage(event: Record<string, unknown>): BattleOrderMeshMessage | null {
    const { kind, atTick } = event;
    if (!isFiniteNumber(atTick)) return null;
    if (kind === 'battle-order') {
        const { idHash, finalized } = event;
        const order = parseOrder(event.order);
        if (!isNonEmptyString(idHash) || !order || typeof finalized !== 'boolean') return null;
        return { kind, atTick, idHash, order, finalized };
    }
    if (kind === 'battle-order-result') {
        const { idHash, accepted, reason } = event;
        if (!isNonEmptyString(idHash) || typeof accepted !== 'boolean') return null;
        if (reason === undefined) return { kind, idHash, atTick, accepted };
        if (!(MESH_ORDER_REJECT_REASONS as readonly unknown[]).includes(reason)) return null;
        return { kind, idHash, atTick, accepted, reason: reason as MeshOrderRejectReason };
    }
    if (kind === 'battle-batch-closed') {
        const { rows: rowsIn, fingerprintTick, fingerprint } = event;
        if (!Array.isArray(rowsIn) || !isFiniteNumber(fingerprintTick)) return null;
        if (fingerprint !== null && typeof fingerprint !== 'string') return null;
        const rows: MeshOrderRow[] = [];
        for (const rowIn of rowsIn) {
            const row = parseRow(rowIn);
            if (!row) return null;
            rows.push(row);
        }
        return { kind, atTick, rows, fingerprintTick, fingerprint };
    }
    return null;
}

/**
 * Bridges host-sequenced orders over the WebRTC mesh. Returns a stable sender for
 * `createBattleNet({ sendBattleOrderMessage })`; inbound messages go to
 * `netRef.current.handleBattleOrderMessage`. The server rows stay the durable record.
 */
export function useBattleOrderMessages(netRef: RefObject<BattleNet | null>): {
    sendBattleOrderMessage: (message: BattleOrderMeshMessage) => void;
} {
    const { sendTransientEvent, subscribePeerEvent } = useWebRtcMesh();
    const sendRef = useRef(sendTransientEvent);
    sendRef.current = sendTransientEvent;

    useEffect(
        () =>
            subscribePeerEvent(BATTLE_ORDER_EVENT, (fromPlayerId, event) => {
                const message = parseBattleOrderMeshMessage(event);
                if (message) netRef.current?.handleBattleOrderMessage(fromPlayerId, message);
            }),
        [subscribePeerEvent, netRef],
    );

    const sendBattleOrderMessage = useCallback((message: BattleOrderMeshMessage) => {
        sendRef.current({ type: BATTLE_ORDER_EVENT, transient: true, ...message });
    }, []);
    return { sendBattleOrderMessage };
}
