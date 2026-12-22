import './moved';
import "../ui/styles.css";
import "../ui/hud.css";
import { App } from './app';
new App(document.getElementById('app')!).start().catch((e: unknown) => { console.error(e); });
