import * as vscode from 'vscode';
// define a set to store all active webviews
const activateWebviews = new Map<string, vscode.WebviewPanel | vscode.WebviewView>();

type ComparisonReport = {
    id: number;
    report: unknown;
};

// Only the most recent selection should be displayed when the panel is ready.
let pendingComparison: ComparisonReport[] | undefined;
let resultsPanelReady = false;

// register a webview
export function registerWebview(name: string, webview: vscode.WebviewPanel | vscode.WebviewView) {
    if (name === 'webView') {
        resultsPanelReady = false;
    }
    activateWebviews.set(name, webview);
}

// unregister a webview
export function unregisterWebview(name: string) {
    if (name === 'webView') {
        resultsPanelReady = false;
        pendingComparison = undefined;
    }
    activateWebviews.delete(name);
}

// get a webview by name
export function getWebview(name: string) {
    return activateWebviews.get(name);
}

export function hasPendingComparison() {
    return pendingComparison !== undefined;
}

export function markResultsPanelLoading() {
    resultsPanelReady = false;
}

export function markResultsPanelReady(panel: vscode.WebviewPanel) {
    if (getWebview('webView') !== panel || resultsPanelReady) {
        return;
    }
    resultsPanelReady = true;
    void sendPendingComparison();
}

async function sendPendingComparison() {
    const panel = getWebview('webView');
    if (!panel || !resultsPanelReady || !pendingComparison) {
        return;
    }

    const reports = pendingComparison;
    try {
        const sent = await panel.webview.postMessage({
            type: 'flowsheet_comparison_result',
            data: reports
        });
        if (!sent) {
            throw new Error('Results panel did not accept the message.');
        }
    } catch {
        if (pendingComparison === reports) {
            vscode.window.showErrorMessage('Could not send comparison reports. Please try again.');
        }
    } finally {
        if (pendingComparison === reports) {
            pendingComparison = undefined;
        }
    }
}

export async function showComparison(reports: ComparisonReport[]) {
    const panel = getWebview('webView');
    const alreadyOpening = !panel && hasPendingComparison();
    pendingComparison = reports;
    if (alreadyOpening) {
        return;
    }

    try {
        if (!panel) {
            await vscode.commands.executeCommand('flowsheet-inspector.openWebView');
            // The panel's ready message triggers delivery after React starts.
            if (!getWebview('webView') && pendingComparison) {
                throw new Error('Results panel did not open.');
            }
            return;
        }
        if ('reveal' in panel) {
            panel.reveal();
        }
        await sendPendingComparison();
    } catch {
        if (pendingComparison === reports || !getWebview('webView')) {
            pendingComparison = undefined;
            vscode.window.showErrorMessage('Unable to display comparison reports.');
        }
    }
}

/**
 * Updates the editor-area results panel's tab title to reflect a flowsheet file.
 *
 * The title is otherwise only set once, from the active editor, when the panel
 * is created — so without this it keeps showing an unrelated file after a
 * historical run is loaded or a different flowsheet is run (issue #9).
 * No-op when the panel is not open or the path is empty.
 *
 * @param filePath Absolute path of the flowsheet file the panel now shows;
 *   only its basename (split on / or \ for Windows paths) appears in the title.
 */
export function setResultsPanelTitle(filePath: string) {
    const panel = activateWebviews.get('webView');
    if (!panel || !filePath) {
        return;
    }
    panel.title = `Flowsheet Inspector - ${filePath.split(/[/\\]/).pop()}`;
}

// brodcast message to all active webviews
export function brodcastMessage(message: any) {
    console.log(`Brodcasting message: ${JSON.stringify(message)} to all active webviews...`);
    if (activateWebviews.size === 0) {
        console.log('No active webviews found! Cannot brodcast message!');
        return;
    }

    activateWebviews.forEach(webview => {
        webview.webview.postMessage(message);
    });

    console.log('Successfully brodcasted message to all active webviews!');
}

export { activateWebviews };
