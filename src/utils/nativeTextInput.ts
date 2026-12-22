import type { Device, Locator } from 'mobilewright';
import { expect } from '@mobilewright/test';

const TEXT_INPUT_TYPES = new Set(
  [
    'android.widget.EditText',
    'android.widget.AutoCompleteTextView',
    'XCUIElementTypeTextField',
    'XCUIElementTypeSecureTextField',
    'TextField',
    'SecureTextField',
  ].map((t) => t.toLowerCase()),
);

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
interface RawNode {
  class: string;
  text?: string;
  focused?: boolean;
  visible?: boolean;
  rect: Rect;
  children?: RawNode[] | null;
}

/**
 * NON-PUBLIC API: `driver.session.rpc` is a runtime property of the mobilecli driver that the published
 * typings mark private. Pin the exact Mobilewright version while this helper is in use and re-verify after upgrades.
 */
interface DriverWithSession {
  session: { deviceId: string; rpc: { call<T>(method: string, params?: Record<string, unknown>): Promise<T> } } | null;
}

export interface FillNativeInputOptions {
  obscured?: boolean; // password fields: verify length, never log the value
  timeout?: number; // default 15 000 ms
}

/**
 * FLUTTER only. Drives a text input that is absent from mobilecli's processed dump while empty, by anchoring on the
 * field's caption and reading the raw dump. Use only where Phase 0 proved the public API cannot reach the field.
 */
export class NativeTextInput {
  constructor(private readonly device: Device) {}

  async fillBelow(caption: Locator, value: string, options: FillNativeInputOptions = {}): Promise<void> {
    const timeout = options.timeout ?? 15_000;
    const captionBox = await caption.boundingBox({ timeout });
    const field = await this.poll(
      timeout,
      async () =>
        this.inputs(await this.rawTree())
          .filter((n) => n.rect.y >= captionBox.y + captionBox.height && overlapsX(n.rect, captionBox))
          .sort((a, b) => a.rect.y - b.rect.y)[0],
    );
    if (!field) throw new Error(`No text input found below caption at ${JSON.stringify(captionBox)}`);

    await this.device.driver.tap(field.rect.x + field.rect.width / 2, field.rect.y + field.rect.height / 2);
    const focused = await this.poll(timeout, async () => {
      const node = this.byRect(await this.rawTree(), field.rect);
      return node?.focused ? node : undefined;
    });
    if (!focused) throw new Error(`Text input at ${JSON.stringify(field.rect)} never took focus`);

    await this.device.driver.typeText(value);
    const accepted = await this.poll(timeout, async () => {
      const actual = this.byRect(await this.rawTree(), field.rect)?.text ?? '';
      const ok = options.obscured ? actual.length === value.length : actual === value;
      return ok ? true : undefined;
    });
    if (!accepted)
      throw new Error(
        `Text input did not accept the value (${options.obscured ? `${value.length} chars` : JSON.stringify(value)})`,
      );
  }

  private async rawTree(): Promise<RawNode[]> {
    const session = (this.device.driver as unknown as DriverWithSession).session;
    if (!session) throw new Error('Mobilewright driver has no active session');
    const result = await session.rpc.call<{ rawData: string }>('device.dump.ui', {
      deviceId: session.deviceId,
      format: 'raw',
    });
    return (JSON.parse(result.rawData) as { hierarchy?: RawNode[] }).hierarchy ?? [];
  }

  private inputs(nodes: RawNode[]): RawNode[] {
    const found: RawNode[] = [];
    walk(nodes, (n) => {
      if (TEXT_INPUT_TYPES.has(n.class.toLowerCase()) && n.rect.width > 0 && n.rect.height > 0 && n.visible !== false)
        found.push(n);
    });
    return found;
  }

  private byRect(nodes: RawNode[], rect: Rect): RawNode | undefined {
    let match: RawNode | undefined;
    walk(nodes, (n) => {
      if (
        !match &&
        n.rect.x === rect.x &&
        n.rect.y === rect.y &&
        n.rect.width === rect.width &&
        n.rect.height === rect.height
      )
        match = n;
    });
    return match;
  }

  /** Retries `attempt` until it returns a value or `timeout` ends; expect.poll owns the back-off (no literal sleep). */
  private async poll<T>(timeout: number, attempt: () => Promise<T | undefined>): Promise<T | undefined> {
    let result: T | undefined;
    await expect
      .poll(
        async () => {
          result = await attempt();
          return result !== undefined;
        },
        { timeout },
      )
      .toBe(true)
      .catch(() => undefined);
    return result;
  }
}

function walk(nodes: RawNode[], visit: (n: RawNode) => void): void {
  for (const n of nodes) {
    visit(n);
    walk(n.children ?? [], visit);
  }
}

function overlapsX(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width;
}
