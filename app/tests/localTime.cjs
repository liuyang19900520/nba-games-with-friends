const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const path = require('node:path')
const { test } = require('node:test')

const FMT_PATH = path.join(__dirname, '..', 'src', 'lib', 'fmt.ts')

function runInTz(tz, expr) {
  const script = `
    const fs = require('node:fs');
    const path = require('node:path');
    const Module = require('node:module');
    const ts = require('typescript');
    const filename = ${JSON.stringify(FMT_PATH)};
    const src = fs.readFileSync(filename, 'utf8')
      .replace("import { getLang } from './i18n'", "const getLang = () => 'zh'");
    const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019 } }).outputText;
    const mod = new Module(filename, module);
    mod.filename = filename;
    mod.paths = Module._nodeModulePaths(path.dirname(filename));
    mod._compile(js, filename);
    const fmt = mod.exports;
    const result = (${expr})(fmt);
    process.stdout.write(JSON.stringify(result));
  `
  const out = execFileSync(process.execPath, ['-e', script], {
    env: { ...process.env, TZ: tz },
    encoding: 'utf8',
  })
  return JSON.parse(out)
}

test('Asia/Tokyo (UTC+9): ET 2026-12-16 slate maps consistently to local 2026-12-17 and 09:00 tipoff', () => {
  const res = runInTz('Asia/Tokyo', (fmt) => {
    const games = [
      { start_time: '2026-12-17T00:00:00.000Z' },
      { start_time: '2026-12-17T02:30:00.000Z' },
    ]
    const span = fmt.slateLocalSpan('2026-12-16', games)
    return {
      withGames: span,
      shortWithGames: fmt.slateLocalShort('2026-12-16', games),
      fallbackWinter: fmt.slateLocalDate('2026-12-16'),
      fallbackSummerDst: fmt.slateLocalDate('2026-06-15'),
      tipSameDay: fmt.smartLocalTipoff('2026-12-17T00:00:00.000Z', span.primary),
      fullDt: fmt.localDateTimeFull('2026-12-17T00:00:00.000Z'),
      tzLabel: fmt.localTimeZoneLabel(),
    }
  })
  assert.equal(res.withGames.primary, '2026-12-17')
  assert.equal(res.withGames.spansTwoDays, false)
  assert.equal(res.shortWithGames, '12/17')
  assert.equal(res.fallbackWinter, '2026-12-17')
  assert.equal(res.fallbackSummerDst, '2026-06-16')
  assert.equal(res.tipSameDay, '09:00')
  assert.equal(res.fullDt, '2026-12-17 09:00')
  assert.equal(res.tzLabel, 'Asia/Tokyo')
})

test('Asia/Shanghai (UTC+8): ET 2026-12-16 slate maps to local 2026-12-17 and 08:00 tipoff', () => {
  const res = runInTz('Asia/Shanghai', (fmt) => {
    const games = [{ start_time: '2026-12-17T00:00:00.000Z' }]
    const localDay = fmt.slateLocalDate('2026-12-16', games)
    return {
      localDay,
      fallbackWinter: fmt.slateLocalDate('2026-12-16'),
      fallbackSummerDst: fmt.slateLocalDate('2026-06-15'),
      tipSameDay: fmt.smartLocalTipoff('2026-12-17T00:00:00.000Z', localDay),
      fullDt: fmt.localDateTimeFull('2026-12-17T00:00:00.000Z'),
    }
  })
  assert.equal(res.localDay, '2026-12-17')
  assert.equal(res.fallbackWinter, '2026-12-17')
  assert.equal(res.fallbackSummerDst, '2026-06-16')
  assert.equal(res.tipSameDay, '08:00')
  assert.equal(res.fullDt, '2026-12-17 08:00')
})

test('America/Los_Angeles (UTC-8/UTC-7): ET 2026-12-16 slate maps to local 2026-12-16 and 16:00 tipoff', () => {
  const res = runInTz('America/Los_Angeles', (fmt) => {
    const games = [
      { start_time: '2026-12-17T00:00:00.000Z' },
      { start_time: '2026-12-17T02:30:00.000Z' },
    ]
    const localDay = fmt.slateLocalDate('2026-12-16', games)
    return {
      localDay,
      short: fmt.slateLocalShort('2026-12-16', games),
      fallbackWinter: fmt.slateLocalDate('2026-12-16'),
      fallbackSummerDst: fmt.slateLocalDate('2026-06-15'),
      tipSameDay: fmt.smartLocalTipoff('2026-12-17T00:00:00.000Z', localDay),
      fullDt: fmt.localDateTimeFull('2026-12-17T00:00:00.000Z'),
    }
  })
  assert.equal(res.localDay, '2026-12-16')
  assert.equal(res.short, '12/16')
  assert.equal(res.fallbackWinter, '2026-12-16')
  assert.equal(res.fallbackSummerDst, '2026-06-15')
  assert.equal(res.tipSameDay, '16:00')
  assert.equal(res.fullDt, '2026-12-16 16:00')
})

test('Europe/London (UTC+0): Sunday matinee + evening slate spans 12/20–12/21 and prefixes cross-day tipoff', () => {
  const res = runInTz('Europe/London', (fmt) => {
    const games = [
      { start_time: '2026-12-20T20:00:00.000Z' },
      { start_time: '2026-12-21T00:00:00.000Z' },
      { start_time: '2026-12-21T01:00:00.000Z' },
    ]
    const span = fmt.slateLocalSpan('2026-12-20', games)
    return {
      span,
      short: fmt.slateLocalShort('2026-12-20', games),
      earlyTip: fmt.smartLocalTipoff('2026-12-20T20:00:00.000Z', span.primary),
      lateTip: fmt.smartLocalTipoff('2026-12-21T01:00:00.000Z', span.primary),
    }
  })
  assert.equal(res.span.primary, '2026-12-21')
  assert.equal(res.span.min, '2026-12-20')
  assert.equal(res.span.max, '2026-12-21')
  assert.equal(res.span.spansTwoDays, true)
  assert.equal(res.short, '12/20–12/21')
  assert.equal(res.earlyTip, '12/20 20:00')
  assert.equal(res.lateTip, '01:00')
})
