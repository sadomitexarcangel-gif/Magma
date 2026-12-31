import zlib from 'node:zlib';

const RAW_MAGIC = Buffer.from([0x52, 0x41, 0x57, 0x00]); // "RAW\x00"

function encodeU30(value: number): number[] {
  const out: number[] = [];
  let v = value >>> 0;
  do {
    let byte = v & 0x7f;
    v >>>= 7;
    if (v !== 0) byte |= 0x80;
    out.push(byte);
  } while (v !== 0);
  return out;
}

function encodeS24(value: number): number[] {
  const v = value & 0xffffff;
  return [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff];
}

function readU30(buf: Buffer, pos: number): [number, number] {
  let result = 0;
  let shift = 0;
  while (true) {
    const b = buf[pos++];
    result |= (b & 0x7f) << shift;
    if ((b & 0x80) === 0) return [result >>> 0, pos];
    shift += 7;
  }
}

function readS32(buf: Buffer, pos: number): [number, number] {
  const [v, next] = readU30(buf, pos);
  return [v | 0, next];
}

function skipTraits(buf: Buffer, pos: number): number {
  const [traitCount, p0] = readU30(buf, pos);
  let p = p0;
  for (let i = 0; i < traitCount; i++) {
    [, p] = readU30(buf, p); // name
    const kind = buf[p++];
    const tk = kind & 0x0f;
    if (tk === 0 || tk === 6) {
      [, p] = readU30(buf, p); // slot_id
      [, p] = readU30(buf, p); // type_name
      const [vindex, p1] = readU30(buf, p);
      p = p1;
      if (vindex !== 0) p++; // vkind
    } else {
      [, p] = readU30(buf, p);
      [, p] = readU30(buf, p);
    }
    if ((kind & 0x40) !== 0) {
      const [metaCount, p1] = readU30(buf, p);
      p = p1;
      for (let m = 0; m < metaCount; m++) {
        [, p] = readU30(buf, p);
      }
    }
  }
  return p;
}

class AsmBuilder {
  bytes: number[] = [];
  private fixups: Array<{ at: number; after: number; target: string }> = [];
  private labels = new Map<string, number>();

  op(...b: number[]): this {
    this.bytes.push(...b);
    return this;
  }
  u30(v: number): this {
    this.bytes.push(...encodeU30(v));
    return this;
  }
  label(name: string): this {
    this.labels.set(name, this.bytes.length);
    return this;
  }
  jumpOp(opcode: number, target: string): this {
    this.bytes.push(opcode);
    const at = this.bytes.length;
    this.bytes.push(0, 0, 0);
    this.fixups.push({ at, after: this.bytes.length, target });
    return this;
  }
  finish(): Buffer {
    for (const f of this.fixups) {
      const targetPos = this.labels.get(f.target);
      if (targetPos === undefined) {
        throw new Error(`Missing AVM2 label: ${f.target}`);
      }
      const rel = encodeS24(targetPos - f.after);
      this.bytes[f.at] = rel[0];
      this.bytes[f.at + 1] = rel[1];
      this.bytes[f.at + 2] = rel[2];
    }
    return Buffer.from(this.bytes);
  }
}

/**
 * Builds the AVM2 preamble for Dragon City 5.1.1's `starling.textures:Texture.fromAtfData` (#6721)
 * so that buffers beginning with "RAW\x00" + u16be(w) + u16be(h) + zlib(premultiplied ARGB)
 * upload via BitmapData -> Context3DTextureFormat.BGRA (`Bgra8Unorm`), avoiding `Bc3RgbaUnorm`
 * panics on GPUs/browsers lacking TEXTURE_COMPRESSION_BC (e.g. mobile Safari / WebGL).
 */
function buildRawFallbackPreamble(_origCodeAfterScope: Buffer): Buffer {
  // Verified multiname/string indices from Base_sec_5.1.1.swf DoABC2
  const MN_LENGTH = 22802; // :length
  const MN_POSITION = 14802; // :position
  const MN_READ_UBYTE = 39685; // :readUnsignedByte
  const MN_READ_USHORT = 18539; // :readUnsignedShort
  const MN_BYTE_ARRAY = 265; // flash.utils:ByteArray
  const MN_READ_BYTES = 8614; // :readBytes
  const MN_UNCOMPRESS = 12118; // :uncompress
  const MN_BITMAP_DATA = 9662; // flash.display:BitmapData
  const MN_RECTANGLE = 630; // flash.geom:Rectangle
  const MN_SET_PIXELS = 203; // :setPixels
  const MN_FROM_BITMAP_DATA = 12957; // :#"A (Texture.fromBitmapData)
  const MN_EMPTY = 22441; // :empty (Texture.empty)
  const MN_ROOT = 46128; // :root (ConcreteTexture)
  const MN_ON_RESTORE = 43968; // :"+_ (onRestore)
  const MN_DISPOSE = 4553; // :dispose
  const STR_BGRA = 5271; // "bgra"

  const a = new AsmBuilder();
  // Scope matches original #6721 entry: getlocal0; pushscope
  a.op(0xd0, 0x30);

  // if (!data || data.length < 8) goto safeEmpty
  a.op(0xd1).jumpOp(0x12, 'safeEmpty');
  a.op(0xd1, 0x66).u30(MN_LENGTH);
  a.op(0x24, 8).jumpOp(0x15, 'safeEmpty');

  // local 6: savedPos = data.position; data.position = 0
  a.op(0xd1, 0x66).u30(MN_POSITION).op(0x74, 0x63, 6);
  a.op(0xd1, 0x24, 0, 0x61).u30(MN_POSITION);

  // Check magic bytes 'R', 'A', 'W', 0 using readUnsignedByte()
  for (const expected of [0x52, 0x41, 0x57, 0x00]) {
    a.op(0xd1, 0x46).u30(MN_READ_UBYTE).u30(0);
    a.op(0x24, expected).jumpOp(0x14, 'restoreAndEmpty');
  }

  // local 7: w = data.readUnsignedShort()
  // local 8: h = data.readUnsignedShort()
  a.op(0xd1, 0x46).u30(MN_READ_USHORT).u30(0).op(0x74, 0x63, 7);
  a.op(0xd1, 0x46).u30(MN_READ_USHORT).u30(0).op(0x74, 0x63, 8);

  // Guard invalid dimensions
  a.op(0x62, 7, 0x24, 1).jumpOp(0x15, 'restoreAndEmpty');
  a.op(0x62, 8, 0x24, 1).jumpOp(0x15, 'restoreAndEmpty');

  // local 9: tmp = new ByteArray()
  a.op(0x5d).u30(MN_BYTE_ARRAY).op(0x4a).u30(MN_BYTE_ARRAY).u30(0).op(0x63, 9);

  // data.readBytes(tmp); data.position = savedPos
  a.op(0xd1, 0x62, 9, 0x4f).u30(MN_READ_BYTES).u30(1);
  a.op(0xd1, 0x62, 6, 0x61).u30(MN_POSITION);

  // tmp.uncompress(); tmp.position = 0
  a.op(0x62, 9, 0x4f).u30(MN_UNCOMPRESS).u30(0);
  a.op(0x62, 9, 0x24, 0, 0x61).u30(MN_POSITION);

  // local 10: bmd = new BitmapData(w, h, true, 0)
  a.op(0x5d).u30(MN_BITMAP_DATA);
  a.op(0x62, 7, 0x62, 8, 0x26, 0x24, 0);
  a.op(0x4a).u30(MN_BITMAP_DATA).u30(4).op(0x63, 10);

  // bmd.setPixels(new Rectangle(0, 0, w, h), tmp)
  a.op(0x62, 10);
  a.op(0x5d).u30(MN_RECTANGLE).op(0x24, 0, 0x24, 0, 0x62, 7, 0x62, 8).op(0x4a).u30(MN_RECTANGLE).u30(4);
  a.op(0x62, 9);
  a.op(0x4f).u30(MN_SET_PIXELS).u30(2);

  // local 11: tex = Texture.fromBitmapData(bmd, false, false, scale, "bgra", repeat)
  a.op(0x5d).u30(MN_FROM_BITMAP_DATA);
  a.op(0x62, 10); // bmd
  a.op(0x27); // generateMipMaps = false
  a.op(0x27); // optimizeForRenderToTexture = false
  a.op(0xd2); // scale (local 2)
  a.op(0x2c).u30(STR_BGRA); // format = "bgra"
  a.op(0x62, 5); // repeat (local 5)
  a.op(0x46).u30(MN_FROM_BITMAP_DATA).u30(6).op(0x63, 11);

  // tex.root.onRestore = null; bmd.dispose();
  a.op(0x62, 11, 0x66).u30(MN_ROOT).op(0x20, 0x61).u30(MN_ON_RESTORE);
  a.op(0x62, 10, 0x4f).u30(MN_DISPOSE).u30(0);
  a.jumpOp(0x10, 'invokeAsyncAndReturn');

  // Non-RAW input: NEVER execute compressed/compressedAlpha (Bc3RgbaUnorm panics without TEXTURE_COMPRESSION_BC)
  a.label('restoreAndEmpty');
  a.op(0xd1, 0x62, 6, 0x61).u30(MN_POSITION);

  a.label('safeEmpty');
  // local 11: tex = Texture.empty(2, 2, false, false, false, scale, "bgra", repeat)
  a.op(0x5d).u30(MN_EMPTY);
  a.op(0x24, 2, 0x24, 2); // width = 2, height = 2
  a.op(0x27, 0x27, 0x27); // premultipliedAlpha=false, mipMapping=false, optimizeForRenderToTexture=false
  a.op(0xd2); // scale (local 2)
  a.op(0x2c).u30(STR_BGRA); // format = "bgra"
  a.op(0x62, 5); // repeat (local 5)
  a.op(0x46).u30(MN_EMPTY).u30(8).op(0x63, 11);

  a.label('invokeAsyncAndReturn');
  // if (async != null) async(tex);
  a.op(0x62, 4, 0x20).jumpOp(0x13, 'done');
  a.op(0x62, 4, 0x20, 0x62, 11, 0x41).u30(1).op(0x29);

  a.label('done');
  a.op(0x62, 11, 0x48);
  return a.finish();
}

/**
 * Patches `+%F::widescreen` (#2273) right after `this.4"X.x = stage.stageWidth - 15 - this.x;`
 * (offset 192, where no branch crosses) to:
 *  - Vertically center & upscale the +/- zoom slider (`4"X`) on the right edge
 *  - Upscale the top resource HUD bar (` 3`) by 1.25x for crisp presence on mobile landscape
 */
function buildWidescreenHudPatch(origCode: Buffer): Buffer {
  if (origCode.length !== 405 || origCode[168] !== 0xd0 || origCode[192] !== 0xd0) {
    throw new Error(`Unexpected #2273 layout: len=${origCode.length}`);
  }
  const MN_ZOOM_SLIDER = 27705; // 4"X
  const MN_TOP_BAR = 34240; //  3
  const MN_STAGE_OBJ = 5681; // 5&2
  const MN_STAGE_HEIGHT = 29456; // stageHeight
  const MN_Y = 49488; // QName(5298, 'y')
  const MN_X = 47151; // QName(5298, 'x')
  const MN_SCALE_X = 1911; // QName(5298, 'scaleX')
  const MN_SCALE_Y = 12077; // QName(5298, 'scaleY')
  const DBL_1_25 = 487; // 1.25

  const prefix = Buffer.from(origCode.subarray(0, 192));
  // Keep scaled +/- slider clear of the right screen edge (15 -> 24px margin)
  if (prefix[180] === 0x24 && prefix[181] === 0x0f) {
    prefix[181] = 0x18;
  }

  const extra = new AsmBuilder();
  // this.4"X.scaleX = 1.25;
  extra.op(0xd0, 0x66).u30(MN_ZOOM_SLIDER).op(0x2f).u30(DBL_1_25).op(0x61).u30(MN_SCALE_X);
  // this.4"X.scaleY = 1.25;
  extra.op(0xd0, 0x66).u30(MN_ZOOM_SLIDER).op(0x2f).u30(DBL_1_25).op(0x61).u30(MN_SCALE_Y);
  // this.4"X.y = (stage.stageHeight / 2) - this.y - 52;
  extra
    .op(0xd0, 0x66).u30(MN_ZOOM_SLIDER)
    .op(0x60).u30(MN_STAGE_OBJ).op(0x66).u30(MN_STAGE_HEIGHT)
    .op(0x24, 2, 0xa3)
    .op(0x60).u30(MN_Y).op(0xa1)
    .op(0x24, 52, 0xa1)
    .op(0x61).u30(MN_Y);
  // this. 3.scaleX = 1.25;
  extra.op(0xd0, 0x66).u30(MN_TOP_BAR).op(0x2f).u30(DBL_1_25).op(0x61).u30(MN_SCALE_X);
  // this. 3.scaleY = 1.25;
  extra.op(0xd0, 0x66).u30(MN_TOP_BAR).op(0x2f).u30(DBL_1_25).op(0x61).u30(MN_SCALE_Y);
  // this. 3.x = -15; (centers the 1.25x scaled bar horizontally in the 760px HUD frame)
  extra.op(0xd0, 0x66).u30(MN_TOP_BAR).op(0x24, 0xf1, 0x61).u30(MN_X);

  return Buffer.concat([prefix, extra.finish(), origCode.subarray(192)]);
}

const MAX_LEVEL_GETTER_MID = 3687;
const REFRESH_STATS_MID = 2183;

/**
 * `managers.§;#X§.get §[+7§` (#3687) returns `Base.Items.§<!I§.length` when the
 * levels vector is non-empty, ignoring the server `MAX_LEVEL` global. NOP the
 * ternary so the getter returns the configured `MAX_LEVEL` (999) instead.
 */
function buildMaxLevelGetterPatch(origCode: Buffer): Buffer {
  if (
    origCode.length !== 90 ||
    origCode[0] !== 0xd0 ||
    origCode[1] !== 0x30 ||
    origCode[0x17] !== 0xd5 || // setlocal1 (MAX_LEVEL config)
    origCode[0x57] !== 0xd1 || // getlocal1
    origCode[0x58] !== 0x73 || // convert_i
    origCode[0x59] !== 0x48 // returnvalue
  ) {
    throw new Error(`Unexpected #${MAX_LEVEL_GETTER_MID} layout: len=${origCode.length}`);
  }
  const patched = Buffer.from(origCode);
  for (let i = 0x18; i <= 0x56; i++) {
    patched[i] = 0x02; // nop
  }
  return patched;
}

/**
 * `GUI.§+%F§.refreshStats` (#2183) shows "MAX" whenever
 * `level >= maxLevel || nextXpRequired == -1 || xp >= nextXpRequired`.
 * The last clause makes the HUD show MAX prematurely when a large XP gain
 * temporarily leaves xp above the next threshold. Keep only `level < maxLevel`.
 */
function buildRefreshStatsMaxPatch(origCode: Buffer): Buffer {
  if (
    origCode.length !== 585 ||
    origCode[0x125] !== 0xad || // lessthan (level < maxLevel)
    origCode[0x126] !== 0x2a || // dup
    origCode[0x15b] !== 0x12 || // iffalse -> MAX branch
    origCode[0x15c] !== 0x50 ||
    origCode[0x15d] !== 0x00 ||
    origCode[0x15e] !== 0x00
  ) {
    throw new Error(`Unexpected #${REFRESH_STATS_MID} layout: len=${origCode.length}`);
  }
  const patched = Buffer.from(origCode);
  for (let i = 0x126; i <= 0x15a; i++) {
    patched[i] = 0x02; // nop
  }
  return patched;
}

function patchDoAbc(abc: Buffer): Buffer {
  let p = 4; // minor + major
  // ints
  let n: number;
  [n, p] = readU30(abc, p);
  for (let i = 1; i < n; i++) [, p] = readS32(abc, p);
  // uints
  [n, p] = readU30(abc, p);
  for (let i = 1; i < n; i++) [, p] = readU30(abc, p);
  // doubles
  [n, p] = readU30(abc, p);
  if (n > 1) p += (n - 1) * 8;
  // strings
  [n, p] = readU30(abc, p);
  for (let i = 1; i < n; i++) {
    const [slen, p1] = readU30(abc, p);
    p = p1 + slen;
  }
  // namespaces
  [n, p] = readU30(abc, p);
  for (let i = 1; i < n; i++) {
    p += 1;
    [, p] = readU30(abc, p);
  }
  // ns_sets
  [n, p] = readU30(abc, p);
  for (let i = 1; i < n; i++) {
    const [cnt, p1] = readU30(abc, p);
    p = p1;
    for (let j = 0; j < cnt; j++) [, p] = readU30(abc, p);
  }
  // multinames
  [n, p] = readU30(abc, p);
  for (let i = 1; i < n; i++) {
    const kind = abc[p++];
    if (kind === 0x07 || kind === 0x0d || kind === 0x09 || kind === 0x0e) {
      [, p] = readU30(abc, p);
      [, p] = readU30(abc, p);
    } else if (kind === 0x0f || kind === 0x10 || kind === 0x1b || kind === 0x1c) {
      [, p] = readU30(abc, p);
    } else if (kind === 0x1d) {
      [, p] = readU30(abc, p);
      const [cnt, p1] = readU30(abc, p);
      p = p1;
      for (let j = 0; j < cnt; j++) [, p] = readU30(abc, p);
    }
  }
  // methods
  [n, p] = readU30(abc, p);
  for (let i = 0; i < n; i++) {
    const [pcnt, p1] = readU30(abc, p);
    p = p1;
    [, p] = readU30(abc, p); // return_type
    for (let j = 0; j < pcnt; j++) [, p] = readU30(abc, p);
    [, p] = readU30(abc, p); // name
    const flags = abc[p++];
    if ((flags & 0x08) !== 0) {
      const [ocnt, p2] = readU30(abc, p);
      p = p2;
      for (let j = 0; j < ocnt; j++) {
        [, p] = readU30(abc, p);
        p += 1;
      }
    }
    if ((flags & 0x80) !== 0) {
      for (let j = 0; j < pcnt; j++) [, p] = readU30(abc, p);
    }
  }
  // metadata
  [n, p] = readU30(abc, p);
  for (let i = 0; i < n; i++) {
    [, p] = readU30(abc, p);
    const [icnt, p1] = readU30(abc, p);
    p = p1;
    for (let j = 0; j < icnt * 2; j++) [, p] = readU30(abc, p);
  }
  // instances
  [n, p] = readU30(abc, p);
  const classCount = n;
  for (let i = 0; i < classCount; i++) {
    [, p] = readU30(abc, p);
    [, p] = readU30(abc, p);
    const flags = abc[p++];
    if ((flags & 0x08) !== 0) [, p] = readU30(abc, p);
    const [icnt, p1] = readU30(abc, p);
    p = p1;
    for (let j = 0; j < icnt; j++) [, p] = readU30(abc, p);
    [, p] = readU30(abc, p); // iinit
    p = skipTraits(abc, p);
  }
  // classes
  for (let i = 0; i < classCount; i++) {
    [, p] = readU30(abc, p); // cinit
    p = skipTraits(abc, p);
  }
  // scripts
  [n, p] = readU30(abc, p);
  for (let i = 0; i < n; i++) {
    [, p] = readU30(abc, p); // init
    p = skipTraits(abc, p);
  }
  // method bodies
  [n, p] = readU30(abc, p);
  let patched6721 = false;
  let patched2273 = false;
  let patchedMaxLevel = false;
  let patchedRefreshStats = false;
  const bodyChunks: Buffer[] = [];
  let cursor = 0;

  for (let i = 0; i < n; i++) {
    const entryStart = p;
    const [midx, p1] = readU30(abc, p);
    p = p1;
    const [maxStack, p2] = readU30(abc, p);
    const [localCount, p3] = readU30(abc, p2);
    const [initScope, p4] = readU30(abc, p3);
    const [maxScope, p5] = readU30(abc, p4);
    const [codeLen, p6] = readU30(abc, p5);
    const codeStart = p6;
    const codeEnd = codeStart + codeLen;
    p = codeEnd;
    const [excCount, p7] = readU30(abc, p);
    p = p7;
    for (let e = 0; e < excCount; e++) {
      for (let k = 0; k < 5; k++) [, p] = readU30(abc, p);
    }
    const entryEnd = skipTraits(abc, p);
    p = entryEnd;

    if (midx === 6721) {
      if (excCount !== 0 || codeLen !== 245) {
        throw new Error(`Unexpected #6721 layout: excCount=${excCount} codeLen=${codeLen}`);
      }
      const origCode = abc.subarray(codeStart, codeEnd);
      if (origCode[0] !== 0xd0 || origCode[1] !== 0x30) {
        throw new Error(`Unexpected #6721 prologue: ${origCode[0]}, ${origCode[1]}`);
      }
      const newCode = buildRawFallbackPreamble(origCode.subarray(2));
      const newEntry = Buffer.concat([
        Buffer.from([
          ...encodeU30(midx),
          ...encodeU30(Math.max(maxStack, 12)),
          ...encodeU30(Math.max(localCount, 12)),
          ...encodeU30(initScope),
          ...encodeU30(maxScope),
          ...encodeU30(newCode.length),
        ]),
        newCode,
        abc.subarray(codeEnd, entryEnd),
      ]);
      bodyChunks.push(abc.subarray(cursor, entryStart), newEntry);
      cursor = entryEnd;
      patched6721 = true;
    } else if (midx === 2273) {
      const origCode = abc.subarray(codeStart, codeEnd);
      const newCode = buildWidescreenHudPatch(origCode);
      const newEntry = Buffer.concat([
        Buffer.from([
          ...encodeU30(midx),
          ...encodeU30(Math.max(maxStack, 8)),
          ...encodeU30(localCount),
          ...encodeU30(initScope),
          ...encodeU30(maxScope),
          ...encodeU30(newCode.length),
        ]),
        newCode,
        abc.subarray(codeEnd, entryEnd),
      ]);
      bodyChunks.push(abc.subarray(cursor, entryStart), newEntry);
      cursor = entryEnd;
      patched2273 = true;
    } else if (midx === MAX_LEVEL_GETTER_MID) {
      const origCode = abc.subarray(codeStart, codeEnd);
      const newCode = buildMaxLevelGetterPatch(origCode);
      const newEntry = Buffer.concat([
        Buffer.from([
          ...encodeU30(midx),
          ...encodeU30(maxStack),
          ...encodeU30(localCount),
          ...encodeU30(initScope),
          ...encodeU30(maxScope),
          ...encodeU30(newCode.length),
        ]),
        newCode,
        abc.subarray(codeEnd, entryEnd),
      ]);
      bodyChunks.push(abc.subarray(cursor, entryStart), newEntry);
      cursor = entryEnd;
      patchedMaxLevel = true;
    } else if (midx === REFRESH_STATS_MID) {
      const origCode = abc.subarray(codeStart, codeEnd);
      const newCode = buildRefreshStatsMaxPatch(origCode);
      const newEntry = Buffer.concat([
        Buffer.from([
          ...encodeU30(midx),
          ...encodeU30(maxStack),
          ...encodeU30(localCount),
          ...encodeU30(initScope),
          ...encodeU30(maxScope),
          ...encodeU30(newCode.length),
        ]),
        newCode,
        abc.subarray(codeEnd, entryEnd),
      ]);
      bodyChunks.push(abc.subarray(cursor, entryStart), newEntry);
      cursor = entryEnd;
      patchedRefreshStats = true;
    }
  }
  if (!patched6721) {
    throw new Error('Could not find method #6721 in Base_sec_5.1.1.swf DoABC2');
  }
  if (!patched2273) {
    throw new Error('Could not find method #2273 in Base_sec_5.1.1.swf DoABC2');
  }
  if (!patchedMaxLevel) {
    throw new Error(`Could not find method #${MAX_LEVEL_GETTER_MID} in Base_sec_5.1.1.swf DoABC2`);
  }
  if (!patchedRefreshStats) {
    throw new Error(`Could not find method #${REFRESH_STATS_MID} in Base_sec_5.1.1.swf DoABC2`);
  }
  bodyChunks.push(abc.subarray(cursor));
  return Buffer.concat(bodyChunks);
}

export function patchDragonCity511Swf(swfBuf: Buffer, embeddedMap1Raw?: Buffer): Buffer {
  const sig = swfBuf.subarray(0, 3).toString('ascii');
  if (sig !== 'CWS' && sig !== 'FWS') {
    throw new Error(`Unsupported SWF signature: ${sig}`);
  }
  const version = swfBuf[3];
  const body = sig === 'CWS' ? zlib.inflateSync(swfBuf.subarray(8)) : Buffer.from(swfBuf.subarray(8));

  const nbits = body[0] >> 3;
  const headerLen = Math.ceil((5 + nbits * 4) / 8) + 4;
  const chunks: Buffer[] = [body.subarray(0, headerLen)];
  let pos = headerLen;
  let patched = false;
  let replacedEmbeddedAtf = false;

  while (pos < body.length) {
    const tagStart = pos;
    const tc = body.readUInt16LE(pos);
    pos += 2;
    const tagCode = tc >> 6;
    let tagLen = tc & 0x3f;
    if (tagLen === 0x3f) {
      tagLen = body.readUInt32LE(pos);
      pos += 4;
    }
    const tagData = body.subarray(pos, pos + tagLen);
    pos += tagLen;

    if (tagCode === 82 && !patched) {
      // DoABC2: u32 flags + cstring name + abc bytes
      const nul = tagData.indexOf(0, 4);
      const prefix = tagData.subarray(0, nul + 1);
      const abc = tagData.subarray(nul + 1);
      const newAbc = patchDoAbc(abc);
      const newTagData = Buffer.concat([prefix, newAbc]);
      const hdr = Buffer.alloc(6);
      hdr.writeUInt16LE((82 << 6) | 0x3f, 0);
      hdr.writeUInt32LE(newTagData.length, 2);
      chunks.push(hdr, newTagData);
      patched = true;
    } else if (tagCode === 87 && embeddedMap1Raw && tagData.length >= 6 && tagData.readUInt16LE(0) === 4896) {
      // DefineBinaryData id=4896: embedded map1V6.atf (BC3 compressedAlpha) -> RAW BGRA payload
      const newTagData = Buffer.concat([tagData.subarray(0, 6), embeddedMap1Raw]);
      const hdr = Buffer.alloc(6);
      hdr.writeUInt16LE((87 << 6) | 0x3f, 0);
      hdr.writeUInt32LE(newTagData.length, 2);
      chunks.push(hdr, newTagData);
      replacedEmbeddedAtf = true;
    } else {
      chunks.push(body.subarray(tagStart, pos));
    }

    if (tagCode === 0) break;
  }

  if (!patched) {
    throw new Error('DoABC2 tag not found in Base_sec_5.1.1.swf');
  }
  if (embeddedMap1Raw && !replacedEmbeddedAtf) {
    throw new Error('Embedded DefineBinaryData id=4896 not found in Base_sec_5.1.1.swf');
  }

  const newBody = Buffer.concat(chunks);
  const compressed = zlib.deflateSync(newBody, { level: 6 });
  const header = Buffer.alloc(8);
  header.write('CWS', 0, 'ascii');
  header[3] = version;
  header.writeUInt32LE(newBody.length + 8, 4);
  return Buffer.concat([header, compressed]);
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Decodes an 8-bit non-interlaced PNG (RGB, RGBA, or indexed PLTE) into a
 * `"RAW\x00" + u16be(width) + u16be(height) + zlib(premultiplied ARGB)` buffer
 * consumed by the patched `Texture.fromAtfData` in Base_sec_5.1.1.swf.
 */
export function convertPngToRawTexture(png: Buffer): Buffer {
  if (
    png.length < 24 ||
    png[0] !== 0x89 ||
    png[1] !== 0x50 ||
    png[2] !== 0x4e ||
    png[3] !== 0x47 ||
    png[4] !== 0x0d ||
    png[5] !== 0x0a ||
    png[6] !== 0x1a ||
    png[7] !== 0x0a
  ) {
    throw new Error('Invalid PNG signature');
  }

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  let palette: Buffer | null = null;
  let trns: Buffer | null = null;
  const idatChunks: Buffer[] = [];

  let offset = 8;
  while (offset + 8 <= png.length) {
    const len = png.readUInt32BE(offset);
    const type = png.subarray(offset + 4, offset + 8).toString('ascii');
    const data = png.subarray(offset + 8, offset + 8 + len);
    offset += 12 + len;

    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'PLTE') {
      palette = data;
    } else if (type === 'tRNS') {
      trns = data;
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }

  if (bitDepth !== 8 || interlace !== 0 || width <= 0 || height <= 0 || width > 4096 || height > 4096) {
    throw new Error(`Unsupported PNG format: ${width}x${height} depth=${bitDepth} color=${colorType} interlace=${interlace}`);
  }

  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 3 ? 1 : 0;
  if (bpp === 0) {
    throw new Error(`Unsupported PNG colorType: ${colorType}`);
  }

  const stride = width * bpp;
  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const recon = Buffer.allocUnsafe(height * stride);

  let srcPos = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[srcPos++];
    const rowOut = y * stride;
    const prevOut = rowOut - stride;

    for (let x = 0; x < stride; x++) {
      const cur = raw[srcPos++];
      const a = x >= bpp ? recon[rowOut + x - bpp] : 0;
      const b = y > 0 ? recon[prevOut + x] : 0;
      const c = y > 0 && x >= bpp ? recon[prevOut + x - bpp] : 0;
      let val = cur;
      if (filter === 1) val = (cur + a) & 0xff;
      else if (filter === 2) val = (cur + b) & 0xff;
      else if (filter === 3) val = (cur + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) val = (cur + paethPredictor(a, b, c)) & 0xff;
      recon[rowOut + x] = val;
    }
  }

  const argb = Buffer.allocUnsafe(width * height * 4);
  const pixelCount = width * height;
  if (colorType === 6) {
    for (let i = 0; i < pixelCount; i++) {
      const s = i * 4;
      const r = recon[s];
      const g = recon[s + 1];
      const b = recon[s + 2];
      const a = recon[s + 3];
      if (a === 255) {
        argb[s] = 255;
        argb[s + 1] = r;
        argb[s + 2] = g;
        argb[s + 3] = b;
      } else if (a === 0) {
        argb[s] = 0;
        argb[s + 1] = 0;
        argb[s + 2] = 0;
        argb[s + 3] = 0;
      } else {
        argb[s] = a;
        argb[s + 1] = ((r * a + 127) / 255) | 0;
        argb[s + 2] = ((g * a + 127) / 255) | 0;
        argb[s + 3] = ((b * a + 127) / 255) | 0;
      }
    }
  } else if (colorType === 2) {
    for (let i = 0; i < pixelCount; i++) {
      const s = i * 3;
      const d = i * 4;
      argb[d] = 255;
      argb[d + 1] = recon[s];
      argb[d + 2] = recon[s + 1];
      argb[d + 3] = recon[s + 2];
    }
  } else if (colorType === 3 && palette) {
    for (let i = 0; i < pixelCount; i++) {
      const idx = recon[i];
      const pIdx = idx * 3;
      const d = i * 4;
      const r = palette[pIdx] ?? 0;
      const g = palette[pIdx + 1] ?? 0;
      const b = palette[pIdx + 2] ?? 0;
      const a = trns && idx < trns.length ? trns[idx] : 255;
      argb[d] = a;
      argb[d + 1] = a === 255 ? r : ((r * a + 127) / 255) | 0;
      argb[d + 2] = a === 255 ? g : ((g * a + 127) / 255) | 0;
      argb[d + 3] = a === 255 ? b : ((b * a + 127) / 255) | 0;
    }
  } else {
    throw new Error('Missing PNG PLTE chunk for indexed image');
  }

  const header = Buffer.allocUnsafe(8);
  RAW_MAGIC.copy(header, 0);
  header.writeUInt16BE(width, 4);
  header.writeUInt16BE(height, 6);
  const compressed = zlib.deflateSync(argb, { level: 3 });
  return Buffer.concat([header, compressed]);
}
