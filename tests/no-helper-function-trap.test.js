import { RuleTester } from 'eslint';
import rule from '../rules/no-helper-function-trap.js';

const tester = new RuleTester({ languageOptions: { ecmaVersion: 2022, sourceType: 'module' } });

tester.run('no-helper-function-trap', rule, {
  valid: [
    // Helper called from a reactive callback, but the inner signal IS keyed.
    `import { signal } from 'kensington';
     function row(item) { const open = signal(false, item.id); return open; }
     const list = items.mapWithKey('id', item => row(item));`,

    // Helper is defined but never reached from any reactive callback.
    `import { signal } from 'kensington';
     function build() { const s = signal(0); return s; }
     const top = build();`,

    // Reactive callback contains no helper calls. Nothing to mark.
    `import { computed } from 'kensington';
     const c = computed(() => 1 + 1);`,

    // Helper called only from non-reactive code.
    `import { signal } from 'kensington';
     function counter() { const s = signal(0); return s; }
     const a = counter();
     const b = counter();`,

    // Inline anonymous arrow inside a computed. The existing rule
    // `no-new-signal-in-computed` catches the lexical case; this rule is for
    // the call-stack case and intentionally doesn't fire here.
    `import { computed, signal } from 'kensington';
     const c = computed(() => { const x = signal(0); return x.get(); });`,

    // Const-assigned arrow helper with a keyed signal.
    `import { computed } from 'kensington';
     const derive = item => item.flag.transform(v => v ? 'on' : 'off', \`\${item.id}-flag\`);
     const list = items.mapWithKey('id', item => derive(item));`,

    // Helper passed to effect() but doesn't create reactive primitives.
    `import { effect } from 'kensington';
     function onSave() { localStorage.setItem('saved', '1'); }
     effect(() => onSave());`,

    `import { signal, computed, t } from 'kensington';
     function renderPage(page) {
       const open = signal(false);
       const label = computed(() => open.get() ? page.title : '');
       return t.section(label);
     }
     state.transform(renderPage);
     const list = items.mapWithKey('id', item => renderPage(item));
     const view = computed(() => renderPage(state.get()));`,

    `import { computed, effect, signal } from 'kensington';
     function render() { return signal(false); }
     effect(() => { computed(() => render()); });`,
  ],

  invalid: [
    {
      code: `import { effect, signal } from 'kensington';
             function tick() { const c = signal(0); c.set(1); }
             effect(() => tick());`,
      errors: [{ messageId: 'helperFunctionTrap' }],
    },
    {
      code: `import { effect, signal, computed } from 'kensington/reactive';
             function allocate() { signal(0, 'ignored'); computed(() => 1); value.transform(x => x); }
             function tick() { allocate(); }
             state.transform(allocate);
             effect(tick);`,
      errors: [
        { messageId: 'helperFunctionTrap' },
        { messageId: 'helperFunctionTrap' },
        { messageId: 'helperFunctionTrap' },
      ],
    },

    // liveSignal lazy-registry helper called from a reactive callback.
    {
      code: `import { liveSignal } from 'kensington/live';
             function getRow(id) { return liveSignal(0, 'row:' + id); }
             const list = items.mapWithKey('id', item => getRow(item.id));`,
      errors: [{ messageId: 'helperFunctionTrapLive' }],
    },

    // liveSignal from client subpath.
    {
      code: `import { liveSignal } from 'kensington/live/client';
             function getRow(id) { return liveSignal(0, 'row:' + id); }
             const list = items.mapWithKey('id', item => getRow(item.id));`,
      errors: [{ messageId: 'helperFunctionTrapLive' }],
    },

    // liveSignal transitively reached through a non-reactive intermediate helper.
    {
      code: `import { liveSignal } from 'kensington/live';
             function makeLive(id) { return liveSignal(0, id); }
             function getRow(id) { return makeLive(id); }
             const list = items.mapWithKey('id', item => getRow(item.id));`,
      errors: [{ messageId: 'helperFunctionTrapLive' }],
    },
  ],
});
