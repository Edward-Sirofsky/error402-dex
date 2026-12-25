// The light behind everything: sheets of silk with a crisp hot edge and a long fade made of fine threads. It is one
// function, used by the ordinary pages and behind the floating packs, so the light keeps its shape from page to page.
import { RAMP_GLSL } from '../packs/heat';

/** Where the light sits on each page: height of the main curve, how far its ends turn up, where it is hottest, strength. */
export type Pose = [lift: number, bend: number, hot: number, power: number];
export const POSES: Record<string, Pose> = {
  trade: [0.17, 0.95, 0.8, 1.05], packs: [0.5, 0.6, 0.6, 1.15], pools: [0.12, 0.9, 0.74, 0.95], agents: [0.2, 0.72, 0.5, 1], app: [0.17, 0.98, 0.72, 1.1],
};

export const LIGHT_GLSL = `${RAMP_GLSL}
uniform float uEmber; // 1 in the wooden look
vec3 labToLinear(vec3 c){
  float l=c.x+.3963377774*c.y+.2158037573*c.z, m=c.x-.1055613458*c.y-.0638541728*c.z, s=c.x-.0894841775*c.y-1.291485548*c.z;
  l=l*l*l; m=m*m*m; s=s*s*s;
  return clamp(vec3(4.0767416621*l-3.3077115913*m+.2309699292*s,-1.2684380046*l+2.6097574011*m-.3413193965*s,-.0041960863*l-.7034186147*m+1.707614701*s),0.,1.);
}
vec3 toLinear(vec3 c){ return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c)); }
vec3 toScreen(vec3 c){ c=clamp(c,0.,1.); return mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(vec3(.0031308),c)); }
// v: height above the edge, in screen heights. The threads follow the edge, and fan out and close up along it.
float sheet(float v,float x,float reach,float seed,float time){
  float fan=.5+noise(vec2(x*2.3+seed,time*.035+seed)), s=max(v,0.)/(reach*fan);
  // Like the grain of polished wood: broad bands, fine lines inside them, and hairlines that come and go along the way.
  float thread=noise(vec2(x*2.2+seed*7.-time*.03,s*19.+seed))*.50+noise(vec2(x*3.8-seed*3.+time*.012,s*53.))*.29+noise(vec2(x*5.6+seed,s*131.))*.21;
  float hair=noise(vec2(x*7.4-seed*5.,s*290.)), fine=1.-smoothstep(.25,.9,fwidth(s*290.));
  float body=(exp(-s*2.3)*(.17+1.5*thread*thread)+exp(-s*7.)*.16)*(1.+(hair-.5)*.7*fine)*smoothstep(-.004,.0015,v);
  return body+exp(-abs(v)*230.)*.85+exp(-max(-v,0.)*26.)*.16*step(v,0.);
}
/** p and view in pixels, y up. pose: see Pose. heat: how much of the light may turn to gold. Returns strength and temperature. */
vec2 silk(vec2 p,vec2 view,vec4 pose,float heat,float time){
  // A narrow screen shows a part of the same curve instead of squeezing all of it in.
  float y=p.y/view.y, wide=clamp(view.x/view.y,.5,1.9), x=pose.z+(p.x/view.x-pose.z)*clamp(view.x/view.y/1.45,.3,1.), k=x-pose.z+.28;
  float a=pose.x+pose.y*k*k+.03*sin(x*5.3+time*.11)+.016*sin(x*9.7-time*.083);
  float da=2.*pose.y*k+.159*cos(x*5.3+time*.11)+.155*cos(x*9.7-time*.083); wide=max(wide,1.2);
  float b=pose.x+.1-.34*pose.y*k+.055*sin(x*3.7-time*.07+1.)+.02*sin(x*8.1+time*.06);
  float db=-.34*pose.y+.2*cos(x*3.7-time*.07+1.)+.16*cos(x*8.1+time*.06);
  float one=sheet((y-a)/sqrt(1.+da*da/(wide*wide)),x*wide,.3,1.7,time), two=sheet((b-y)/sqrt(1.+db*db/(wide*wide)),x*wide,.16,5.1,time);
  float near=exp(-pow((x-pose.z)/.34,2.)), along=.2+.8*near, drift=.72+.5*noise(vec2(x*3.-time*.05,time*.04));
  float power=(one*along+two*(.12+.5*near)*.6)*drift*pose.w;
  return vec2(power,clamp(power*.62+.12,0.,1.)*mix(.5,1.,near*heat));
}
// Blue thinned with white drifts towards lilac. This keeps it a clear sky blue; other colours are left alone.
vec3 azure(vec3 c){ float k=max(c.b-c.r,0.); return vec3(max(c.r-k*.27*smoothstep(.03,.3,k),0.),c.gb); }
// On white, strong colour behind plain text makes it hard to read, so the light thins out under the left column of a wide page.
float quiet(float x,vec2 view,float dark){ return mix(mix(.2,1.,smoothstep(150.,330.,x)),1.,max(dark,step(view.x,1050.))); }
// Dark pages: light is added, and its hottest edge burns to white. Light pages: it tints the paper instead. Linear colours.
vec3 lit(vec3 page,vec2 s,float dark){
  vec3 c=labToLinear(heatLab(s.y)), night=page+c*smoothstep(0.,.5,s.x)*(.55*s.x+.18)+mix(vec3(1.,.80,.50),vec3(1.,.84,.64),uEmber)*pow(clamp(s.x-.62,0.,1.5),2.)*.9;
  // Past full brightness a colour keeps its hue and only then pales, so gold stays gold instead of turning yellow.
  float top=max(night.r,max(night.g,night.b)); night=mix(night/max(top,1.),mix(vec3(1.,.93,.80),vec3(1.,.95,.87),uEmber),smoothstep(1.35,3.2,top)*.85);
  // Thin threads only tint the paper, thick ones carry the full colour, and the fold along the edge catches a white gleam.
  float dye=smoothstep(0.,.62,s.x)*.6+.4*(1.-exp(-s.x*3.4)); vec3 day=mix(page,c,dye); day*=mix(vec3(1.),vec3(.55,.80,.98),smoothstep(.3,.95,s.x)*(1.-smoothstep(.46,.6,s.y)));
  day=mix(day,vec3(1.),smoothstep(1.15,1.7,s.x)*.8);
  return mix(azure(day),night,dark);
}
`;
