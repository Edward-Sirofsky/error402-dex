// One glow for the whole site. The Packs page draws it behind the 3D packs, every other page behind its panels, both from
// the same function, so the light has the same shape and the same colours everywhere.
import { RAMP_GLSL } from './packs/heat';

/** box: centre x, base y, half width and height in pixels. heat: how much of the light is gold. Returns OKLab colour and cover. */
export const GLOW_GLSL = `${RAMP_GLSL}
float lobe(vec2 q,vec2 c,vec2 s){ q=(q-c)/s; return exp(-dot(q,q)); }
vec4 glow(vec2 p,vec4 box,float heat,float time){
  vec2 q=(p-box.xy)/box.zw;
  q.x+=.05*sin(q.y*2.1+time*.13); q.y+=.05*sin(q.x*2.6-time*.17);
  float a=lobe(q,vec2(.03*sin(time*.19),-.1),vec2(.62,.66));
  float b=lobe(q,vec2(-.58+.05*sin(time*.11),-.2),vec2(.44,.4))*.5;
  float c=lobe(q,vec2(.62+.05*cos(time*.14),-.18),vec2(.42,.46))*.46;
  float light=1.-(1.-a)*(1.-b)*(1.-c);
  float t=pow(light,mix(1.75,.92,heat))*mix(.9,1.,heat);
  return vec4(heatLab(t),smoothstep(.0,.42,light));
}
// Two random values added make the softest dither: neighbouring shades melt together and no banding is left.
vec3 dither(vec3 c,vec2 p,float t){ return c+(hash(p+fract(t)*61.)+hash(p.yx+37.+fract(t)*43.)-1.)/255.*1.4; }
`;
