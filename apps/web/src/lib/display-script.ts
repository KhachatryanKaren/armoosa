export const THEME_STORAGE_KEY = 'theme';
export const TEXT_SIZE_STORAGE_KEY = 'text-size';

/** The texts and distances of the page grow together. See `globals.css`. */
export const TEXT_SIZES = ['normal', 'large', 'largest'] as const;
export type TextSize = (typeof TEXT_SIZES)[number];

/** Runs before the first paint, so a dark page never flashes white and the text never jumps. */
export const DISPLAY_SCRIPT = `(function(){function r(k){try{return localStorage.getItem(k)}catch(e){return null}}var d=document.documentElement.dataset,t=r('${THEME_STORAGE_KEY}'),s=r('${TEXT_SIZE_STORAGE_KEY}');d.theme=t==='dark'||t==='light'?t:matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';if(${JSON.stringify(TEXT_SIZES)}.indexOf(s)>0)d.textSize=s})()`;
