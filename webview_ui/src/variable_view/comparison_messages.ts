import type { getSharedStreamData } from './stream_comparison';

type SharedData = ReturnType<typeof getSharedStreamData>;
type RunLabel = (runId: number) => string;

export type ComparisonMessage = {
    title: string;
    description: string;
    items?: string[];
};

const listFormatter = new Intl.ListFormat('en');

function selectionMessage(): ComparisonMessage {
    return {
        title: 'Check the selected runs',
        description: 'Select at least two different runs in History.'
    };
}

function itemsForRun(groups: Map<number, Set<string>>, runId: number): Set<string> {
    let items = groups.get(runId);
    if (!items) {
        items = new Set<string>();
        groups.set(runId, items);
    }
    return items;
}

/** Keep a missing connection distinct from missing port information in a report. */
export function getStreamMessages(
    issues: SharedData['unmatchedStreams'],
    getRunLabel: RunLabel
): ComparisonMessage[] {
    const messages: ComparisonMessage[] = [];
    const missingConnections = new Map<number, Set<string>>();

    for (const issue of issues) {
        const reason = issue.reason;
        switch (reason) {
            case 'too-few-runs':
            case 'duplicate-run':
                return [selectionMessage()];
            case 'missing-table':
                messages.push({
                    title: `${getRunLabel(issue.runId)} (Missing stream table)`,
                    description: 'The saved report has no stream table to compare.'
                });
                break;
            case 'empty-table':
                messages.push({
                    title: `${getRunLabel(issue.runId)} (Empty stream table)`,
                    description: 'The saved stream table contains no streams.'
                });
                break;
            case 'missing-endpoints':
                messages.push({
                    title: `${getRunLabel(issue.runId)} (Missing port information)`,
                    description: 'Inspector needs both source and destination ports to match these streams. The report is missing at least one port for each stream listed.',
                    items: issue.streams
                });
                break;
            case 'missing-connection':
            case 'ambiguous-connection': {
                const items = issue.entries.flatMap(entry =>
                    entry.streams.map(name => `${name} (${getRunLabel(entry.runId)})`)
                );
                if (reason === 'ambiguous-connection') {
                    const labels = issue.entries
                        .filter(entry => entry.streams.length > 1)
                        .map(entry => getRunLabel(entry.runId));
                    messages.push({
                        title: `${listFormatter.format(labels)} (Streams share ports)`,
                        description: 'Multiple streams in the same run share both ports. Inspector cannot tell which streams to pair across runs.',
                        items
                    });
                }
                for (const entry of issue.entries) {
                    if (entry.streams.length) continue;
                    const missing = itemsForRun(missingConnections, entry.runId);
                    for (const item of items) missing.add(item);
                }
                break;
            }
            default:
                reason satisfies never;
        }
    }

    for (const [runId, items] of missingConnections) {
        messages.push({
            title: `${getRunLabel(runId)} (Missing connections)`,
            description: 'Inspector found no connection in this report with the same source and destination ports as the streams listed.',
            items: [...items]
        });
    }
    return messages;
}

/** A property row spans all stream columns. Report each issue only once per run. */
export function getPropertyMessages(
    streams: SharedData['matchedStreams'],
    getRunLabel: RunLabel
): ComparisonMessage[] {
    const messages: ComparisonMessage[] = [];
    const missingStreams = new Map<number, Set<string>>();
    const unknownRows = new Map<number, Set<string>>();
    const missing = new Map<number, Set<string>>();
    const duplicates = new Map<number, Set<string>>();
    const emptyTables = new Set<number>();

    for (const stream of streams) {
        for (const issue of stream.unmatchedProperties) {
            const reason = issue.reason;
            switch (reason) {
                case 'invalid-selection':
                    return [selectionMessage()];
                case 'missing-stream': {
                    const name = stream.streams.find(entry => entry.runId === issue.runId)?.streamName;
                    const items = itemsForRun(missingStreams, issue.runId);
                    if (name) items.add(name);
                    break;
                }
                case 'missing-properties':
                    emptyTables.add(issue.runId);
                    break;
                case 'unknown-property':
                    itemsForRun(unknownRows, issue.runId).add(`Row ${issue.rowIndex + 1}`);
                    break;
                case 'missing-property':
                case 'ambiguous-property': {
                    const groups = reason === 'missing-property' ? missing : duplicates;
                    for (const runId of issue.runIds) {
                        itemsForRun(groups, runId).add(issue.rows[0]?.name ?? issue.key);
                    }
                    break;
                }
                default:
                    reason satisfies never;
            }
        }
    }

    for (const [runId, items] of missingStreams) {
        messages.push({
            title: `${getRunLabel(runId)} (Missing stream columns)`,
            description: 'Inspector could not find the expected stream columns in this report.',
            items: [...items]
        });
    }
    for (const runId of emptyTables) {
        messages.push({
            title: `${getRunLabel(runId)} (No properties)`,
            description: 'The stream table contains no property rows to compare.'
        });
    }
    for (const [runId, items] of unknownRows) {
        messages.push({
            title: `${getRunLabel(runId)} (Unidentified properties)`,
            description: 'Inspector could not identify the property in the listed stream table rows.',
            items: [...items]
        });
    }
    for (const [runId, names] of missing) {
        if (emptyTables.has(runId)) continue;
        messages.push({
            title: `${getRunLabel(runId)} (Missing properties)`,
            description: 'These properties appear in other selected runs but have no matching row in this stream table.',
            items: [...names]
        });
    }
    for (const [runId, names] of duplicates) {
        messages.push({
            title: `${getRunLabel(runId)} (Duplicate properties)`,
            description: 'These property names appear more than once in the stream table. Inspector cannot tell which rows to compare.',
            items: [...names]
        });
    }
    return messages;
}
