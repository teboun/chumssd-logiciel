/* Car drawings shared by index.html and admin.html. carG(car, live) returns SVG markup for a 400x200 viewBox.
   Needs the gShade and gGlass gradients defined once in the page. */
/* one shape per body type (side view, nose on the left) */
const SH={
sedan:{b:'M22 150C22 132 30 124 52 120L135 108C160 92 175 76 195 72L262 70C285 72 305 90 322 104L366 110C376 114 380 128 378 150L376 160L337 160A32 32 0 0 0 273 160L127 160A32 32 0 0 0 63 160L26 160Z',w:'M150 106C170 92 182 80 198 78L258 76C278 78 294 92 308 104Z',p:[[227,72,38]],wh:[95,305],a:32,r:26,y:160,hl:[38,131],tl:[367,116,10,10],d:'M233 110V156M120 112V156',sh:'M52 124L366 114'},
hatch:{b:'M40 150C40 132 48 124 70 120L140 110C162 92 178 76 200 72L290 70C310 72 322 90 330 110C334 124 336 138 334 150L332 160L313 160A30 30 0 0 0 253 160L137 160A30 30 0 0 0 77 160L44 160Z',w:'M152 108C172 92 184 80 204 78L286 76C300 80 310 94 316 108Z',p:[[234,72,38]],wh:[107,283],a:30,r:25,y:160,hl:[55,131],tl:[324,112,8,14],d:'M240 111V156',sh:'M70 124L328 116'},
suv:{b:'M24 150C24 126 32 116 56 112L132 104C150 84 164 64 186 58L300 56C330 58 350 70 366 96C374 110 378 130 376 150L374 158L334 158A34 34 0 0 0 266 158L134 158A34 34 0 0 0 66 158L28 158Z',w:'M146 102C160 84 172 70 190 66L300 64C322 66 338 78 350 98Z',p:[[232,58,46],[298,57,44]],wh:[100,300],a:34,r:29,y:158,hl:[38,125],tl:[362,102,10,16],d:'M237 104V152',sh:'M56 116L368 106',rail:'M190 53L304 51'},
pickup:{b:'M22 150C22 130 30 122 52 118L120 110C138 90 150 72 170 66L230 64C238 66 242 80 244 104L380 104L382 150L380 158L342 158A32 32 0 0 0 278 158L127 158A32 32 0 0 0 63 158L26 158Z',w:'M134 106C150 88 160 76 174 72L226 70C232 76 234 90 235 106Z',p:[[186,66,42]],wh:[95,310],a:32,r:28,y:158,hl:[36,129],tl:[374,108,7,14],d:'M190 108V152M248 106V150',sh:'M52 122L380 110'}
};
function carG(c,live){
  const s=SH[c.body]||SH.sedan,col=c.color,r=s.r,cx=(s.wh[0]+s.wh[1])/2,rx=(s.wh[1]-s.wh[0])/2+78,seg=(r*.4*2*Math.PI/10).toFixed(2);
  const wheel=x=>`<g transform="translate(${x} ${s.y})"><circle r="${r}" fill="#15181a"/><g${live?' class="spin"':''}><circle r="${r*.62}" fill="#c7ccd1"/><circle r="${r*.4}" fill="none" stroke="#7f878e" stroke-width="${r*.24}" stroke-dasharray="${seg} ${seg}"/><circle r="${r*.15}" fill="#596167"/></g></g>`;
  return `<ellipse cx="${cx}" cy="${s.y+r+1}" rx="${rx}" ry="7" fill="#000" opacity=".22"/>`+
  (s.rail?`<path d="${s.rail}" stroke="#2a2e31" stroke-width="4" stroke-linecap="round"/>`:'')+
  s.wh.map(x=>`<path d="M${x-s.a} ${s.y}A${s.a} ${s.a} 0 0 1 ${x+s.a} ${s.y}Z" fill="#0e1012"/>`).join('')+
  `<path d="${s.b}" fill="${col}"/><path d="${s.w}" fill="url(#gGlass)"/>`+
  s.p.map(([x,y,h])=>`<rect x="${x}" y="${y}" width="7" height="${h}" fill="${col}"/>`).join('')+
  `<path d="${s.b}" fill="url(#gShade)" stroke="rgba(0,0,0,.25)" stroke-width="1.5"/>`+
  `<path d="${s.sh}" stroke="#fff" stroke-opacity=".35" stroke-width="2" fill="none"/><path d="${s.d}" stroke="#000" stroke-opacity=".22" stroke-width="1.5"/>`+
  `<ellipse cx="${s.hl[0]}" cy="${s.hl[1]}" rx="9" ry="5" fill="#fff6d2"/><rect x="${s.tl[0]}" y="${s.tl[1]}" width="${s.tl[2]}" height="${s.tl[3]}" rx="2" fill="#a3001b"/>`+
  s.wh.map(wheel).join('');
}
