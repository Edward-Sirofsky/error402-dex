// The website's silk light and glass, rewritten for the phone's own drawing engine. The threads, curves and colours are
// the same. Two things differ: the colour scale is summed instead of looked up, because phones do not allow lookups by a
// calculated number here, and glass works out its own soft view of the light instead of blurring a picture of it.
const LIGHT = `
uniform float3 uRamp[9]; uniform float3 uPage; uniform float2 uView; uniform float4 uPose; uniform float uTime, uDark, uDpr, uEmber;
float hash(float2 p){ float3 q=fract(float3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float noise(float2 p){ float2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+float2(1,0)),f.x),mix(hash(i+float2(0,1)),hash(i+float2(1,1)),f.x),f.y); }
float weight(float d){ float a=abs(d); return a<1.?(4.-6.*a*a+3.*a*a*a)/6.:a<2.?(2.-a)*(2.-a)*(2.-a)/6.:0.; }
float3 heatLab(float t){ float x=clamp(t,0.,1.)*8.; float3 sum=uRamp[0]*weight(x+1.)+uRamp[8]*weight(x-9.); for(int i=0;i<9;i++) sum+=uRamp[i]*weight(x-float(i)); return sum; }
float3 labToLinear(float3 c){ float l=c.x+.3963377774*c.y+.2158037573*c.z, m=c.x-.1055613458*c.y-.0638541728*c.z, s=c.x-.0894841775*c.y-1.291485548*c.z; l=l*l*l; m=m*m*m; s=s*s*s;
  return clamp(float3(4.0767416621*l-3.3077115913*m+.2309699292*s,-1.2684380046*l+2.6097574011*m-.3413193965*s,-.0041960863*l-.7034186147*m+1.707614701*s),0.,1.); }
float3 toScreen(float3 c){ c=clamp(c,0.,1.); return mix(c*12.92,1.055*pow(max(c,float3(1e-5)),float3(1./2.4))-.055,step(float3(.0031308),c)); }
float sheet(float v,float x,float reach,float seed,float soft){
  float fan=.5+noise(float2(x*2.3+seed,uTime*.035+seed)), s=max(v,0.)/(reach*fan);
  if(s>2.3||v<-.22) return 0.;
  float gone=1.-smoothstep(1.7,2.3,s);
  if(soft>.5) return ((exp(-s*2.3)*.58+exp(-s*7.)*.16)*smoothstep(-.05,.05,v)+exp(-abs(v)*26.)*.2)*gone;
  float thread=noise(float2(x*2.2+seed*7.-uTime*.03,s*19.+seed))*.50+noise(float2(x*3.8-seed*3.+uTime*.012,s*53.))*.29+noise(float2(x*5.6+seed,s*131.))*.21;
  float fine=1.-smoothstep(.25,.9,290./(uView.y*uDpr*reach*fan)), hair=noise(float2(x*7.4-seed*5.,s*290.));
  float body=(exp(-s*2.3)*(.17+1.5*thread*thread)+exp(-s*7.)*.16)*(1.+(hair-.5)*.7*fine)*smoothstep(-.004,.0015,v)*gone;
  return body+exp(-abs(v)*230.)*.85+exp(-max(-v,0.)*26.)*.16*step(v,0.);
}
float2 silk(float2 at,float soft){
  float2 p=float2(at.x,uView.y-at.y); float y=p.y/uView.y, ratio=uView.x/uView.y, wide=1.2, x=uPose.z+(p.x/uView.x-uPose.z)*clamp(ratio/1.45,.3,1.), k=x-uPose.z+.28;
  float a=uPose.x+uPose.y*k*k+.03*sin(x*5.3+uTime*.11)+.016*sin(x*9.7-uTime*.083), da=2.*uPose.y*k+.159*cos(x*5.3+uTime*.11)+.155*cos(x*9.7-uTime*.083);
  float b=uPose.x+.1-.34*uPose.y*k+.055*sin(x*3.7-uTime*.07+1.)+.02*sin(x*8.1+uTime*.06), db=-.34*uPose.y+.2*cos(x*3.7-uTime*.07+1.)+.16*cos(x*8.1+uTime*.06);
  float one=sheet((y-a)/sqrt(1.+da*da/(wide*wide)),x*wide,.3,1.7,soft), two=sheet((b-y)/sqrt(1.+db*db/(wide*wide)),x*wide,.16,5.1,soft);
  float near=exp(-pow((x-uPose.z)/.34,2.)), along=.2+.8*near, drift=.72+.5*noise(float2(x*3.-uTime*.05,uTime*.04)), power=(one*along+two*(.12+.5*near)*.6)*drift*uPose.w;
  return float2(power,clamp(power*.62+.12,0.,1.)*mix(.5,1.,near));
}
float3 azure(float3 c){ float k=max(c.b-c.r,0.); return float3(max(c.r-k*.27*smoothstep(.03,.3,k),0.),c.g,c.b); }
float3 lit(float2 s){
  float3 page=labToLinear(uPage), c=labToLinear(heatLab(s.y)), night=page+c*smoothstep(0.,.5,s.x)*(.55*s.x+.18)+mix(float3(1.,.80,.50),float3(1.,.84,.64),uEmber)*pow(clamp(s.x-.62,0.,1.5),2.)*.9;
  float top=max(night.r,max(night.g,night.b)); night=mix(night/max(top,1.),mix(float3(1.,.93,.80),float3(1.,.95,.87),uEmber),smoothstep(1.35,3.2,top)*.85);
  float dye=smoothstep(0.,.62,s.x)*.6+.4*(1.-exp(-s.x*3.4)); float3 day=mix(page,c,dye); day*=mix(float3(1.),float3(.55,.80,.98),smoothstep(.3,.95,s.x)*(1.-smoothstep(.46,.6,s.y)));
  day=mix(day,float3(1.),smoothstep(1.15,1.7,s.x)*.8); float3 all=mix(azure(day),night,uDark);
  // Between blue and gold lies purple, which is not one of our colours: there the light passes through pale blue instead.
  float violet=max(min(all.r,all.b)-all.g,0.)*(1.-uEmber); all.r-=violet*1.15; all.g+=violet*.25; return max(all,0.);
}
`;
/** The light itself, with a soft haze around the bright parts, like light in slightly damp air. */
export const BACKDROP = `${LIGHT}
uniform float uScale;
half4 main(float2 at){ float2 p=at/uScale; float3 c=lit(silk(p,0.)); if(uDark>.01) c+=lit(silk(p,1.))*.26*uDark; float grain=(hash(at*uDpr+fract(uTime)*61.)+hash(at.yx*uDpr+37.)-1.)/255.*1.4; return half4(half3(toScreen(c)+grain),1.); }`;
/** The same glass as on the website. uRect: where this pane is on the screen. uAt: where it is on its own canvas.
 *  uA: clearness, how much light comes through, refraction, width of the rounded edge. uB: rim, heat at rest, ceiling, body.
 *  uC: whiteness, light pooling at the foot, 1 a filled button or -1 a sunken field, how far it shrinks when pressed. uTouch: the finger. */
export const GLASS = `${LIGHT}
uniform float4 uRect, uA, uB, uC, uTouch; uniform float2 uAt, uTilt; uniform float uRound;
float box(float2 p,float2 b,float r){ float2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
float2 facing(float2 p,float2 b,float r){ float2 q=abs(p)-b+r, s=float2(p.x<0.?-1.:1.,p.y<0.?-1.:1.); if(q.x>0.&&q.y>0.) return s*normalize(q); return q.x>q.y?float2(s.x,0.):float2(0.,s.y); }
float lum(float3 c){ return dot(c,float3(.2126,.7152,.0722)); }
float3 vivid(float3 c,float k){ return max(mix(float3(lum(c)),c,k),0.); }
float3 burn(float t){ return labToLinear(heatLab(min(t,1.)))*smoothstep(0.,.3,t); }
float3 ink(float t){ return mix(float3(.047,.393,1.),float3(0.,.147,.787),smoothstep(.1,.8,t)); }
half4 main(float2 xy){
  float2 at=xy-uAt, b=uRect.zw*.5, p=float2(at.x-b.x,b.y-at.y); float small=min(b.x,b.y), r=min(uRound,small), hover=uTouch.z, press=uTouch.w, primary=max(uC.z,0.), sunk=max(-uC.z,0.);
  float d=box(p,b,r)+press*uC.w, inside=clamp(.5-d*uDpr,0.,1.); if(inside<=0.) return half4(0.);
  float2 cur=float2(uTouch.x-b.x,b.y-uTouch.y); float heat=uB.y+hover*(primary>.5?.42:.5)+press*.35, up=p.y/b.y*.5+.5, low=p.y+b.y;
  // A rounded edge acts as a lens: it pulls in light from further inside, more and more towards the rim.
  float edge=min(uA.w,small*.96), e=clamp(1.+d/edge,0.,1.), bend=uA.z*e*e*e, pool=uC.y*smoothstep(.62,0.,up); float2 n=facing(p,b,max(r,edge)), out2=float2(n.x,-n.y), seen=uRect.xy+at+float2(-p.x,p.y)*.035-out2*bend;
  float3 back=lit(silk(seen,1.)), beside=lit(silk(uRect.xy+at+out2*9.,1.)); float see=clamp(uA.x+pool*1.1,0.,1.); if(see>.004) back=mix(back,lit(silk(seen,0.)),see);
  // Dark glass keeps what is behind it under a ceiling, so text on it is always readable.
  float ceiling=uB.z*(1.+2.6*pow(e,7.)+pool*1.1); float3 thru=back*uA.y; float l=lum(thru); thru*=ceiling*(1.-exp(-l/ceiling))/max(l,1e-4);
  // Towards the foot of a sheet the frost clears, so the light there is the real one. Dimmed gold would only be brown.
  thru=mix(thru,back,pool*pool*.92);
  float3 night=thru+mix(float3(.0040,.0060,.0088),float3(.0100,.0056,.0040),uEmber)*uB.w*(.7+.6*up)+beside*exp(d/5.)*.2*uB.x;
  // White glass is clearer towards its edge, where it gathers the colours around it, and a little cooler where it is thickest.
  float3 day=mix(back,float3(1.),uC.x*(1.-.62*e*e*e*step(.05,uA.z)*(1.-sunk))*(1.-pool*.45))*mix(float3(.955,.98,1.),float3(1.),smoothstep(0.,.8,up));
  day=mix(day,min(day,vivid(beside,1.25)),e*e*.5*(1.-sunk)*clamp(uB.x*1.4-.4,.2,1.)); day*=1.-sunk*(float3(.085,.045,.012)+float3(.14,.085,.035)*exp(-(b.y-p.y)/5.));
  float3 c=mix(day,night,uDark);
  if(primary>.5) c=mix(mix(float3(.0015,.089,.507),float3(.0039,.162,.73),up),mix(mix(float3(.0044,.0331,.14),float3(.0134,.1159,.4199),.15+.5*(1.-up)),mix(float3(.1066,.0108,.0023),float3(.448,.0529,.0049),.12+.5*(1.-up)),uEmber),uDark)*(1.-.18*press)+thru*.5*uDark;
  // Heat from below, centred on the finger, with a fainter answer in the opposite top corner.
  float cx=mix(0.,cur.x,hover), span=mix(b.x*.62+8.,min(b.x*.9,70.)+14.,hover*.8), side=exp(-pow((p.x-cx)/span,2.)), rise=exp(-low/(small*.3+3.+hover*3.)), t=heat*(.16+.84*side)*rise;
  c+=mix(mix(float3(.06,.42,1.),float3(.75,.95,1.),smoothstep(.25,.7,t))*smoothstep(0.,.5,t)*.75*step(.5,primary),burn(t),uDark)*(.35+t*1.15);
  if(primary<.5&&uDark<.99) c=mix(mix(c,ink(heat),clamp(t*1.5,0.,1.)*.6),c,uDark);
  c+=burn(heat*.42*exp(-pow((p.x+cx+b.x*.35)/(b.x*.5),2.))*exp(-(b.y-p.y)/(small*.22+2.)))*.4*uDark;
  // The dotted light under the finger.
  if(hover>.01){ float s=hover*exp(-dot(p-cur,p-cur)/(small*small*2.6+260.)); float2 cell=fract(at/4.)-.5; float dotted=smoothstep(.09,-.09,length(cell)-.5*sqrt(s)*.86); c=mix(mix(c,ink(.5),dotted*s*.42*(1.-primary)),c+burn(.2+.26*s)*.22*dotted*s*(1.-.35*primary),max(uDark,primary)); }
  // The rim: a hairline that is faint by itself and bright wherever the light runs past behind it. Its highlight follows the tilt of the phone.
  float line=clamp(1.-abs(d+.75)/.95,0.,1.), top=max(n.y,0.), corner=pow(max(dot(n,normalize(uTilt)),0.),5.), foot=exp(-low/(small*.5+4.));
  float3 rim=mix(float3(.026,.030,.040),float3(.060,.031,.016),uEmber)*(.5+1.5*top)+beside*2.1+mix(float3(.13),float3(.17,.105,.06),uEmber)*corner+burn(clamp(heat*(.25+.95*side)*foot,0.,1.))*1.1; rim=rim/(1.+lum(rim)*.55); float3 dark=c+rim*line*uB.x;
  // On white: a fine cool outline, a bright bevel just inside it, brightest at the top, and full colour where the button is hot.
  float bevel=clamp(1.-abs(d+1.9)/1.1,0.,1.), hot=clamp(heat*(.2+.95*side)*exp(-low/(small*.4+3.))*2.6,0.,1.); float3 white=c;
  white=mix(white,mix(float3(1.),float3(.26,.62,1.),primary),bevel*(.35+.6*top+.25*corner)*(1.-sunk)*(1.-primary*.5)); white=mix(white,float3(1.),bevel*max(-n.y,0.)*sunk*.9);
  float3 fine=mix(float3(.11,.33,.60),vivid(beside,2.4)*.62,.45); white=mix(white,mix(fine,ink(heat),hot),clamp(1.-abs(d+.35)/.85,0.,1.)*mix(mix(.26,.12,top)*min(uB.x+.35,1.1)+sunk*.05,.95,hot)*(1.-primary*.6));
  white+=primary*line*(float3(.12,.45,.8)*(.10+.5*top)+float3(.35,.8,1.)*hot*.7);
  c=mix(white,dark,uDark); float grain=(hash(xy*uDpr+fract(uTime)*61.)+hash(xy.yx*uDpr+37.)-1.)/255.*1.2;
  return half4(half3((toScreen(c)+grain)*inside),half(inside));
}`;
