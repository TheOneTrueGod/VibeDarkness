import { characterSelectStatus, type CharacterSelectStatusProps } from '../CharacterSelectStatus';
import { useReadyBlockReason } from './PrepActionRow';

/** Just above the Prepare screen's bar: what keeps the player from being ready, or what the party is waiting for. */
export function PrepNotice({ modifiersBlockReason, ready, status }: {
    modifiersBlockReason: string | null;
    ready: boolean;
    status: CharacterSelectStatusProps;
}) {
    const blockReason = useReadyBlockReason(modifiersBlockReason);
    const party = characterSelectStatus(status);
    const notices = [
        ...(blockReason && !ready ? [{ text: blockReason, warns: true }] : []),
        ...(party ? [party] : []),
    ];
    return notices.map(({ text, warns }) => (
        <p
            key={text}
            role="status"
            className={`shrink-0 rounded-full border border-border-custom bg-black/80 px-4 py-1 text-center text-sm ${warns ? 'text-amber-300' : 'text-gray-200'}`}
        >
            {text}
        </p>
    ));
}
