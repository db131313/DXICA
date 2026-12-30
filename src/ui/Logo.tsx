/** Five solid shapes. The X is two cards crossing, which is what the product does. */
export function Logo() {
  return (
    <svg className="logo" viewBox="0 0 520 100" role="img" aria-label="DXICA">
      <g className="l"><path d="M0 0h46a50 50 0 0 1 0 100H0z" /></g>
      <g className="l lx">
        <path className="x1" d="M112 0h40l66 100h-40z" />
        <path className="x2" d="M178 0h40l-66 100h-40z" />
      </g>
      <g className="l"><path d="M236 0h38v100h-38z" /></g>
      <g className="l"><path d="M392 0v36a20 20 0 1 0 0 28v36h-50a50 50 0 0 1 0-100z" /></g>
      <g className="l"><path d="M460 0l60 100h-120z" /></g>
    </svg>
  );
}
