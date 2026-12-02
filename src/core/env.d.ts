/* Le cœur n'a pas le DOM. Il n'utilise que URL et Intl, présents partout
   (navigateurs, Node, Hermes/React Native) : on les déclare au minimum ici. */
declare class URL {
  constructor(url: string, base?: string);
  readonly href: string;
  readonly protocol: string;
  readonly hostname: string;
}
/* minuterie (présente partout, y compris Hermes) */
declare function setTimeout(cb: () => void, ms?: number): unknown;
