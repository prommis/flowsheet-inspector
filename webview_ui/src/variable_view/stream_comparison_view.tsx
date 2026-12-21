import { useContext, useId, useMemo } from 'react';
import { AppContext } from '../context';
import css from '../css/stream_table.module.css';
import Table, { type TableCellValue } from '../util/table';
import { getSharedStreamData } from './stream_comparison';

type SharedData = ReturnType<typeof getSharedStreamData>;

function buildRunTable(runId: number, streams: SharedData['matchedStreams']) {
    const headers = ['State variables', 'Units'];
    const rows = new Map<string, TableCellValue[]>();

    // Use the shared connection order, but keep this run's own stream names and units.
    for (const stream of streams) {
        const column = headers.length;
        const entry = stream.streams.find(s => s.runId === runId);
        headers.push(entry?.streamName ?? 'Unavailable');

        for (const property of stream.properties) {
            const reading = property.readings.find(r => r.runId === runId);
            if (!reading) continue;

            let row = rows.get(property.key);
            if (!row) {
                row = [reading.propertyName, reading.unit ?? 'Unavailable', ...Array(streams.length).fill('Unavailable')];
                rows.set(property.key, row);
            }
            if (Number.isFinite(reading.value)) row[column] = reading.value;
        }
    }

    return { runId, headers, rows: Array.from(rows.values()) };
}

function explainMissingMatch(issues: SharedData['unmatchedStreams']): string {
    for (const issue of issues) {
        switch (issue.reason) {
            case 'too-few-runs':
            case 'duplicate-run':
                return 'Select at least two different runs in History.';
            case 'missing-table':
            case 'empty-table':
                return `Run ${issue.runId} has no stream table data.`;
            case 'missing-endpoints':
                return `No streams matched. Run ${issue.runId} is missing source or destination ports for one or more streams.`;
            case 'ambiguous-connection':
                return 'No unique match was found. Multiple streams share the same source and destination ports.';
        }
    }
    return 'No stream connects the same source and destination ports in every selected run.';
}

export default function StreamComparisonView() {
    const { comparisonResults } = useContext(AppContext);
    const { matchedStreams, unmatchedStreams } = useMemo(
        () => getSharedStreamData(comparisonResults),
        [comparisonResults]
    );
    const headingId = useId();

    if (!matchedStreams.length) {
        return <p className={css.no_data} role="status">{explainMissingMatch(unmatchedStreams)}</p>;
    }
    if (!matchedStreams.some(stream => stream.properties.length)) {
        return <p className={css.no_data} role="status">The matched streams have no property that appears exactly once in every run.</p>;
    }

    const tables = comparisonResults.map(({ id }) => buildRunTable(id, matchedStreams));
    const hasUnmatched = unmatchedStreams.length > 0 || matchedStreams.some(stream => stream.unmatchedProperties.length > 0);

    return (
        <div className={css.table_sections}>
            {hasUnmatched && (
                <p className={css.no_data} role="status">
                    Some streams or properties could not be matched across all runs. Only unique matches are shown.
                </p>
            )}
            {tables.map(({ runId, headers, rows }) => (
                <section
                    key={runId}
                    className={css.table_section}
                    aria-labelledby={`${headingId}-${runId}`}
                >
                    <h3 id={`${headingId}-${runId}`} className={css.section_title}>Run {runId}</h3>
                    <Table headers={headers} rows={rows} />
                </section>
            ))}
        </div>
    );
}
