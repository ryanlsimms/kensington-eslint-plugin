// Follow named helpers from reactive callbacks in the same file. Computed runs
// own ordinary reactive resources. Standalone effects and lazy liveSignal
// creation still need an explicitly managed lifetime.
import { getReactiveCallback, isKensingtonLiveSource } from './_utils.js';

export default {
  meta: {
    type: 'suggestion',
    docs: {
      description:
        'flag reactive allocation in helpers called from effects and liveSignal creation in reactive helpers',
    },
    messages: {
      helperFunctionTrap:
        '{{primitive}}() inside `{{fnName}}` runs inside a standalone effect ({{reason}}). '
        + 'Create reactive state in the surrounding component or module scope.',
      helperFunctionTrapLive:
        'liveSignal() call inside `{{fnName}}`, which is called from a reactive '
        + 'callback in this file ({{reason}}). The first call for this name creates '
        + 'the transport entry inside the surrounding reactive scope at runtime. '
        + 'Eager-seed the liveSignal outside the reactive scope (queueMicrotask is '
        + 'the canonical pattern). See agent-docs/live-signals.md → "liveSignal '
        + 'inside a reactive callback".',
    },
    schema: [],
  },

  create(context) {
    const signalNames = new Set();
    const liveSignalNames = new Set();
    const computedNames = new Set();
    const effectNames = new Set();

    // funcName -> { allocations: [{node, primitive}], callees: Set<funcName> }
    const funcs = new Map();
    const entries = { effect: new Map(), render: new Map() };
    const fnStack = [];

    function currentFn() {
      return fnStack.length ? fnStack[fnStack.length - 1] : null;
    }

    function ensureFunc(name) {
      if (!funcs.has(name)) {
        funcs.set(name, { allocations: [], callees: new Set() });
      }
      return funcs.get(name);
    }

    function fnBindingName(node) {
      if (node.type === 'FunctionDeclaration' && node.id) {
        return node.id.name;
      }
      if (
        node.parent
        && node.parent.type === 'VariableDeclarator'
        && node.parent.id.type === 'Identifier'
        && node.parent.init === node
      ) {
        return node.parent.id.name;
      }
      return null;
    }

    function markEntry(kind, name, reason) {
      if (!entries[kind].has(name)) { entries[kind].set(name, reason); }
    }

    function trace(seeds) {
      const queue = [...seeds.keys()].filter(name => funcs.has(name));
      const reached = new Map(queue.map(name => [name, seeds.get(name)]));
      for (const name of queue) {
        for (const callee of funcs.get(name).callees) {
          if (!reached.has(callee) && funcs.has(callee)) {
            reached.set(callee, `called transitively from ${name}`);
            queue.push(callee);
          }
        }
      }
      return reached;
    }

    return {
      ImportDeclaration(node) {
        if (['kensington', 'kensington/reactive'].includes(node.source.value)) {
          for (const spec of node.specifiers) {
            if (spec.type !== 'ImportSpecifier') {
              continue;
            }
            if (spec.imported.name === 'signal') { signalNames.add(spec.local.name); }
            if (spec.imported.name === 'computed') { computedNames.add(spec.local.name); }
            if (spec.imported.name === 'effect') { effectNames.add(spec.local.name); }
          }
          return;
        }
        if (isKensingtonLiveSource(node.source.value)) {
          for (const spec of node.specifiers) {
            if (spec.type !== 'ImportSpecifier') {
              continue;
            }
            if (spec.imported.name === 'liveSignal') { liveSignalNames.add(spec.local.name); }
          }
        }
      },

      ':matches(FunctionDeclaration, FunctionExpression, ArrowFunctionExpression)'(node) {
        const name = fnBindingName(node);
        const callback = getReactiveCallback(node.parent, computedNames, effectNames);
        const kind = callback?.arg === node ? callback.kind : currentFn()?.kind;
        fnStack.push({ record: name ? ensureFunc(name) : null, kind });
      },

      ':matches(FunctionDeclaration, FunctionExpression, ArrowFunctionExpression):exit'() {
        fnStack.pop();
      },

      CallExpression(node) {
        const { callee } = node;
        const callback = getReactiveCallback(node, computedNames, effectNames);
        const frame = currentFn();
        if (frame?.kind && callee.type === 'Identifier') {
          markEntry(frame.kind, callee.name, 'called from a reactive callback');
        }
        if (callback?.arg?.type === 'Identifier') {
          markEntry(callback.kind, callback.arg.name, `passed to ${callback.name}`);
        }

        // Record reactive-primitive calls inside the current named function.
        const fn = frame?.record;
        if (fn) {
          if (callee.type === 'Identifier' && signalNames.has(callee.name)) {
            fn.allocations.push({ node, primitive: 'signal', isLive: false });
          } else if (callee.type === 'Identifier' && liveSignalNames.has(callee.name)) {
            // liveSignal's second arg is a name (always present); flag it
            // regardless of args length. The trap is structural, not key-presence.
            fn.allocations.push({ node, primitive: 'liveSignal', isLive: true });
          } else if (callee.type === 'Identifier' && computedNames.has(callee.name)) {
            fn.allocations.push({ node, primitive: 'computed', isLive: false });
          } else if (
            callee.type === 'MemberExpression'
            && !callee.computed
            && callee.property.type === 'Identifier'
            && callee.property.name === 'transform'

          ) {
            fn.allocations.push({ node, primitive: '.transform', isLive: false });
          } else if (callee.type === 'Identifier') {
            fn.callees.add(callee.name);
          }
        }
      },

      'Program:exit'() {
        const inEffect = trace(entries.effect);
        const inRender = trace(entries.render);
        for (const [name, rec] of funcs) {
          for (const hit of rec.allocations) {
            const reason = inEffect.get(name) ?? (hit.isLive ? inRender.get(name) : undefined);
            if (reason) {
              context.report({
                node: hit.node,
                messageId: hit.isLive ? 'helperFunctionTrapLive' : 'helperFunctionTrap',
                data: { primitive: hit.primitive, fnName: name, reason },
              });
            }
          }
        }
      },
    };
  },
};
