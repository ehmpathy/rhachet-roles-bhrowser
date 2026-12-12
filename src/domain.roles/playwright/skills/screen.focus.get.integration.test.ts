import { type ChildProcess, spawn } from 'child_process';
import * as fs from 'fs';
import * as net from 'net';
import * as os from 'os';
import * as path from 'path';
import { given, then, useBeforeAll, when } from 'test-fns';

import { asSkillExecCmd } from './.test/infra/asSkillExecCmd';
import {
  asStableSnapshot,
  type RhxResult,
  SKILLS_DIR,
  skillNoThrow,
} from './.test/infra/browser';
import {
  genFakeHostScreen,
  genPathWithout,
  getMappedWindowNamesWhen,
} from './.test/infra/display';

/**
 * .what = cast a read's output to a snapshot that stays equal across runs
 * .why = x window ids and the fake screen's display number change per run; the name
 *        hashes are pinned by explicit assertions (shape, no name shown, equal across reads),
 *        so the snapshot shows where each sits, not its value
 */
const asFocusSnapshot = (output: string): string =>
  asStableSnapshot(output)
    .replace(/0x[0-9a-f]+/g, '0xID')
    .replace(/name#[0-9a-f]{8}/g, 'name#HASH')
    .replace(/x11: :\d+/g, 'x11: :N')
    .replace(/--display :\d+/g, '--display :N');

/**
 * .what = encode text as a wayland wire string: length, bytes, a nul, padded to 4
 * .why = the fake compositor speaks the same wire the skill reads
 */
const asWireString = (text: string): Buffer => {
  const raw = Buffer.concat([Buffer.from(text, 'utf-8'), Buffer.from([0])]);
  const pad = Buffer.alloc((4 - (raw.length % 4)) % 4);
  const length = Buffer.alloc(4);
  length.writeUInt32LE(raw.length);
  return Buffer.concat([length, raw, pad]);
};

/**
 * .what = encode one wayland message: object id, size << 16 | opcode, then the body
 */
const asWireMessage = (input: {
  objectId: number;
  opcode: number;
  body: Buffer;
}): Buffer => {
  const header = Buffer.alloc(8);
  header.writeUInt32LE(input.objectId, 0);
  header.writeUInt32LE(((8 + input.body.length) << 16) | input.opcode, 4);
  return Buffer.concat([header, input.body]);
};

// named transformer: one or more little-endian uint32 values as a buffer
const asUint32s = (...values: number[]): Buffer => {
  const buffer = Buffer.alloc(4 * values.length);
  values.forEach((value, index) => buffer.writeUInt32LE(value, 4 * index));
  return buffer;
};

/**
 * .what = start a fake wayland compositor on a unix socket in a temp runtime dir
 * .why = proves the wayland read with no real desktop: it serves the registry, the
 *        ext toplevel list, and the cosmic info flags, for the windows a case names
 * .note = a globals list with neither protocol stands in for a compositor this read cannot speak to
 */
const genFakeCompositor = async (input: {
  globals: { interface: string; version: number }[];
  windows: { appId: string; title: string; activated: boolean }[];
}): Promise<{
  runtimeDir: string;
  waylandDisplay: string;
  stop: () => void;
}> => {
  const runtimeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wl-'));
  const waylandDisplay = 'wayland-fake';
  const handleIds = Array.from(
    { length: input.windows.length },
    (_, index) => 0xff000001 + index,
  );
  const server = net.createServer((socket) => {
    const ids = { registry: 0, list: 0, info: 0 };
    let unread = Buffer.alloc(0);
    const send = (objectId: number, opcode: number, body: Buffer) =>
      socket.write(asWireMessage({ objectId, opcode, body }));
    const onMessage = (objectId: number, opcode: number, body: Buffer) => {
      // wl_display.sync → wl_callback.done
      if (objectId === 1 && opcode === 0) {
        send(body.readUInt32LE(0), 0, asUint32s(1));
        return;
      }
      // wl_display.get_registry → one wl_registry.global per offered interface
      if (objectId === 1 && opcode === 1) {
        ids.registry = body.readUInt32LE(0);
        input.globals.forEach((global, index) =>
          send(
            ids.registry,
            0,
            Buffer.concat([
              asUint32s(index + 1),
              asWireString(global.interface),
              asUint32s(global.version),
            ]),
          ),
        );
        return;
      }
      // wl_registry.bind → note the new id; the list pushes each window at once
      if (objectId === ids.registry && opcode === 0) {
        const nameLength = body.readUInt32LE(4);
        const interfaceName = body
          .subarray(8, 8 + nameLength - 1)
          .toString('utf-8');
        const newId = body.readUInt32LE(
          8 + nameLength + ((4 - (nameLength % 4)) % 4) + 4,
        );
        if (interfaceName === 'zcosmic_toplevel_info_v1') ids.info = newId;
        if (interfaceName !== 'ext_foreign_toplevel_list_v1') return;
        ids.list = newId;
        input.windows.forEach((window, index) => {
          send(ids.list, 0, asUint32s(handleIds[index]!));
          send(handleIds[index]!, 2, asWireString(window.title));
          send(handleIds[index]!, 3, asWireString(window.appId));
        });
        return;
      }
      // zcosmic_toplevel_info_v1.get_cosmic_toplevel → the window's flags
      if (objectId === ids.info && opcode === 1) {
        const cosmicId = body.readUInt32LE(0);
        const window = input.windows[handleIds.indexOf(body.readUInt32LE(4))];
        const codes = window?.activated ? [2] : [];
        send(
          cosmicId,
          8,
          Buffer.concat([asUint32s(4 * codes.length), asUint32s(...codes)]),
        );
      }
    };
    socket.on('data', (chunk: Buffer) => {
      unread = Buffer.concat([unread, chunk]);
      while (unread.length >= 8) {
        const size = unread.readUInt32LE(4) >> 16;
        if (unread.length < size) return;
        onMessage(
          unread.readUInt32LE(0),
          unread.readUInt32LE(4) & 0xffff,
          unread.subarray(8, size),
        );
        unread = unread.subarray(size);
      }
    });
  });
  await new Promise<void>((settle) =>
    server.listen(path.join(runtimeDir, waylandDisplay), () => settle()),
  );
  return { runtimeDir, waylandDisplay, stop: () => server.close() };
};

/**
 * .what = run the skill in the background, so a fake compositor in this process can answer it
 * .why = a sync spawn blocks the event loop, and the compositor would never reply
 */
const skillAgainstCompositor = (input: {
  cmd: string;
  runtimeDir: string;
  waylandDisplay: string;
}): Promise<RhxResult> =>
  new Promise((settle) => {
    const child = spawn(
      'bash',
      ['-c', asSkillExecCmd({ cmd: input.cmd, skillsDir: SKILLS_DIR })],
      {
        env: {
          ...process.env,
          DISPLAY: '',
          WAYLAND_DISPLAY: input.waylandDisplay,
          XDG_RUNTIME_DIR: input.runtimeDir,
        },
      },
    );
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    child.stdout.on('data', (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => stderr.push(chunk));
    child.on('close', (code) => {
      const out = Buffer.concat(stdout).toString('utf-8');
      const err = Buffer.concat(stderr).toString('utf-8');
      settle({
        stdout: out,
        stderr: err,
        combined: `${out}${err}`,
        exitCode: code ?? 1,
      });
    });
  });

describe('screen.focus.get', () => {
  given('[case1] an X screen that draws no window', () => {
    const screen = useBeforeAll(async () => genFakeHostScreen());
    afterAll(() => screen.stop());

    when('[t0] the read runs against it', () => {
      then('it names no active window and zero viewable windows', () => {
        const result = skillNoThrow(
          `screen.focus.get --display ${screen.display}`,
        );
        expect(result.exitCode).toBe(0);
        expect(result.stdout).toContain('📽️ screen.focus.get');
        expect(result.stdout).toContain('active: none');
        expect(result.stdout).toContain('viewable windows: 0');
        expect(result.stdout).not.toContain('wayland');
        expect(asFocusSnapshot(result.stdout)).toMatchSnapshot('stdout');
      });
    });
  });

  given('[case2] an X screen that draws one named window', () => {
    const windowName = 'focus-test-private-name';
    const screen = useBeforeAll(async () => genFakeHostScreen());
    const viewer = useBeforeAll(async (): Promise<{ child: ChildProcess }> => {
      const child = spawn('xmessage', ['-title', windowName, 'hi'], {
        env: { ...process.env, DISPLAY: screen.display },
        stdio: 'ignore',
      });
      await getMappedWindowNamesWhen({
        display: screen.display,
        auth: null,
        fits: (names) => names.includes(windowName),
      });
      return { child };
    });
    afterAll(() => {
      viewer.child.kill('SIGTERM');
      screen.stop();
    });

    when('[t0] the read runs with no flag', () => {
      then('it counts the window and shows its name only as a hash', () => {
        const result = skillNoThrow(
          `screen.focus.get --display ${screen.display}`,
        );
        expect(result.exitCode).toBe(0);
        expect(result.stdout).toContain('viewable windows: 1');
        expect(result.stdout).toMatch(/0x[0-9a-f]+ name#[0-9a-f]{8}/);
        expect(result.stdout).not.toContain(windowName);
        expect(asFocusSnapshot(result.stdout)).toMatchSnapshot('stdout');
      });

      then('two reads of an unchanged screen are equal', () => {
        const first = skillNoThrow(
          `screen.focus.get --display ${screen.display}`,
        );
        const second = skillNoThrow(
          `screen.focus.get --display ${screen.display}`,
        );
        expect(second.stdout).toEqual(first.stdout);
      });
    });

    when('[t1] the read runs with --names', () => {
      then('it shows the window name', () => {
        const result = skillNoThrow(
          `screen.focus.get --display ${screen.display} --names`,
        );
        expect(result.exitCode).toBe(0);
        expect(result.stdout).toContain(windowName);
        expect(result.stdout).not.toContain('name#');
      });
    });
  });

  given('[case3] a wayland compositor with two windows, one activated', () => {
    const compositor = useBeforeAll(async () =>
      genFakeCompositor({
        globals: [
          { interface: 'ext_foreign_toplevel_list_v1', version: 1 },
          { interface: 'zcosmic_toplevel_info_v1', version: 3 },
        ],
        windows: [
          {
            appId: 'org.example.editor',
            title: 'notes — private',
            activated: true,
          },
          {
            appId: 'org.example.term',
            title: 'shell — private',
            activated: false,
          },
        ],
      }),
    );
    afterAll(() => compositor.stop());

    when('[t0] the read runs with no flag', () => {
      const result = useBeforeAll(async () =>
        skillAgainstCompositor({ cmd: 'screen.focus.get', ...compositor }),
      );

      then(
        'it names the activated window and counts both, names hashed',
        () => {
          expect(result.exitCode).toBe(0);
          expect(result.stdout).toContain('wayland: wayland-fake');
          expect(result.stdout).toMatch(/activated: name#[0-9a-f]{8}\n/);
          expect(result.stdout).toContain('toplevel windows: 2');
          expect(result.stdout).toContain('[activated]');
          expect(result.stdout).not.toContain('private');
          expect(result.stdout).not.toContain('x11:');
          expect(asFocusSnapshot(result.stdout)).toMatchSnapshot('stdout');
        },
      );
    });

    when('[t1] the read runs with --names', () => {
      const result = useBeforeAll(async () =>
        skillAgainstCompositor({
          cmd: 'screen.focus.get --names',
          ...compositor,
        }),
      );

      then('it names the activated window in full', () => {
        expect(result.exitCode).toBe(0);
        expect(result.stdout).toContain(
          'activated: org.example.editor — notes — private',
        );
        expect(result.stdout).toContain(
          'org.example.term — shell — private []',
        );
      });
    });
  });

  given(
    '[case4] a wayland compositor that offers neither window-list protocol',
    () => {
      const compositor = useBeforeAll(async () =>
        genFakeCompositor({
          globals: [{ interface: 'wl_seat', version: 7 }],
          windows: [],
        }),
      );
      afterAll(() => compositor.stop());

      when('[t0] the read runs', () => {
        const result = useBeforeAll(async () =>
          skillAgainstCompositor({ cmd: 'screen.focus.get', ...compositor }),
        );

        then('it exits 2 and names the absent protocols', () => {
          expect(result.exitCode).toBe(2);
          expect(result.stderr).toContain(
            '✋ ConstraintError: the compositor offers no window-list protocol this read speaks',
          );
          expect(result.stderr).toContain(
            'absent: ext_foreign_toplevel_list_v1, zcosmic_toplevel_info_v1',
          );
          expect(asFocusSnapshot(result.stderr)).toMatchSnapshot('stderr');
        });
      });
    },
  );

  given('[case5] no screen at all', () => {
    when('[t0] the read runs with neither DISPLAY nor WAYLAND_DISPLAY', () => {
      then('it exits 2 and names how to point it at a screen', () => {
        const result = skillNoThrow('screen.focus.get');
        expect(result.exitCode).toBe(2);
        expect(result.stdout).toEqual('');
        expect(result.stderr).toContain(
          '✋ ConstraintError: no screen to read',
        );
        expect(result.stderr).toContain('rhx screen.focus.get --display :1');
      });
    });
  });

  given('[case6] an X screen that does not answer', () => {
    when('[t0] the read runs against it', () => {
      then('it exits 2 before any output', () => {
        const result = skillNoThrow('screen.focus.get --display :97');
        expect(result.exitCode).toBe(2);
        expect(result.stdout).toEqual('');
        expect(result.stderr).toContain(
          '✋ ConstraintError: the X screen :97 does not answer',
        );
      });
    });
  });

  given('[case7] a host with no x11-utils', () => {
    const screen = useBeforeAll(async () => genFakeHostScreen());
    afterAll(() => screen.stop());

    when('[t0] the read runs with xprop absent from PATH', () => {
      then('it exits 2 and names the package to install', () => {
        const result = skillNoThrow(
          `screen.focus.get --display ${screen.display}`,
          {
            PATH: genPathWithout({ absent: ['xprop'] }),
          },
        );
        expect(result.exitCode).toBe(2);
        expect(result.stderr).toContain(
          '✋ ConstraintError: xprop or xwininfo not found',
        );
        expect(result.stderr).toContain('sudo apt-get install x11-utils');
        expect(asFocusSnapshot(result.stderr)).toMatchSnapshot('stderr');
      });
    });
  });

  given('[case8] a live process launched toward a screen', () => {
    // .note = the process rides inside an object: useBeforeAll wraps what it returns, and a
    //         bare ChildProcess loses its methods through that wrap
    const sleeper = useBeforeAll(
      async (): Promise<{ child: ChildProcess }> => ({
        child: spawn('sleep', ['30'], {
          // .note = every channel the read names is pinned, so the snapshot carries no host value (a uid, a socket path)
          env: {
            ...process.env,
            DISPLAY: ':42',
            WAYLAND_DISPLAY: '',
            DBUS_SESSION_BUS_ADDRESS: 'unix:path=/nonexistent/bus-of-case8',
            XAUTHORITY: '',
          },
          stdio: 'ignore',
        }),
      }),
    );
    afterAll(() => sleeper.child.kill('SIGTERM'));

    when('[t0] the read runs with --pid', () => {
      then('it names the screen that process was launched toward', () => {
        const result = skillNoThrow(
          `screen.focus.get --pid ${sleeper.child.pid}`,
        );
        expect(result.exitCode).toBe(0);
        expect(result.stdout).toContain('DISPLAY: :42');
        expect(result.stdout).toContain('WAYLAND_DISPLAY: (unset)');
        expect(result.stdout).toContain('ozone: (unset)');
        expect(
          asFocusSnapshot(result.stdout).replaceAll(
            String(sleeper.child.pid),
            'PID',
          ),
        ).toMatchSnapshot('stdout');
      });
    });

    when('[t1] the read runs with --pid of no live process', () => {
      then('it exits 2 and names where to find a pid', () => {
        const result = skillNoThrow('screen.focus.get --pid 999999999');
        expect(result.exitCode).toBe(2);
        expect(result.stderr).toContain(
          '✋ ConstraintError: no readable process 999999999',
        );
        expect(asFocusSnapshot(result.stderr)).toMatchSnapshot('stderr');
      });
    });
  });

  given('[case9] an unknown flag', () => {
    when('[t0] the read runs with it', () => {
      then('it exits 2 and points at --help', () => {
        const result = skillNoThrow('screen.focus.get --to shown');
        expect(result.exitCode).toBe(2);
        expect(result.stderr).toContain(
          '✋ ConstraintError: unknown flag: --to',
        );
        expect(result.stderr).toContain('rhx screen.focus.get --help');
      });
    });
  });

  given('[case10] a request for help', () => {
    when('[t0] the read runs with --help', () => {
      then('it shows usage, each flag, and the proof recipe', () => {
        const result = skillNoThrow('screen.focus.get --help');
        expect(result.exitCode).toBe(0);
        expect(result.stdout).toContain(
          'screen.focus.get [--display :N] [--names] | --pid PID',
        );
        expect(result.stdout).toContain('equal reads = no theft');
        expect(asFocusSnapshot(result.stdout)).toMatchSnapshot('stdout');
      });
    });
  });
});
