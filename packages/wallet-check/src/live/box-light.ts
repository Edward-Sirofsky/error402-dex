// The light inside the box under the swap button. While a swap runs, threads of light flow from the coin that is paid to
// the coin that is bought. When it is confirmed they pull the two together, and the light breaks into the two halves of
// our mark: cold up and to the left, hot down and to the right. It only draws while something moves.
import { RAMP_GLSL, rampOf, type Shade } from '../packs/heat';

/** Seconds from "confirmed" until the coins touch. SwapBox.tsx moves the coins by the same clock. */
export const MEET = 0.28;
/** After this many seconds nothing is left to draw. */
const OVER = MEET + 2.2;

const FRAGMENT = `#version 300 es
precision highp float; out vec4 colour; ${RAMP_GLSL}
uniform vec2 uSize; uniform float uTime, uDpr, uDark, uWork, uPull, uHit, uEdge;
const float TAU=6.2831853;
vec3 sum; float total;
void add(float s,float t){ sum+=ramp(t)*s; total+=s; }
void main(){
  vec2 p=gl_FragCoord.xy/uDpr, middle=uSize*.5, q=p-middle; sum=vec3(0.); total=0.;
  float ax=mix(uEdge,middle.x,uPull), bx=mix(uSize.x-uEdge,middle.x,uPull), u=(p.x-ax)/max(bx-ax,1.);
  if(uWork>.002&&u>0.&&u<1.){
    float ends=smoothstep(0.,.17,u)*smoothstep(1.,.83,u), reach=uSize.y*.27*ends*(1.-uPull*.8);
    for(int i=0;i<7;i++){
      float f=float(i), y=middle.y+reach*(sin(u*(4.6+f*.8)+f*2.3-uTime*(1.5+f*.22))*.66+(noise(vec2(u*3.6+f*9.,uTime*.55+f*3.))-.5)*1.15), d=abs(p.y-y);
      float run=.2+1.9*pow(.5+.5*sin(u*7.5-uTime*(4.6+f*.7)+f*1.9),6.);
      add((exp(-d*d/.7)*.95+exp(-d/4.6)*.15)*run*ends*uWork*(1.+uPull*2.4),mix(.36,.9,smoothstep(.12,.9,u+(noise(vec2(f*4.,u*5.-uTime))-.5)*.3)));
    }
    add(exp(-pow(q.y/(uSize.y*.2),2.))*.1*ends*uWork,mix(.34,.9,u));
  }
  if(uHit>=0.){
    float h=uHit, r=length(q), side=dot(q,normalize(vec2(-.61,.79))), t=mix(.9,.37,smoothstep(-7.,7.,side)), white=.62;
    add(2.6*exp(-r*r/(260.+h*5200.))*exp(-h*7.),mix(t,white,exp(-h*5.)));
    add(1.7*exp(-abs(q.y)*(.5+h*1.1))*exp(-pow(q.x/(uSize.x*(.2+h*.95)),2.))*exp(-h*3.6),mix(.9,.37,smoothstep(-60.,60.,-q.x)));
    float far=12.+uSize.x*.6*(1.-exp(-h*3.)), wide=1.1+h*6.;
    // Along the cut of the mark the ring is open, and its halves slide past each other.
    float open=smoothstep(3.,15.,abs(side)), slip=far+sign(side)*(5.+h*16.)*dot(q/max(r,1.),normalize(vec2(.79,.61)));
    add((exp(-pow((r-slip)/wide,2.))*1.5+exp(-max(slip-r,0.)/24.)*step(r,slip)*.2)*open*exp(-h*2.5),t);
    float a=atan(q.y,q.x)/TAU+.5;
    for(int k=0;k<3;k++){
      float g=float(k), n=23.+g*19., cell=a*n+g*.37, id=floor(cell), one=hash(vec2(mod(id,n),g*17.+3.)), two=hash(vec2(mod(id,n)+40.,g*5.));
      float head=9.+(70.+one*250.)*(1.-exp(-h*(2.+two))), tail=6.+38.*two*exp(-h*1.7), off=(fract(cell)-.5+(one-.5)*.5)/n*TAU*r;
      add(smoothstep(head-tail,head,r)*smoothstep(head+1.4,head,r)*exp(-off*off/.55)*step(.24,two)*1.7*exp(-h*(1.5+one*1.6)),mix(t,white,.35*exp(-h*4.)));
    }
  }
  float grain=(hash(gl_FragCoord.xy+fract(uTime)*61.)-.5)/255.;
  // On dark this is light and adds up. On white it is dye: it takes its place on the paper instead of brightening it.
  float cover=1.-exp(-total*1.25); vec3 lit=sum+max(total-1.1,0.)*vec3(.30,.31,.34), dyed=sum/max(total,1e-4)*cover;
  vec3 c=mix(dyed,min(lit,1.),uDark); float alpha=mix(cover,clamp(max(c.r,max(c.g,c.b)),0.,1.),uDark);
  colour=vec4(clamp(c+grain*step(.002,alpha),0.,1.),alpha);
}`;
const VERTEX = `#version 300 es
void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); gl_Position=vec4(p*2.-1.,0.,1.); }`;

export type BoxLight = { work: (power: number) => void; /** `at`: seconds since "confirmed", from the same clock that moves the coins. */ meet: (at: () => number) => void; stop: () => void };
/** Null when this browser cannot draw it. The box then simply works without the light. `edge`: how far the middle of a coin is from the side. */
export function boxLight(canvas: HTMLCanvasElement, shade: () => Shade, edge: number): BoxLight | null {
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: 'low-power' }); if (!gl) return null;
  const program = gl.createProgram()!; for (const [kind, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) { const s = gl.createShader(kind)!; gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(program, s); }
  gl.linkProgram(program); const ask = gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null; let u: Record<string, WebGLUniformLocation | null> | null = null;
  // The graphics card prepares this while the page is already in use. Asking for the result too early would hold up everything.
  const prepared = (): boolean => {
    if (u) return true; if (ask && !gl.getProgramParameter(program, ask.COMPLETION_STATUS_KHR)) return false;
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { over = true; return false; }
    gl.useProgram(program); gl.bindVertexArray(gl.createVertexArray()); u = Object.fromEntries(['uRamp', 'uSize', 'uTime', 'uDpr', 'uDark', 'uWork', 'uPull', 'uHit', 'uEdge'].map(n => [n, gl.getUniformLocation(program, n)])); return true;
  };
  let frame = 0, last = 0, clock = 0, work = 0, wanted = 0, met = -1, over = false, coins: (() => number) | null = null;
  const draw = (now: number) => {
    if (!prepared() || !u) { frame = over ? 0 : requestAnimationFrame(draw); return; }
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016); last = now; clock += dt * (0.7 + work * 0.5); work += (wanted - work) * (1 - Math.exp(-dt * 7)); if (coins) met = coins();
    const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(2.5, devicePixelRatio || 1), pw = Math.round(w * dpr), ph = Math.round(h * dpr); if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    const pull = met < 0 ? 0 : Math.min(1, met / MEET) ** 2.4, hit = met < MEET ? -1 : met - MEET, now2 = shade();
    gl.viewport(0, 0, pw, ph); gl.uniform3fv(u.uRamp!, rampOf(now2).flat()); gl.uniform2f(u.uSize!, w, h); gl.uniform1f(u.uTime!, clock); gl.uniform1f(u.uDpr!, dpr); gl.uniform1f(u.uDark!, now2.dark); gl.uniform1f(u.uWork!, hit >= 0 ? 0 : met >= 0 ? Math.max(work, 0.7) : work); gl.uniform1f(u.uPull!, pull); gl.uniform1f(u.uHit!, hit); gl.uniform1f(u.uEdge!, edge);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (over) return; if (met > OVER || (met < 0 && wanted === 0 && work < 0.004)) { frame = 0; last = 0; met = -1; coins = null; work = 0; gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); return; }
    frame = requestAnimationFrame(draw);
  };
  const go = () => { if (!frame && !over) { last = 0; frame = requestAnimationFrame(draw); } };
  return { work: power => { wanted = power; if (power || met < 0) { met = -1; coins = null; } go(); }, meet: at => { met = 0; coins = at; wanted = 0; go(); }, stop: () => { over = true; cancelAnimationFrame(frame); gl.getExtension('WEBGL_lose_context')?.loseContext(); } };
}
