import { useState, useContext, useEffect, useRef } from "react";
import { AppContext } from "../context";
import Mermaid from "./mermaid";
import Ipopt from "./ipopt";
import Diagnostic from "./diagnostic";
import Variable from "../variable_view/flowsheet_variable_display";
import StreamComparisonView from "../variable_view/stream_comparison_view";
import LogsView from "./logs";
import css from "../css/webview_maindisplay.module.css";
export default function WebView() {
    const [singleRunTab, setActiveTab] = useState('diagram');
    const { extensionErrorLogs, setActiveLogTab, flowsheetRunnerResult, comparisonResults } = useContext(AppContext);
    const isComparing = comparisonResults.length >= 2;
    const activeTab = isComparing ? 'variable' : singleRunTab;
    const [flashLogs, setFlashLogs] = useState(false);
    const prevLogsLength = useRef(extensionErrorLogs.length);

    // total model dof
    const totalDof = isComparing ? undefined : flowsheetRunnerResult?.actions?.UnitDofChecker?.model;

    useEffect(() => {
        const handleMessage = (event: MessageEvent) => {
            const message = event.data;
            if (message.type === 'switch_sub_tab' && message.tab_name) {
                setActiveTab(message.tab_name);
                if (message.sub_tab_name === 'error' || message.sub_tab_name === 'terminal') {
                    setActiveLogTab(message.sub_tab_name);
                }
            }
        };
        window.addEventListener('message', handleMessage);
        return () => window.removeEventListener('message', handleMessage);
    }, []);

    useEffect(() => {
        if (extensionErrorLogs.length > prevLogsLength.current) {
            setTimeout(() => {
                setFlashLogs(false);
                setTimeout(() => setFlashLogs(true), 50);
            }, 0);
        }
        prevLogsLength.current = extensionErrorLogs.length;
    }, [extensionErrorLogs.length]);

    let display = <></>;
    switch (activeTab) {
        case 'diagram':
            display = <Mermaid />;
            break;
        case 'variable':
            display = isComparing ? <StreamComparisonView /> : <Variable />;
            break;
        case 'ipopt':
            display = <Ipopt />;
            break;
        case 'diagnostics':
            display = <Diagnostic />;
            break;
        case 'logs':
            display = <LogsView />;
            break;
        default:
            display = <div>Unknown tab: {activeTab}</div>
    }

    function changeActivateTabHandler(tabName: string) {
        setActiveTab(tabName);
    }
    return (
        <div className={`${css.main_display_container}`}>
            <ul className={`${css.nav}`}>
                {!isComparing && (
                    <li
                        className={`${css.nav_item} ${activeTab === 'diagram' ? css.nav_item_active : ''}`}
                        onClick={() => changeActivateTabHandler('diagram')}>
                        DIAGRAM
                    </li>
                )}
                <li
                    className={`${css.nav_item} ${activeTab === 'variable' ? css.nav_item_active : ''}`}
                    onClick={isComparing ? undefined : () => changeActivateTabHandler('variable')}>
                    FLOWSHEET VARIABLES {totalDof !== undefined && <span style={{ textTransform: 'none', fontStyle: 'italic', marginLeft: '4px' }}>DoF({totalDof})</span>}
                </li>
                {!isComparing && (
                    <>
                        <li
                            className={`${css.nav_item} ${activeTab === 'diagnostics' ? css.nav_item_active : ''}`}
                            onClick={() => changeActivateTabHandler('diagnostics')}>
                            DIAGNOSTICS
                        </li>
                        <li
                            className={`${css.nav_item} ${activeTab === 'ipopt' ? css.nav_item_active : ''}`}
                            onClick={() => changeActivateTabHandler('ipopt')}>
                            IPOPT
                        </li>
                        <li
                            className={`${css.nav_item} ${activeTab === 'logs' ? css.nav_item_active : ''} ${flashLogs ? 'flash-red-highlight' : ''}`}
                            onClick={() => {
                                changeActivateTabHandler('logs');
                                setFlashLogs(false);
                            }}>
                            LOGS {flashLogs && <span className={`${css.blue_dot}`}></span>}
                        </li>
                    </>
                )}
            </ul>
            <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
                {display}
            </div>
        </div>
    );
}
