import { BitmapText, Container, Sprite, Texture } from 'pixi.js';

/**
 * Fixed-size O(1) Sprite pool using the frame-cursor pattern:
 * - beginFrame() resets cursor = 0
 * - next() returns pool[cursor++] and makes it visible
 * - endFrame() hides [cursor .. prevCursor) in O(delta) with zero allocations
 */
export class SpritePool {
  private readonly items: Sprite[] = [];
  private cursor = 0;
  private prevCursor = 0;
  public readonly capacity: number;

  constructor(
    parent: Container,
    capacity: number,
    defaultTexture: Texture = Texture.WHITE,
    blendMode: 'normal' | 'add' = 'normal'
  ) {
    this.capacity = capacity;
    for (let i = 0; i < capacity; i++) {
      const s = new Sprite(defaultTexture);
      s.anchor.set(0.5);
      s.visible = false;
      s.blendMode = blendMode;
      parent.addChild(s);
      this.items.push(s);
    }
  }

  public beginFrame(): void {
    this.cursor = 0;
  }

  public next(texture?: Texture): Sprite | null {
    if (this.cursor >= this.capacity) return null;
    const s = this.items[this.cursor++];
    if (texture && s.texture !== texture) {
      s.texture = texture;
    }
    s.visible = true;
    return s;
  }

  public endFrame(): void {
    for (let i = this.cursor; i < this.prevCursor; i++) {
      this.items[i].visible = false;
    }
    this.prevCursor = this.cursor;
  }

  public replaceTexture(texture: Texture): void {
    for (let i = 0; i < this.items.length; i++) {
      this.items[i].texture = texture;
    }
  }

  public get activeCount(): number {
    return this.cursor;
  }
}

/**
 * Fixed-size O(1) BitmapText pool with zero per-frame object creation.
 */
export class BitmapTextPool {
  private readonly items: BitmapText[] = [];
  private cursor = 0;
  private prevCursor = 0;
  public readonly capacity: number;

  constructor(
    parent: Container,
    capacity: number,
    fontFamily: string,
    fontSize: number
  ) {
    this.capacity = capacity;
    for (let i = 0; i < capacity; i++) {
      const bt = new BitmapText({
        text: '',
        style: {
          fontFamily,
          fontSize,
          fill: 0xffffff,
          align: 'center',
        },
      });
      bt.anchor.set(0.5);
      bt.visible = false;
      parent.addChild(bt);
      this.items.push(bt);
    }
  }

  public beginFrame(): void {
    this.cursor = 0;
  }

  public next(text: string): BitmapText | null {
    if (this.cursor >= this.capacity) return null;
    const bt = this.items[this.cursor++];
    if (bt.text !== text) {
      bt.text = text;
    }
    bt.visible = true;
    return bt;
  }

  public endFrame(): void {
    for (let i = this.cursor; i < this.prevCursor; i++) {
      this.items[i].visible = false;
    }
    this.prevCursor = this.cursor;
  }

  public get activeCount(): number {
    return this.cursor;
  }
}
