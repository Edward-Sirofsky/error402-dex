import React, { useEffect, useRef, useState } from 'react';
import { DARK, LIGHT, PAGE, toLab } from './packs/heat';
import { GLOW_GLSL } from './glow-shader';

const vertex = `#version 300 es
in vec2 at; void main(){ gl_Position=vec4(at,0.,1.); }`;
const fragment = `#version 300 es
precision highp float; out vec4 colour; uniform vec4 uBox; uniform vec3 uPage; uniform float uScale;
${GLOW_GLSL}
void main(){ vec4 g=glow(gl_FragCoord.xy/uScale,uBox,.34,7.); colour=vec4(dither(labToRgb(mix(uPage,g.rgb,g.a)),gl_FragCoord.xy,.4),1.); }`;

/** The still version of the light on the Packs page, for the pages where people read numbers. Drawn once per size and theme. */
export function Glow({ dark }: { dark: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null), [plain, setPlain] = useState(false);
  useEffect(() => {
    const el = canvas.current, gl = el?.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power' });
    if (!el || !gl) { setPlain(true); return; }
    const program = gl.createProgram()!;
    for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) { const s = gl.createShader(kind)!; gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(program, s); }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { setPlain(true); return; }
    gl.useProgram(program); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); const spot = gl.getAttribLocation(program, 'at'); gl.enableVertexAttribArray(spot); gl.vertexAttribPointer(spot, 2, gl.FLOAT, false, 0, 0);
    const at = (name: string) => gl.getUniformLocation(program, name);
    const draw = () => {
      const w = document.documentElement.clientWidth, h = innerHeight, scale = Math.min(2, devicePixelRatio || 1);
      el.width = Math.round(w * scale); el.height = Math.round(h * scale); gl.viewport(0, 0, el.width, el.height);
      gl.uniform3fv(at('uRamp'), (dark ? DARK : LIGHT).flat()); gl.uniform3fv(at('uPage'), toLab(dark ? PAGE.dark : PAGE.light)); gl.uniform1f(at('uScale'), scale);
      gl.uniform4f(at('uBox'), w / 2, -h * 0.06, w * 0.62, h * 0.5); gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const lost = (event: Event) => { event.preventDefault(); setPlain(true); };
    draw(); addEventListener('resize', draw); el.addEventListener('webglcontextlost', lost);
    return () => { removeEventListener('resize', draw); el.removeEventListener('webglcontextlost', lost); };
  }, [dark]);
  return plain ? <div className="g-glow" aria-hidden="true"/> : <canvas ref={canvas} className="g-glow" aria-hidden="true"/>;
}
