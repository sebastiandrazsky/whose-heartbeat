#!/usr/bin/env node
// One command that says whether this release is complete and true to its evidence.
//   node scripts/verify.mjs                      everything except the video
//   node scripts/verify.mjs --video path.mp4     everything, as used for the final release
//   node scripts/verify.mjs --self-test          proves that the checks on files, numbers, texts and video fail on broken input
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const option = (name) => {
  const i = args.indexOf(name);
  return i < 0 ? null : (args[i + 1] ?? '');
};
const LIMIT = { shortest: 120, longest: 180 };

/** Figures the page may name without a result of this project: limits that are part of a rule, and what other authors published. The page links their papers beside them. */
const FROM_OTHERS = [
  ...['80%', '1%', '95 of 100'], // rules: what "not the baby" means in the printed record, the share of false flags, the ranges
  ...['53%', '16%', '61%', '93%'], // the network from Lille and two experts, doi 10.3390/bios12090691
  '13 of 34', // Canadian legal cases
  ...['721 of 1,313', '55%', '2.7%'], // the hospital in Ottawa, doi 10.1016/S1701-2163(15)30408-4
];
const json = (root, path) => JSON.parse(readFileSync(join(root, path), 'utf8'));
const at = (object, path) => path.split('/').reduce((o, k) => (o === undefined ? undefined : o[k]), object);
/** "1-a" is the rest up to all, "a+b" a sum, anything else a path into the results. */
const worth = (o, p) =>
  p.includes('+')
    ? p.split('+').reduce((n, q) => n + worth(o, q), 0)
    : p.startsWith('1-')
      ? 1 - worth(o, p.slice(2))
      : at(o, p);
const need = (ok, why) => {
  if (!ok) throw new Error(why);
};

function run(command, argv, cwd) {
  return new Promise((done, fail) => {
    const p = spawn(command, argv, {
      cwd,
      env: { ...process.env, CI: '1', FORCE_COLOR: '0' },
    });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('error', fail);
    p.on('close', (code) => {
      out = out.replace(/\x1b\[[0-9;]*m/g, '');
      return code === 0
        ? done(out)
        : fail(
            new Error(
              `${command} ${argv.join(' ')} ended with ${code}\n${out.split('\n').slice(-25).join('\n')}`,
            ),
          );
    });
  });
}

/** Checks on files only. They run on any folder, which is how the self-test feeds them broken copies. */
const files = {
  'evidence files are present': (root) => {
    for (const f of [
      'results/test.json',
      'results/dev.json',
      'results/scoring_log.txt',
      'pipeline/policy.json',
      'pipeline/splits.json',
      'docs/PROTOCOL.md',
      'claims.json',
      'LICENSE',
      'README.md',
    ])
      need(existsSync(join(root, f)), `${f} is missing`);
    const test = json(root, 'results/test.json');
    need(test.births === 50, 'the locked test must cover all 50 births');
    const runs = readFileSync(join(root, 'results/scoring_log.txt'), 'utf8')
      .split('\n')
      .filter((l) => / test |locked births/.test(l));
    // Later runs outside the plan: two opponents, their stored repeat, the parts of the one result, and the answers to slow hearts. PROTOCOL.md tells them, and there may be no other kind.
    const later = [
        /two opponents.*outside the plan/,
        /opponents \(.*repeats the unplanned run.*model unchanged\)/,
        /parts of the one result \(outside the plan.*model unchanged\)/,
        /answers to slow hearts \(outside the plan.*model unchanged\)/,
      ],
      scored = runs.filter((l) => !later.some((r) => r.test(l)));
    for (const r of later)
      need(
        runs.some((l) => r.test(l)),
        `a later run is not in the log: ${r.source}`,
      );
    need(scored.length === 1, `the locked births were scored ${scored.length} times instead of once`);
    need(scored[0].startsWith(test.scored_at), 'the saved result is not from the logged scoring run');
  },
  'the demo ships the thresholds and results that were tested': (root) => {
    const policy = json(root, 'pipeline/policy.json'),
      tested = json(root, 'results/test.json');
    need(
      JSON.stringify(tested.policy) === JSON.stringify(policy),
      'results were scored with other thresholds than policy.json',
    );
    need(
      JSON.stringify(json(root, 'web/public/data/library.json').policy) === JSON.stringify(policy),
      'the demo uses other thresholds than policy.json',
    );
    for (const f of [
      'test',
      'opponents',
      'experiments',
      'published_network',
      'counts',
      'ordinary',
      'dev_short_memory',
      'ordinary_test',
      'opponents_test',
      'sensors',
      'slow_hearts',
    ])
      need(
        readFileSync(join(root, `web/public/data/${f}.json`), 'utf8') ===
          readFileSync(join(root, `results/${f}.json`), 'utf8'),
        `the evidence page shows other numbers than results/${f}.json`,
      );
  },
  'the demo ships complete networks and recordings': (root) => {
    const m = json(root, 'web/public/data/model.json'),
      weights = readFileSync(join(root, 'web/public/data/model.bin'));
    need(
      m.count === 6 && weights.length === m.stride * m.count * 4,
      'model.bin does not hold six complete networks',
    );
    const lib = json(root, 'web/public/data/library.json');
    need(lib.cases.length >= 5 && lib.clips.length >= 10, 'the cases or the archive are too small');
    for (const c of lib.clips) {
      need(existsSync(join(root, 'web/public/data/clips', c.file)), `${c.file} is missing`);
      need(
        readFileSync(join(root, 'web/public/data/clips', c.file)).readUInt32LE(0) === 0,
        `${c.file} still holds its recording time`,
      );
    }
    const locked = new Map(
      json(root, 'pipeline/splits.json')
        .births.filter((b) => b.role === 'test')
        .map((b) => [b.id, b.fold]),
    );
    need(
      lib.clips.every((c) => locked.has(c.birth)),
      'the demo contains a birth that was used to design the model',
    );
    need(
      lib.clips.every((c) => locked.get(c.birth) === c.model),
      'a recording in the demo is judged by a network that was trained on it',
    );
    for (const c of lib.cases) {
      const file = readFileSync(join(root, 'web/public/data/clips', `${c.clip}.fhrm`));
      let far = 0,
        near = 0;
      for (let i = c.at * 4; i < c.at * 4 + 4; i++) {
        const belt = file.readUInt16LE(4 + i * 8) / 4,
          baby = file.readUInt16LE(6 + i * 8) / 4;
        if (belt && baby) {
          if (Math.abs(belt - baby) > 20) far++;
          else if (Math.abs(belt - baby) < 8) near++;
        }
      }
      need(c.wrong ? far >= 3 : near >= 3, `the case "${c.name}" is not what the electrode says`); // the truth rule asks for three of the four samples
    }
    need(
      weights.some((b) => b !== 0),
      'the networks are empty',
    );
  },
  'every number in the texts matches the results': (root) => {
    const results = Object.fromEntries(
        [
          'test',
          'dev',
          'opponents',
          'experiments',
          'dev_short_memory',
          'published_network',
          'counts',
          'ordinary',
          'ordinary_test',
          'opponents_test',
          'sensors',
          'slow_hearts',
          'demo_list',
          'early_networks',
        ].map((n) => [n, json(root, `results/${n}.json`)]),
      ),
      claims = json(root, 'claims.json'),
      covered = {};
    need(claims.length >= 8, 'claims.json lists too few numbers');
    for (const c of claims) {
      // The whole sentence is filled again from the results and must stand in the text like that.
      const values = c.from.map((p) => {
        const v = worth(results, p);
        need(typeof v === 'number', `${p} does not exist in the results`);
        return v;
      });
      let k = 0;
      const text = c.as.replace(/\{%\}|\{\.%\}|\{n\}/g, (m) => {
        const v = values[k++];
        return m === '{%}'
          ? String(Math.round(v * 100))
          : m === '{n}'
            ? Math.round(v).toLocaleString('en-GB')
            : (v * 100).toFixed(1);
      });
      need(k === values.length, `the claim "${c.as}" has ${values.length} numbers and ${k} places for them`);
      for (const f of c.in) {
        need(readFileSync(join(root, f), 'utf8').includes(text), `${f} does not say "${text}"`);
        (covered[f] ??= []).push(text);
      }
    }
    // A percentage in the README or on the method page that stands outside every claim could be anything. A sentence that links its paper is covered by the paper.
    for (const page of ['README.md', 'docs/METHOD.md']) {
      const loose = [
        ...covered[page]
          .sort((a, b) => b.length - a.length)
          .reduce((rest, claim) => rest.replaceAll(claim, ''), readFileSync(join(root, page), 'utf8'))
          .split(/(?<=\.\)?) |\n/)
          .filter((t) => !t.includes('https://doi.org/'))
          .join(' ')
          .replace(/\]\([^)]*\)/g, ']') // the %20 in a web address is no percentage
          .matchAll(/\d+(?:\.\d+)?%/g),
      ].map((m) => m[0]);
      need(!loose.length, `${page} has percentages without evidence: ${loose.join(', ')}`);
    }
    // The page fills its figures from the same files. One typed into a sentence would keep its old value when the result changes.
    const typed = readdirSync(join(root, 'web/src/ui')).flatMap((f) =>
      [
        ...readFileSync(join(root, 'web/src/ui', f), 'utf8')
          .replace(/^\s*\/\/.*$|\/\*[\s\S]*?\*\//gm, '')
          .matchAll(/[a-z,.:] (\d[\d.,]*(?:%| of (?:the )?\d[\d,]*))/gi),
      ]
        .map((m) => m[1])
        .filter((figure) => !FROM_OTHERS.includes(figure))
        .map((figure) => `${figure} in ${f}`),
    );
    need(!typed.length, `figures typed into the page instead of taken from results/: ${typed.join(', ')}`);
  },
  'the texts name the prior work and the limits': (root) => {
    const readme = readFileSync(join(root, 'README.md'), 'utf8');
    for (const word of [
      'Boudet',
      '10.3390/bios12090691',
      'not a medical device',
      'one hospital',
      'nothing to connect',
    ])
      need(readme.toLowerCase().includes(word.toLowerCase()), `README.md does not mention "${word}"`);
    const open = readme.match(/LINK_[A-Z]+|[A-Z]+_BLOCK|\d?XX\b/);
    need(!open, `README.md still has the placeholder ${open?.[0]}`);
    const pages = ['README.md', ...readdirSync(join(root, 'docs')).map((f) => `docs/${f}`)].filter((f) =>
      f.endsWith('.md'),
    );
    for (const page of pages)
      for (const [, link] of readFileSync(join(root, page), 'utf8').matchAll(/\]\((?!https?:)([^)\s]+)\)/g)) {
        const [path, part] = link.split('#');
        const file = path ? join(root, page, '..', decodeURI(path)) : join(root, page);
        need(existsSync(file), `${page} points to ${link}, which does not exist`);
        if (part) need(headings(file).includes(part), `${page} points to ${link}, which is no heading there`);
      }
  },
};

/** The addresses GitHub gives to the headings of a page. */
function headings(file) {
  return [...readFileSync(file, 'utf8').matchAll(/^#+ (.+)$/gm)].map(([, h]) =>
    h
      .toLowerCase()
      .replace(/[^\p{L}\p{N} _-]/gu, '')
      .replaceAll(' ', '-'),
  );
}

function video(path) {
  need(path && existsSync(path), 'the demo video is missing');
  const p = spawnSync(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height', '-of', 'json', path],
    { encoding: 'utf8' },
  );
  need(p.status === 0, 'the video cannot be read');
  const info = JSON.parse(p.stdout),
    seconds = Number(info.format.duration),
    kinds = info.streams.map((s) => s.codec_type);
  need(seconds <= LIMIT.longest, `the video is ${seconds.toFixed(1)} s, over the ${LIMIT.longest} s limit`);
  need(seconds >= LIMIT.shortest, `the video is only ${seconds.toFixed(1)} s`);
  need(kinds.includes('audio') && kinds.includes('video'), 'the video needs picture and sound');
  const full = spawnSync('ffmpeg', ['-v', 'error', '-i', path, '-f', 'null', '-'], { encoding: 'utf8' });
  need(full.status === 0 && !full.stderr.trim(), 'the video does not decode to the end');
  return `${seconds.toFixed(1)} s, sha256 ${createHash('sha256').update(readFileSync(path)).digest('hex').slice(0, 12)}`;
}

async function repository() {
  const list = (await run('git', ['ls-files'], ROOT)).trim().split('\n');
  // PRIVATE_NAMES=a,b adds further names to look for.
  const more = (process.env.PRIVATE_NAMES ?? '').split(',').filter(Boolean);
  const names = ['.env', 'vault/', 'private/', ...more];
  const bad = list.filter((f) => names.some((n) => f.toLowerCase().includes(n)));
  need(!bad.length, `private files are tracked: ${bad}`);
  const past = (await run('git', ['log', '--all', '--name-only', '--format=%ae'], ROOT)).toLowerCase();
  need(!names.some((n) => past.includes(n)), 'a private file is in the history');
  need(!past.includes('@gmail.com'), 'a private email address is in the history');
  const dirty = (await run('git', ['status', '--porcelain'], ROOT)).trim();
  need(!dirty, `uncommitted changes:\n${dirty}`);
  return (await run('git', ['rev-parse', 'HEAD'], ROOT)).trim();
}

const web = join(ROOT, 'web'),
  pipeline = join(ROOT, 'pipeline');
const commands = [
  ['only public files are committed', repository],
  [
    'data and training tests',
    async () => {
      const o = await run('uv', ['run', '--frozen', 'pytest', '-q', '-rs'], pipeline);
      need(!/skipped/.test(o), 'some tests were skipped. Run `uv run python -m heartbeat.fetch` first');
      return o.trim().split('\n').at(-1);
    },
  ],
  [
    'locked test, scored again from the shipped networks',
    async () =>
      (
        await run(
          'uv',
          ['run', '--frozen', 'python', '-m', 'heartbeat.evaluate', '--role', 'test', '--check'],
          pipeline,
        )
      )
        .trim()
        .split('\n')
        .slice(-2)
        .join(' '),
  ],
  [
    'the demo is identical to a fresh build from the tested networks',
    async () =>
      (await run('uv', ['run', '--frozen', 'python', '-m', 'heartbeat.library', '--check'], pipeline))
        .trim()
        .split('\n')
        .at(-1),
  ],
  [
    'browser unit and parity tests',
    async () => {
      const o = await run('npx', ['vitest', 'run'], web);
      need(!/skipped|todo/.test(o), 'some tests were skipped');
      return /Tests\s+(.*)/.exec(o)?.[1];
    },
  ],
  [
    'production build',
    async () => {
      await run('npm', ['run', 'build'], web);
      return `${readdirSync(join(web, 'dist')).length} entries`;
    },
  ],
  [
    'whole journey in a real browser, no other server, no device',
    async () => {
      const o = await run('npx', ['playwright', 'test'], web);
      need(!/skipped|did not run|flaky/.test(o), 'some journeys were skipped');
      return /\d+ passed.*/.exec(o)?.[0];
    },
  ],
];

async function selfTest() {
  const broken = {
    'evidence files are present': (r) => rmSync(join(r, 'results/test.json')),
    'the demo ships the thresholds and results that were tested': (r) =>
      writeFileSync(join(r, 'pipeline/policy.json'), '{"flag":0.9,"doubt":0.5,"motherSilent":60}'),
    'the demo ships complete networks and recordings': (r) =>
      writeFileSync(join(r, 'web/public/data/model.bin'), Buffer.alloc(1000)),
    'every number in the texts matches the results': (r) => {
      const t = json(r, 'results/test.json');
      t.same_false_flags[0].model_caught = 0.991;
      writeFileSync(join(r, 'results/test.json'), JSON.stringify(t));
    },
    'the texts name the prior work and the limits': (r) =>
      writeFileSync(join(r, 'README.md'), 'This saves every baby.'),
  };
  const edit = (r, f, change) => {
      const o = json(r, f);
      change(o);
      writeFileSync(join(r, f), JSON.stringify(o));
    },
    lib = 'web/public/data/library.json';
  const more = [
    [
      'evidence files are present',
      (r) => {
        const f = join(r, 'results/scoring_log.txt'),
          t = readFileSync(f, 'utf8');
        writeFileSync(f, t + t);
      },
    ],
    [
      'the demo ships complete networks and recordings',
      (r) =>
        edit(r, lib, (l) => {
          l.clips[0].model = (l.clips[0].model + 1) % 5;
        }),
    ],
    [
      'the demo ships complete networks and recordings',
      (r) =>
        edit(r, lib, (l) => {
          l.cases[0].wrong = !l.cases[0].wrong;
        }),
    ],
    [
      'the demo ships complete networks and recordings',
      (r) => {
        const f = join(r, 'web/public/data/model.bin');
        writeFileSync(f, Buffer.alloc(readFileSync(f).length));
      },
    ],
    [
      'every number in the texts matches the results',
      (r) =>
        writeFileSync(
          join(r, 'README.md'),
          `${readFileSync(join(r, 'README.md'), 'utf8')}\nIt finds 99.9% of all mix-ups.`,
        ),
    ],
    [
      'every number in the texts matches the results',
      (r) =>
        writeFileSync(
          join(r, 'web/src/ui/results.ts'),
          `${readFileSync(join(r, 'web/src/ui/results.ts'), 'utf8')}\nconst typed = 'it would be 11 of 58.';`,
        ),
    ],
    [
      'the texts name the prior work and the limits',
      (r) => writeFileSync(join(r, 'README.md'), `${readFileSync(join(r, 'README.md'), 'utf8')}\nLINK_DEMO`),
    ],
    [
      'the texts name the prior work and the limits',
      (r) => rmSync(join(r, 'docs/images'), { recursive: true }),
    ],
  ];
  const BUILT = /(^|\/)(\.git|node_modules|dist|\.venv|__pycache__|test-results)$|^pipeline\/data$/;
  let missed = 0;
  for (const [name, breakIt] of [...Object.entries(broken), ...more]) {
    const copy = mkdtempSync(join(tmpdir(), 'verify-'));
    // Everything a fresh clone holds, for the texts link to files all over the project. Left out is what is built or downloaded.
    cpSync(ROOT, copy, {
      recursive: true,
      filter: (path) => !BUILT.test(relative(ROOT, path)),
    });
    files[name](copy);
    breakIt(copy);
    try {
      files[name](copy);
      missed++;
      console.log(`NOT CAUGHT  ${name}`);
    } catch (e) {
      console.log(`caught      ${name}: ${e.message}`);
    }
    rmSync(copy, { recursive: true });
  }
  const clip = join(mkdtempSync(join(tmpdir(), 'verify-')), 'long.mp4');
  const made = spawnSync('ffmpeg', [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=s=64x64:r=1',
    '-f',
    'lavfi',
    '-i',
    'anullsrc',
    '-t',
    '181',
    clip,
  ]);
  // Without them the long video is never made or never read, and that error would look like a catch.
  need(
    made.status === 0 && spawnSync('ffprobe', ['-version']).status === 0,
    'the self-test needs ffmpeg and ffprobe',
  );
  for (const [label, path] of [
    ['a video over the limit', clip],
    ['a missing video', 'no-such-file.mp4'],
  ]) {
    try {
      video(path);
      missed++;
      console.log(`NOT CAUGHT  ${label}`);
    } catch (e) {
      console.log(`caught      ${label}: ${e.message}`);
    }
  }
  console.log(missed ? `${missed} broken inputs were accepted` : 'Every broken input was refused.');
  return missed;
}

if (args.includes('--self-test')) process.exit((await selfTest()) ? 1 : 0);

let failed = 0;
const report = (name, ok, note, began) => {
  if (!ok) failed++;
  console.log(
    `${ok ? 'ok    ' : 'FAILED'} ${name}${note ? `: ${note}` : ''} (${((Date.now() - began) / 1000).toFixed(0)} s)`,
  );
};
const attempt = async (name, work) => {
  const t = Date.now();
  try {
    report(name, true, await work(), t);
  } catch (e) {
    report(name, false, e.message, t);
  }
};
for (const [name, check] of Object.entries(files)) await attempt(name, () => check(ROOT));
if (args.includes('--video')) await attempt('demo video', () => video(option('--video')));
else console.log('note   the demo video was not checked. Add --video <file> for the final release.');
for (const [name, work] of commands) await attempt(name, work);
console.log(failed ? `\n${failed} checks failed. This is not a release.` : '\nAll checks passed.');
process.exit(failed ? 1 : 0);
