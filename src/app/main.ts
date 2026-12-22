import { App } from './app';
new App(document.getElementById('app')!).start().catch((e: unknown) => { console.error(e); });
