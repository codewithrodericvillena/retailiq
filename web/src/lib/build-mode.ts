/** True in the static demo (`vite build --mode demo`), which reads saved reports, not a server. */
export const IS_DEMO = import.meta.env.VITE_SNAPSHOT === '1';
