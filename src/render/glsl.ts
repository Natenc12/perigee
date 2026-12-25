// Shared shader vocabulary.
export const FRAME = `
layout(std140) uniform Frame {
  mat4 uVP; mat4 uShadow; vec4 uEye; /* w: how far the moon has gone behind the world, 0..1 */ vec4 uMoon; /* dir, drawn distance */ vec4 uSun; /* dir, 1 if the sun is the key light */
  vec4 uTime; /* t, dt, near, tideAmp */ vec4 uEclipse; /* centre dir, radius (0 none) */ vec4 uRes; /* w,h,1/w,1/h */
  vec4 uLightCol, uFill, uShade, uInk, uLampCol, uHalo; /* w: key, amb, top (see pressed), night (see shadeWith), lampK, bloom */
  vec4 uLampP[16]; /* xyz, radius */ vec4 uLampI[16]; /* rgb tint, intensity */ ivec4 uCount;
};
#define T uTime.x
`;
export const NOISE = `
float h31(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
uniform sampler3D uNoise;
float vn(vec3 p){vec3 i=floor(p),f=p-i;return textureLod(uNoise,(i+f*f*(3.-2.*f)+.5)*.015625,0.).r;}
float vn2(vec2 p){vec2 i=floor(p),f=p-i;return textureLod(uNoise,vec3((i+f*f*(3.-2.*f)+.5)*.015625,.3203125),0.).r;}
float fbm3(vec3 p){return vn(p)*.55+vn(p*2.07+7.1)*.29+vn(p*4.3+3.3)*.16;}
`;
/** Key light + star fill + lamps, cut into printed tones with soft bokashi edges. Requires FRAME, NOISE and uShadowMap. */
export const LIGHT = `
uniform sampler2DShadow uShadowMap;
vec3 keyDir(){return uSun.w>.5?uSun.xyz:uMoon.xyz;}
float shadowAt(vec3 p,vec3 n){
  vec3 L=keyDir(); float macro=dot(normalize(p),L); if(macro<-.08) return 1.;
  vec4 q=uShadow*vec4(p+n*.045+L*.02,1.); vec3 s=q.xyz*.5+.5; float d=0., e=1./2048.;
  float a=h21(gl_FragCoord.xy)*6.283; mat2 r=mat2(cos(a),sin(a),-sin(a),cos(a));
  d+=texture(uShadowMap,vec3(s.xy+r*vec2(-.9,.35)*e*1.4,s.z)); d+=texture(uShadowMap,vec3(s.xy+r*vec2(.8,.6)*e*1.4,s.z));
  d+=texture(uShadowMap,vec3(s.xy+r*vec2(.2,-.95)*e*1.4,s.z)); d+=texture(uShadowMap,vec3(s.xy,s.z));
  return mix(1.,d*.25,smoothstep(-.02,.28,macro)*.92);
}
/** Her shadow is a rod of dark along the sun's rays, but it lands once: on the side that faces the sun. */
float eclipseAt(vec3 p){ if(uEclipse.w<=0.) return 1.; vec3 d=normalize(p)*10.-uEclipse.xyz*10.; /* (as sunlit() has it, whatever the height of the ground: or near the rim she would stand in the shade and be drawn in the sun) */ d-=uSun.xyz*dot(d,uSun.xyz); float r=length(d); return max(smoothstep(uEclipse.w-.05,uEclipse.w+.08,r),smoothstep(.06,-.10,dot(normalize(p),uSun.xyz))); }
/** 0..1 printed tone from a raw light amount: three blocks with softly wiped edges, grain breaking them up. */
float tone(float x,float g){ x+=(g-.5)*.10; return .42*smoothstep(.06,.24,x)+.33*smoothstep(.36,.54,x)+.25*smoothstep(.68,.92,x); }
vec3 lamps(vec3 p,vec3 n,float wrap){
  vec3 s=vec3(0); for(int i=0;i<uCount.x;i++){ vec3 d=uLampP[i].xyz-p; float r=uLampP[i].w,q=dot(d,d); if(q>r*r) continue; float l=sqrt(q); float a=1.-l/r; a*=a;
    float nl=max(0.,(dot(n,d/max(l,.001))+wrap)/(1.+wrap)); float b=a*nl*uLampI[i].w; b=mix(b,smoothstep(.03,.06,b)*.12+smoothstep(.16,.24,b)*.28+smoothstep(.42,.55,b)*.5,.55); s+=uLampI[i].rgb*b; }
  return s*uLampCol.rgb*uLampCol.w;
}
/** The palette's top: pale ground under a full moon is held a shade below bare paper, or snow and dry sand lose every line on them. Darker things are not touched. */
vec3 pressed(vec3 c){ float y=dot(c,vec3(.2126,.7152,.0722)), a=uShade.w*.62, b=uShade.w*.38; return y>a?c*(a+b*(1.-exp((a-y)/b)))/y:c; }
/** amb: what the surface gives back of the sky's fill, already multiplied by the fill colour. */
vec3 shadeWith(vec3 alb,vec3 amb,vec3 p,vec3 n,float wrap,float g){
  vec3 L=keyDir(), up=normalize(p); float macro=dot(up,L), nl=dot(n,L);
  float sh=shadowAt(p,n)*eclipseAt(p);
  float raw=max(0.,(nl+wrap)/(1.+wrap))*smoothstep(-.42,.35,macro)*mix(.55,1.,sh);
  float t=tone(raw,g)*mix(.35,1.,sh);
  float sky=.5+.5*dot(n,up); vec3 V=normalize(uEye.xyz-p);
  vec3 fill=amb*uFill.w*(.45+.55*sky)*(1.+(.75+uInk.w)*(1.-smoothstep(-.35,.45,macro))); // the night side is a colour, not an absence
  vec3 lit=alb*uLightCol.rgb*uLightCol.w*t*1.25+fill;
  lit=mix(lit,lit*uShade.rgb*3.2,(1.-t)*.30);
  lit+=uHalo.rgb*pow(1.-max(0.,dot(n,V)),4.)*.10*(.3+.7*smoothstep(-.6,.4,macro));
  return pressed(lit)+(alb*.85+.05)*lamps(p,n,.35);
}
vec3 shadeSurface(vec3 alb,vec3 p,vec3 n,float wrap,float g){ return shadeWith(alb,alb*uFill.rgb,p,n,wrap,g); }
/** Ground: at night colours sink toward one Prussian plate, a third lighter than the things that stand on it. pale: 1 on dry sand and paths, which keep their warmth. least: what it never gets darker than, so a crag in shadow is a dark block and not a hole. */
vec3 shadeLand(vec3 alb,vec3 p,vec3 n,float wrap,float g,float pale,float least){
  const vec3 Y=vec3(.2126,.7152,.0722); float nt=1.-smoothstep(-.30,.50,dot(normalize(p),keyDir())), f=dot(uFill.rgb,Y);
  vec3 a=mix(alb,vec3(dot(alb,Y)),.34*nt)*uFill.rgb*(1.+.26*nt), c=shadeWith(alb,mix(a,alb*f*vec3(2.30,2.22,2.12),pale*.8),p,n,wrap,g);
  least*=1.+uInk.w*nt; float k=max(0.,1.-dot(c,Y)/least); c=c*(1.+.6*k)+uFill.rgb/f*(least*.35*k);
  return uEclipse.w>0.?c*mix(mix(vec3(.56,.52,.70),vec3(.84,.82,.90),smoothstep(.10,.45,dot(alb,Y))),vec3(1.),eclipseAt(p)):c; // (her shadow at noon: brown earth is half shadow already, and has to be told more plainly than pale sand)
}
`;
