import css from '../css/comparison_warning.module.css';
import type { ComparisonMessage } from './comparison_messages';

type ComparisonWarningProps = {
    messages: readonly ComparisonMessage[];
    heading?: string;
};

export default function ComparisonWarning({
    messages,
    heading = 'Some streams or properties could not be compared.'
}: ComparisonWarningProps) {
    if (!messages.length) return null;

    return (
        <div className={css.warning}>
            <p className={css.heading} role="status">
                <span aria-hidden="true">⚠</span> {heading}
            </p>
            {messages.map(({ title, description, items }) => (
                // Separate connections can have the same title but different streams.
                <details key={JSON.stringify([title, items])}>
                    <summary>
                        {title}
                        {items && items.length > 0 && <span className={css.count}> ({items.length})</span>}
                    </summary>
                    <p>{description}</p>
                    {items && items.length > 0 && (
                        <ul>
                            {items.map((item, index) => (
                                <li key={`${index}-${item}`}>{item}</li>
                            ))}
                        </ul>
                    )}
                </details>
            ))}
        </div>
    );
}
