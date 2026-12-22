import { useContext, useId, useMemo } from 'react';
import { AppContext } from '../context';
import css from '../css/stream_table.module.css';
import Table, { type TableCellValue } from '../util/table';
import { getPropertyMessages, getStreamMessages } from './comparison_messages';
import ComparisonWarning from './comparison_warning';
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

export default function StreamComparisonView() {
    const { comparisonResults } = useContext(AppContext);
    const { table, messages, hasMatchedStreams } = useMemo(() => {
        const { matchedStreams, unmatchedStreams } = getSharedStreamData(comparisonResults);
        return {
            table: buildComparisonTable(matchedStreams),
            messages: [
                ...getStreamMessages(unmatchedStreams, getRunLabel),
                ...getPropertyMessages(matchedStreams, getRunLabel)
            ],
            hasMatchedStreams: matchedStreams.length > 0
        };
    }, [comparisonResults]);
    const headingId = useId();

    if (!table.rows.length) {
        const heading = hasMatchedStreams ? 'No matching properties found.' : 'No matching streams found.';
        return <ComparisonWarning messages={messages} heading={heading} />;
    }

    return (
        <div className={css.table_sections}>
            <ComparisonWarning messages={messages} />
            <section className={css.table_section} aria-labelledby={headingId}>
                <h3 id={headingId} className={css.section_title}>Final Stream Table</h3>
                <Table {...table} />
            </section>
        </div>
    );
}
