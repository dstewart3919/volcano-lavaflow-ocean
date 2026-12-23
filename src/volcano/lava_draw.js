/* =====================================================================
   Volcano · the lava's surface (src/volcano/lava_draw.js): class LavaDraw.
   A grid over the simulated square, raised by the simulation's display textures (no vertex buffers: rows of strips from gl_VertexID). It shows molten rock and the
   rock it has turned into with one shader: temperature decides. The skin is a pattern of plates and ropes made once into two small tiling textures; it is carried
   along by the flow (two samples that take turns, so it never stretches), glows by its temperature, and glows brighter in the cracks between the plates.
   Lit, shadowed and fogged by the engine's shared code; its light goes to the engine's emissive layer, so the one bloom chain picks it up.
   Drawn twice when the sea shows a planar reflection: once in the scene, once mirrored.
   ===================================================================== */
const LAVA_COL = `
  /* glow by temperature: dull red, orange, yellow; the strength climbs far faster than the colour turns */
  vec3 lavaCol(float t){ float k=clamp(t,0.,1.1), k2=k*k; return vec3(1.,.02+.45*k2*k,.004+.16*k2*k2*k2)*(k2*k2*k*7.5)*smoothstep(.2,.42,k); }`;
const LAVA_TILE = `#version 300 es
precision highp float; precision highp int; in vec2 vUv; layout(location=0) out vec4 o0; uniform sampler2D uT; uniform float uPass;
vec2 h2(ivec2 p,int P){ p=((p%P)+P)%P; uvec2 q=uvec2(p)*uvec2(1597334673u,3812015801u)+uint(P)*2798796415u; uint n=(q.x^q.y)*1597334673u; return vec2(n&65535u,(n>>16u)&65535u)/65535.; }
float vn(vec2 u,int P){ u*=float(P); ivec2 i=ivec2(floor(u)); vec2 f=fract(u); f=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(h2(i,P).x,h2(i+ivec2(1,0),P).x,f.x),mix(h2(i+ivec2(0,1),P).x,h2(i+ivec2(1,1),P).x,f.x),f.y); }
float fb(vec2 u,int P,int n){ float a=.5,s=0.; for(int k=0;k<n;k++){ s+=a*vn(u,P); P*=2; a*=.5; } return s/(1.-pow(.5,float(n))); }
vec3 vor(vec2 u,int P){ u*=float(P); ivec2 i=ivec2(floor(u)); vec2 f=fract(u), mr=vec2(0.); float md=8.,e=8.,id=0.; ivec2 mg=ivec2(0);
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ ivec2 g=ivec2(x,y); vec2 r=vec2(g)+h2(i+g,P)*.86+.07-f; float d=dot(r,r); if(d<md){ md=d; mr=r; mg=g; id=h2(i+g,P).y; } }
  for(int y=-2;y<=2;y++) for(int x=-2;x<=2;x++){ ivec2 g=mg+ivec2(x,y); vec2 r=vec2(g)+h2(i+g,P)*.86+.07-f; if(dot(mr-r,mr-r)>1e-5) e=min(e,dot(.5*(mr+r),normalize(r-mr))); } return vec3(sqrt(md),e,id); }
void main(){
  if(uPass<.5){ vec2 w=vec2(fb(vUv,6,4),fb(vUv+.37,6,4))-.5; vec3 v=vor(vUv+w*.12,9), v2=vor(vUv+w*.05+.5,26);
    float edge=clamp(v.y*2.2,0.,1.), rope=.5+.5*sin((vUv.y*14.+w.x*7.+w.y*4.)*6.2831853+v.z*20.), f=fb(vUv,16,5);
    float hgt=smoothstep(0.,.35,edge)*(.55+.25*v.z)+.16*rope*smoothstep(.1,.5,edge)+.3*(f-.5)+.10*smoothstep(0.,.3,v2.y);
    o0=vec4(edge,hgt,f,clamp(v2.y*2.4,0.,1.)); }
  else { vec2 e=1./vec2(textureSize(uT,0)); float l=texture(uT,vUv-vec2(e.x,0)).g,r=texture(uT,vUv+vec2(e.x,0)).g,d=texture(uT,vUv-vec2(0,e.y)).g,u=texture(uT,vUv+vec2(0,e.y)).g; o0=vec4(vec2(r-l,u-d)*2.+.5,fb(vUv+.2,5,5),v2e(vUv)); }
}`.replace('v2e(vUv)', 'fb(vUv+.7,12,5)');
const LAVA_VS = `#version 300 es
  precision highp float; precision highp int; precision highp sampler2D; uniform mat4 uVP; uniform sampler2D uBed,uD0; uniform vec4 uGrid; uniform float uCells; uniform vec3 uEye; ${GE_BEND} out vec3 vP;
  /* uGrid: x0, z0, size, rows */
  float bed(vec2 q){ int n=int(uCells)-1; q=clamp(q*uCells-.5,vec2(0.),vec2(float(n))); ivec2 i=ivec2(q), a=min(i+1,ivec2(n)); vec2 f=q-vec2(i);
    return mix(mix(texelFetch(uBed,i,0).x,texelFetch(uBed,ivec2(a.x,i.y),0).x,f.x),mix(texelFetch(uBed,ivec2(i.x,a.y),0).x,texelFetch(uBed,a,0).x,f.x),f.y); }
  void main(){ vec2 q=vec2(float(gl_VertexID>>1),float(gl_InstanceID+(gl_VertexID&1)))/uGrid.w; float o=textureLod(uD0,q,0.).x, e=1.6/uGrid.w;
    float m=max(max(textureLod(uD0,q+vec2(e,0.),0.).x,textureLod(uD0,q-vec2(e,0.),0.).x),max(textureLod(uD0,q+vec2(0.,e),0.).x,textureLod(uD0,q-vec2(0.,e),0.).x));
    vP=vec3(uGrid.x+q.x*uGrid.z,bed(q)+o+.05-.5*(1.-smoothstep(0.,.1,o)),uGrid.y+q.y*uGrid.z);
    /* far off the terrain mesh is coarse and can cover a thin flow: bring the lava nearer along the line of sight, which changes its depth and not its place on screen */
    float ds=distance(vP,uEye); vec3 pv=vP+(uEye-vP)/max(ds,1.)*min(max(ds-40.,0.)*.02,7.);
    gl_Position=max(m,o)<.004?vec4(0.,0.,-2.,1.):uVP*vec4(geBend(pv),1.); }`;
const LAVA_FS = () => GE_HEAD + `in vec3 vP; layout(location=0) out vec4 o0; ${GE_COMMON} ${GE_EMIT_GLSL} ${LAVA_COL}
  uniform sampler2D uD0,uD1,uT0,uT1; uniform vec4 uGrid; uniform float uGlow,uFlowT,uClipY; uniform int uClip;
  void main(){
    if(uClip==1&&vP.y<uClipY) discard;
    vec2 q=(vP.xz-uGrid.xy)/uGrid.z; vec4 a=texture(uD0,q), b=texture(uD1,q); float dist=length(vP-uEye); vec3 V=(vP-uEye)/dist;
    float br=texture(uT0,vP.xz*.21).b; if(a.x<.03+.10*br) discard;
    /* the skin, carried by the flow */
    vec2 vel=b.zw; float sp=length(vel); vel*=min(1.,5./max(sp,1e-3)); const float TP=2.6;
    float f0=fract(uFlowT/TP), f1=fract(uFlowT/TP+.5), w=abs(f0*2.-1.); float mv=smoothstep(.02,.25,sp); vec2 s0=vel*(f0-.5)*TP*mv, s1=vel*(f1-.5)*TP*mv;
    vec2 u0=(vP.xz-s0)*.085, u1=(vP.xz-s1)*.085+vec2(.37,.61)*mv; w*=mv;   /* standing lava keeps one pattern */
    vec4 p=mix(texture(uT0,u0),texture(uT0,u1),w), g=mix(texture(uT1,u0),texture(uT1,u1),w);
    vec2 v0=(vP.xz-s0)*.021+.13, v1=(vP.xz-s1)*.021+vec2(.71,.23)*mv; vec4 P=mix(texture(uT0,v0),texture(uT0,v1),w); vec2 G=mix(texture(uT1,v0).xy,texture(uT1,v1).xy,w)-.5;
    float skin=a.y, core=a.z, age=a.w, near=1.-smoothstep(60.,260.,dist);
    /* temperature at this pixel: the skin's, uneven; and what shows through the cracks */
    float un=(p.b-.5)*.34+(P.b-.5)*.42, K=skin+un*smoothstep(.05,.5,skin)*(1.25-skin);
    float open=clamp((core-.45)*2.2,0.,1.)*(1.-.75*age), c1=1.-smoothstep(.02,.10+.26*open,P.r), c2=(1.-smoothstep(.0,.08+.22*open,p.r))*(.45+.55*near);
    float crack=max(c1,c2*.85)*open; K=max(K,core*crack*.97);
    K-=.10*smoothstep(.3,.9,p.g)*(1.-smoothstep(.75,.95,skin));
    vec3 em=lavaCol(K)*uGlow;
    /* rock: glassy black when new, greyer with age */
    float rock=1.-smoothstep(.5,.85,K); vec3 n=normalize(vec3(-b.x,1.,-b.y)); vec2 bump=((g.xy-.5)*2.4*near+G*3.6)*(.35+.65*rock); n=normalize(n+vec3(-bump.x,0.,-bump.y));
    float ao=mix(1.,.45+.55*smoothstep(.05,.7,p.g),.8)*mix(1.,.6+.4*smoothstep(0.,.5,P.g),.7), wet=smoothstep(1.4,.1,vP.y)*(1.-smoothstep(.15,.4,skin));
    vec3 alb=mix(vec3(.030,.027,.027),vec3(.085,.078,.074),age*(.4+.6*g.b))*(.65+.7*p.b); alb=mix(alb,vec3(.05,.022,.012),smoothstep(.2,.45,skin)*.6)*(1.-.5*wet);
    int ci; float sh=geShadow(vP,n,ci), nl=max(dot(n,uSunL),0.), nv=max(dot(n,-V),0.); vec3 Hf=normalize(uSunL-V), amb=mix(uAmbG,uAmbS,n.y*.5+.5);
    float gl=mix(18.,90.,max(wet,(1.-age)*.35)), fr=pow(1.-nv,5.);
    vec3 c=alb*(uSunC*nl*sh+amb*ao+geSpot(vP,n))+uSunC*sh*nl*pow(max(dot(n,Hf),0.),gl)*(gl+8.)*.0055*mix(.5,2.2,wet)*rock+amb*(.04+.5*fr)*(.35+.65*wet+.25*(1.-age))*ao*rock;
    geGB(n,alb); vec3 L=(c+em)*uExp; o0=vec4(geFog(L,V,dist),min(dist,4.9e4));
    geEm(max(geFog(em*uExp,V,dist)-geFog(vec3(0.),V,dist),0.),1.); }`;
class LavaDraw {
  constructor() {
    this.prog = geProgram(LAVA_FS(), LAVA_VS);
    this.tiles();
  }
  /* the skin's two tiling textures, made once on the GPU: plates (distance to the nearest crack, height, fine noise, small cracks) and their slopes */
  tiles() {
    const n = 512, mk = () => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 10, gl.RGBA8, n, n);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); return t; };
    const p = geProgram(LAVA_TILE), fb = gl.createFramebuffer(), af = gl.getExtension('EXT_texture_filter_anisotropic'), T = this.T = [mk(), mk()];
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    T.forEach((t, i) => {
      geUse(p, { uT: { tex: T[0] }, uPass: i });
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      if (!i) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, null); /* not read while it is drawn into */
      }
      gl.viewport(0, 0, n, n);
      gl.bindVertexArray(quadVAO);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.generateMipmap(gl.TEXTURE_2D);
      if (af)
        gl.texParameterf(gl.TEXTURE_2D, af.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
  }
  draw(S, U, o) {
    const n = o.rows;
    geUse(this.prog, { uClip: { i: 0 }, uClipY: 0, ...U, uBed: { tex: S.bed }, uD0: { tex: S.D.T[0] }, uD1: { tex: S.D.T[1] }, uT0: { tex: this.T[0] }, uT1: { tex: this.T[1] }, uGrid: [S.x0, S.z0, S.size, n], uCells: S.n, uGlow: o.glow, uFlowT: S.time });
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(-1.5, -6); /* the terrain's own mesh is coarser: keep the lava in front where they nearly touch */
    gl.bindVertexArray(emptyVAO);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * (n + 1), n);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindVertexArray(quadVAO);
  }
}
