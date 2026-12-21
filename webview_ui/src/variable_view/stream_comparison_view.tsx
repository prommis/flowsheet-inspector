import { useContext, useId, useMemo } from 'react';
import { AppContext } from '../context';
import css from '../css/stream_table.module.css';
import Table, { type TableCellValue } from '../util/table';
import { getSharedStreamData } from './stream_comparison';

type SharedData = ReturnType<typeof getSharedStreamData>;

function getRunLabel(runId: number, label?: string): string {
    return label?.trim() || `Run ${runId}`;
}

function getStreamHeading(streamName: string, runLabel: string): string {
    return `${streamName} (${runLabel})`;
}

function getUnitDisplay(units: readonly (string | null)[]) {
    const first = units[0];
    if (!first || units.some(unit => !unit)) {
        return { label: 'Unavailable', showPerValue: true };
    }
    const sameUnit = units.every(unit => unit === first);
    return { label: sameUnit ? first : 'Varies', showPerValue: !sameUnit };
}

type Reading = SharedData['matchedStreams'][number]['properties'][number]['readings'][number];

function buildComparisonTable(streams: SharedData['matchedStreams']) {
    const headers = ['State variables', 'Units'];
    const groupStarts = new Set<number>();
    const valueCount = streams.reduce((count, stream) => count + stream.streams.length, 0);
    const byProperty = new Map<string, { name: string; readings: (Reading | undefined)[] }>();
    let nextColumn = 0;

    // Each connection gets one column per run, even when the stream was renamed.
    for (const stream of streams) {
        if (nextColumn > 0) groupStarts.add(headers.length);
        const columnByRun = new Map<number, number>();
        for (const { runId, streamName } of stream.streams) {
            headers.push(getStreamHeading(streamName, getRunLabel(runId)));
            columnByRun.set(runId, nextColumn++);
        }

        for (const property of stream.properties) {
            let row = byProperty.get(property.key);
            if (!row) {
                row = {
                    name: property.readings[0].propertyName,
                    readings: Array(valueCount).fill(undefined)
                };
                byProperty.set(property.key, row);
            }
            for (const reading of property.readings) {
                const column = columnByRun.get(reading.runId);
                if (column !== undefined) row.readings[column] = reading;
            }
        }
    }

    // Only share a unit when it applies to the entire row.
    const rows = Array.from(byProperty.values(), ({ name, readings }) => {
        const units = readings.map(reading => reading?.unit?.trim() || null);
        const { label, showPerValue } = getUnitDisplay(units);
        const values = readings.map((reading, i): TableCellValue => {
            if (!reading || !Number.isFinite(reading.value)) return 'Unavailable';
            if (!showPerValue) return reading.value;
            return `${reading.value} ${units[i] ?? '(unit unavailable)'}`;
        });
        return [name, label, ...values];
    });

    return { headers, rows, groupStarts };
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

    const table = buildComparisonTable(matchedStreams);
    const hasUnmatched = unmatchedStreams.length > 0 || matchedStreams.some(stream => stream.unmatchedProperties.length > 0);

    return (
        <div className={css.table_sections}>
            {hasUnmatched && (
                <p className={css.no_data} role="status">
                    Some streams or properties could not be matched across all runs. Only unique matches are shown.
                </p>
            )}
            <section className={css.table_section} aria-labelledby={headingId}>
                <h3 id={headingId} className={css.section_title}>Final Stream Table</h3>
                <Table {...table} />
            </section>
        </div>
    );
}
