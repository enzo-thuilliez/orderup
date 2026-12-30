/**
 * The first script of the page, small so that the boot ticket moves on before three.js is here.
 * When the kitchen can't start at all, it says why.
 */
import { boot } from './ui/boot';

boot.start();
import('./main')
  .catch(async (err: unknown) => {
    console.error('The kitchen could not start.', err);
    const { showBroken } = await import('./ui/screens');
    showBroken(document.getElementById('overlay')!, err);
    boot.finish('swap');
  })
  .catch(() => boot.stuck());
