// Die leichte Variante von hls.js bringt keine eigenen Typen mit; sie hat dieselbe Schnittstelle.
declare module 'hls.js/light' {
  export { default } from 'hls.js';
  export * from 'hls.js';
}
