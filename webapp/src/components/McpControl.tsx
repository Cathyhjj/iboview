import { useId, useRef } from 'react';
import { CircleAlert, LoaderCircle, Plug, PlugZap, X } from 'lucide-react';
import './mcp-control.css';

interface McpControlProps {
  status: 'off' | 'connecting' | 'connected' | 'error';
  sessionId?: string;
  onConnect: () => void;
  onDisconnect: () => void;
}

const states = {
  off: { icon: Plug, label: 'MCP', title: 'Connect this tab to MCP?', action: 'Connect this tab' },
  connecting: { icon: LoaderCircle, label: 'MCP…', title: 'Connecting to MCP…', action: 'Cancel connection' },
  connected: { icon: PlugZap, label: 'MCP on', title: 'MCP connected', action: 'Disconnect' },
  error: { icon: CircleAlert, label: 'MCP error', title: 'MCP unavailable', action: 'Retry' },
};

export function McpControl({ status, sessionId, onConnect, onDisconnect }: McpControlProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const { icon: Icon, label, title, action } = states[status];
  const canConnect = status === 'off' || status === 'error';
  const close = () => dialog.current?.close();

  return <>
    <button type="button" className="mcp-trigger" data-status={status} aria-haspopup="dialog"
      aria-label={`MCP connection (${status})`} title={title} onClick={() => dialog.current?.showModal()}>
      <Icon size={15} aria-hidden="true" className={status === 'connecting' ? 'loading-spin' : undefined} />
      {label}
    </button>
    <dialog className="about-dialog mcp-dialog" ref={dialog} aria-labelledby={titleId}>
      <div className="dialog-heading">
        <h2 id={titleId} aria-live="polite">{title}</h2>
        <button type="button" className="icon-button" aria-label="Close MCP settings" onClick={close}><X size={18} /></button>
      </div>
      {status === 'error' && <p role="alert">Could not reach the local IboView server. Check that it’s running, then retry.</p>}
      {status === 'connected' && sessionId && <p>Session ID <code>{sessionId}</code></p>}
      <p>Local MCP clients can read atom coordinates, request PNGs, change the view and replace this tab’s structure.
        Save your work before connecting. Your client may send tool results to its model provider.</p>
      <p><strong>Use only trusted clients and non-sensitive structures.</strong> Disconnect before opening private data.
        Reloading the tab also disconnects it.</p>
      {canConnect && <p className="mcp-setup">In the webapp folder, run <code>npm run dev</code> or <code>npm run preview</code>.
        See <code>webapp/README.md</code> for MCP client setup.</p>}
      <div className="mcp-actions">
        <button type="button" className="button secondary" onClick={close}>{canConnect ? 'Cancel' : 'Close'}</button>
        <button type="button" className="button primary" onClick={() => {
          close();
          if (canConnect) onConnect();
          else onDisconnect();
        }}>{action}</button>
      </div>
    </dialog>
  </>;
}
