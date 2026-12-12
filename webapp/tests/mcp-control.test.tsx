// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { McpControl } from '../src/components/McpControl';

let root: Root;
let container: HTMLDivElement;
const onConnect = vi.fn();
const onDisconnect = vi.fn();

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

async function open(status: 'off' | 'connecting' | 'connected' | 'error', sessionId?: string) {
  await act(async () => root.render(
    <McpControl status={status} sessionId={sessionId} onConnect={onConnect} onDisconnect={onDisconnect} />
  ));
  const trigger = container.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!;
  expect(trigger.getAttribute('aria-label')).toContain(status);
  await act(async () => trigger.click());
  const dialog = container.querySelector('dialog')!;
  expect(dialog.open).toBe(true);
  return dialog;
}

async function click(dialog: HTMLDialogElement, label: string) {
  const button = Array.from(dialog.querySelectorAll('button')).find(button => button.textContent === label);
  expect(button).toBeDefined();
  await act(async () => button!.click());
  expect(dialog.open).toBe(false);
}

describe('MCP connection control', () => {
  it('requires explicit opt-in after disclosing access and the model provider', async () => {
    const dialog = await open('off');
    expect(dialog.textContent).toContain('atom coordinates');
    expect(dialog.textContent).toContain('model provider');
    await click(dialog, 'Cancel');
    expect(onConnect).not.toHaveBeenCalled();
    await click(await open('off'), 'Connect this tab');
    expect(onConnect).toHaveBeenCalledOnce();
    expect(onDisconnect).not.toHaveBeenCalled();
  });

  it('shows which tab is connected and lets the user disconnect', async () => {
    const dialog = await open('connected', 'session-A');
    expect(dialog.textContent).toContain('session-A');
    await click(dialog, 'Disconnect');
    expect(onDisconnect).toHaveBeenCalledOnce();
    expect(onConnect).not.toHaveBeenCalled();
  });

  it('supports cancelling a pending connection and retrying a failed one', async () => {
    await click(await open('connecting'), 'Cancel connection');
    expect(onDisconnect).toHaveBeenCalledOnce();
    const dialog = await open('error');
    expect(dialog.querySelector('[role="alert"]')).toBeTruthy();
    expect(onConnect).not.toHaveBeenCalled();
    await click(dialog, 'Retry');
    expect(onConnect).toHaveBeenCalledOnce();
  });
});
