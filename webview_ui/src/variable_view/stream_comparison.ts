import type { FlowsheetStreamTable } from '../interface/flowsheet_result_interface';
import type { ComparisonReport } from '../interface/interface';

/** Missing or ambiguous labels return null. A missing reading keeps its label and unit. */
export function getStreamProperty(
    table: FlowsheetStreamTable,
    streamName: string,
    propertyName: string
) {
    if (!Array.isArray(table?.columns) ||
        !Array.isArray(table.index) ||
        !Array.isArray(table.data)) {
        return null;
    }

    const columnIndex = table.columns.indexOf(streamName);
    const rowIndex = table.index.indexOf(propertyName);

    if (columnIndex === -1 || rowIndex === -1) {
        return null;
    }

    if (table.columns.lastIndexOf(streamName) !== columnIndex ||
        table.index.lastIndexOf(propertyName) !== rowIndex) {
        return null;
    }

    const value = table.data[rowIndex]?.[columnIndex]?.[0];
    const unit = table.units?.[rowIndex] ?? null;

    return {
        streamName,
        propertyName,
        value: value ?? null,
        unit
    };
}

/** Group one report's streams by directed port pair, keeping all possible matches. */
export function indexStreams(table: FlowsheetStreamTable) {
    const byConnection = new Map<string, string[]>();
    const missingEndpoints: string[] = [];

    for (const streamName of table.columns) {
        const endpoint = table.endpoints?.[streamName];

        if (typeof endpoint?.source !== 'string' || !endpoint.source.trim() ||
            typeof endpoint.destination !== 'string' || !endpoint.destination.trim()) {
            missingEndpoints.push(streamName);
            continue;
        }

        const key = JSON.stringify([
            endpoint.source,
            endpoint.destination
        ]);

        const streams = byConnection.get(key);

        if (streams) {
            streams.push(streamName);
        } else {
            byConnection.set(key, [streamName]);
        }
    }

    return { byConnection, missingEndpoints };
}

type StreamMatch = {
    key: string;
    streams: { runId: number; streamName: string }[];
};

type UnmatchedStream =
    | { reason: 'too-few-runs' | 'duplicate-run' }
    | { reason: 'missing-table' | 'empty-table'; runId: number }
    | { reason: 'missing-endpoints'; runId: number; streams: string[] }
    | {
        reason: 'missing-connection' | 'ambiguous-connection';
        key: string;
        entries: { runId: number; streams: string[] }[];
    };

/** A connection must identify exactly one stream in every selected run. */
export function matchStreams(reports: readonly ComparisonReport[]) {
    const matched: StreamMatch[] = [];
    const unmatched: UnmatchedStream[] = [];
    const result = { matched, unmatched };

    if (reports.length < 2) {
        unmatched.push({ reason: 'too-few-runs' });
        return result;
    }
    if (new Set(reports.map(({ id }) => id)).size !== reports.length) {
        unmatched.push({ reason: 'duplicate-run' });
        return result;
    }

    const connections = new Set<string>();
    const indexes = new Map<number, Map<string, string[]>>();
    for (const { id, report } of reports) {
        const table = report.actions.StreamTable;
        if (!Array.isArray(table?.columns)) {
            unmatched.push({ reason: 'missing-table', runId: id });
            continue;
        }
        if (table.columns.length === 0) {
            unmatched.push({ reason: 'empty-table', runId: id });
            continue;
        }

        const { byConnection, missingEndpoints } = indexStreams(table);
        if (missingEndpoints.length) {
            unmatched.push({ reason: 'missing-endpoints', runId: id, streams: missingEndpoints });
        }
        if (byConnection.size === 0) continue;

        indexes.set(id, byConnection);
        for (const key of byConnection.keys()) connections.add(key);
    }

    // A report with no usable endpoints cannot participate in any match.
    if (indexes.size !== reports.length) return result;

    for (const key of connections) {
        const entries = Array.from(indexes, ([runId, index]) => ({
            runId,
            streams: index.get(key) ?? []
        }));

        if (entries.some(entry => entry.streams.length > 1)) {
            unmatched.push({ reason: 'ambiguous-connection', key, entries });
        } else if (entries.some(entry => entry.streams.length === 0)) {
            unmatched.push({ reason: 'missing-connection', key, entries });
        } else {
            const streams = entries.map(entry => ({
                runId: entry.runId,
                streamName: entry.streams[0]
            }));
            matched.push({ key, streams });
        }
    }

    return result;
}

type PropertyRef = {
    runId: number;
    streamName: string;
    name: string;
    rowIndex: number;
};

type PropertyRow = PropertyRef & { table: FlowsheetStreamTable };

/** Keep the identity rule separate from the labels used to read each report. */
function getPropertyKey(row: PropertyRow): string {
    return row.name;
}

type PropertyMatch = { key: string; rows: PropertyRef[] };
type UnmatchedProperty =
    | { reason: 'invalid-selection' }
    | { reason: 'missing-stream' | 'missing-properties'; runId: number }
    | { reason: 'unknown-property'; runId: number; rowIndex: number }
    | (PropertyMatch & { reason: 'missing-property' | 'ambiguous-property'; runIds: number[] });

/** Match row identities for one connection. Individual readings can still be missing. */
export function matchProperties(
    reports: readonly ComparisonReport[],
    stream: StreamMatch,
    keyFor: (row: PropertyRow) => string | undefined = getPropertyKey
) {
    const matched: PropertyMatch[] = [];
    const unmatched: UnmatchedProperty[] = [];
    const result = { matched, unmatched };
    const names = new Map(stream.streams.map(s => [s.runId, s.streamName]));
    if (reports.length < 2 || new Set(reports.map(r => r.id)).size !== reports.length ||
        names.size !== reports.length || names.size !== stream.streams.length) {
        unmatched.push({ reason: 'invalid-selection' });
        return result;
    }

    const groups = new Map<string, PropertyRef[]>();
    for (const { id: runId, report } of reports) {
        const table = report.actions.StreamTable;
        const streamName = names.get(runId);
        if (!streamName || !Array.isArray(table?.columns) || !table.columns.includes(streamName)) {
            unmatched.push({ reason: 'missing-stream', runId });
            continue;
        }
        if (!Array.isArray(table.index) || !table.index.length) {
            unmatched.push({ reason: 'missing-properties', runId });
            continue;
        }

        table.index.forEach((name, rowIndex) => {
            const row = { runId, streamName, name, rowIndex };
            const key = typeof name === 'string' && name.trim() ? keyFor({ ...row, table }) : undefined;
            if (!key?.trim()) {
                unmatched.push({ reason: 'unknown-property', runId, rowIndex });
                return;
            }
            const rows = groups.get(key);
            if (rows) rows.push(row);
            else groups.set(key, [row]);
        });
    }

    for (const [key, rows] of groups) {
        const seen = new Set<number>();
        const duplicates = new Set<number>();
        for (const { runId } of rows) {
            if (seen.has(runId)) duplicates.add(runId);
            seen.add(runId);
        }
        const missing = reports.filter(r => !seen.has(r.id)).map(r => r.id);
        if (duplicates.size) {
            unmatched.push({ reason: 'ambiguous-property', key, rows, runIds: [...duplicates] });
        }
        if (missing.length) {
            unmatched.push({ reason: 'missing-property', key, rows, runIds: missing });
        }
        if (!duplicates.size && !missing.length) matched.push({ key, rows });
    }
    return result;
}

/** Read each run's value and unit using its original stream and property names. */
export function getMatchedPropertyValues(
    reports: readonly ComparisonReport[],
    property: PropertyMatch
) {
    const tables = new Map(
        reports.map(({ id, report }) => [
            id,
            report.actions.StreamTable
        ])
    );

    return property.rows.map(({ runId, streamName, name }) => {
        const table = tables.get(runId);
        const reading = table
            ? getStreamProperty(table, streamName, name)
            : null;

        return {
            runId,
            streamName,
            propertyName: name,
            value: reading?.value ?? null,
            unit: reading?.unit ?? null
        };
    });
}

/** Collect all matched streams and properties across selected runs. */
export function getSharedStreamData(
    reports: readonly ComparisonReport[]
) {
    const streams = matchStreams(reports);

    const matchedStreams = streams.matched.map(stream => {
        const properties = matchProperties(reports, stream);

        const matchedProperties = properties.matched.map(property => ({
            key: property.key,
            readings: getMatchedPropertyValues(reports, property)
        }));

        return {
            key: stream.key,
            streams: stream.streams,
            properties: matchedProperties,
            unmatchedProperties: properties.unmatched
        };
    });

    return {
        matchedStreams,
        unmatchedStreams: streams.unmatched
    };
}
