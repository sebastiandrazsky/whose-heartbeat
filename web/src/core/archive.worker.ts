import { pack, type Order, type Setup } from './archive';
import { MixupNet } from './net';
import { checkAll } from './run';

let setup: Setup;
addEventListener('message', (e: MessageEvent<Setup | Order>) => {
  if ('weights' in e.data) {
    setup = e.data;
    return;
  }
  const { recording, model } = e.data;
  try {
    postMessage({
      packed: pack(checkAll(new MixupNet(setup.manifest, setup.weights, model), setup.policy, recording)),
    });
  } catch (error) {
    postMessage({ error: error instanceof Error ? error.message : 'This recording could not be read.' });
  }
});
