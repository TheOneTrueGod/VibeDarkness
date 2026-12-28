import { characterSelectStatus, type CharacterSelectStatusProps } from '../CharacterSelectStatus';
import { useReadyBlockReason } from './PrepActionRow';

/** One line of `text-sm` in its pill. */
const NOTICE_H_PX = 30;

/**
 * Just above the Prepare screen's bar: what keeps the player from being ready, and what the party is waiting for.
 * Always one line tall, also with nothing to say, so the panel over it stays where it is as notices come and go.
 */
export function PrepNotice({ modifiersBlockReason, ready, status }: {
    modifiersBlockReason: string | null;
    ready: boolean;
    status: CharacterSelectStatusProps;
}) {
    const blockReason = useReadyBlockReason(modifiersBlockReason);
    const party = characterSelectStatus(status);
    // The player's own comes first and in full; the party's gives way when there is no room for both.
    const notices = [
        ...(blockReason && !ready ? [{ text: blockReason, warns: true, className: 'shrink-0' }] : []),
        ...(party ? [{ ...party, className: 'min-w-0' }] : []),
    ];
    return (
        <div role="status" className="flex max-w-full shrink-0 items-center justify-center gap-2" style={{ height: NOTICE_H_PX }}>
            {notices.map(({ text, warns, className }) => (
                <p
                    key={text}
                    title={text}
                    className={`truncate rounded-full border border-border-custom bg-black/80 px-4 py-1 text-sm ${className} ${warns ? 'text-amber-300' : 'text-gray-200'}`}
                >
                    {text}
                </p>
            ))}
        </div>
    );
}
