import * as THREE from 'three';
import { f } from './content.ts';
import { bones } from './enemies.ts';
import { artworkUrl, faceArtwork } from './face-art.ts';
import { facePips, icon } from './labels.ts';
import type { Enemy, Face, Hero } from './types.ts';

const themes = [
  { sky:0x171315, floor:0x25242a, stone:0x504340, light:0xf98053, moss:0x68483c },
  { sky:0x111a26, floor:0x202c3a, stone:0x4b6177, light:0x94d6e9, moss:0x557e86 },
  { sky:0x181121, floor:0x2f2037, stone:0x62506f, light:0xd584e5, moss:0x793c66 },
];
const dull = 0x30313a;
const box = new THREE.BoxGeometry(1,1,1);
const ico = new THREE.IcosahedronGeometry(0.5,0);
const cylinder = new THREE.CylinderGeometry(0.5,0.5,1,6);
const halo = new THREE.RingGeometry(.27,.38,8);
const cone = new THREE.ConeGeometry(0.5,1,5);
const materials = new Map<string,THREE.MeshStandardMaterial>();
function material(color: THREE.ColorRepresentation, metalness = 0): THREE.MeshStandardMaterial {
  const cacheKey = color + '/' + metalness;
  let value = materials.get(cacheKey);
  if (!value) {
    value = new THREE.MeshStandardMaterial({ color, metalness, roughness: 0.82, flatShading:true });
    materials.set(cacheKey,value);
  }
  return value;
}
function piece(parent: THREE.Object3D, geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation,
  position: [number,number,number], scale: [number,number,number], rotation = 0) {
  const shape = new THREE.Mesh(geometry,material(color));
  shape.position.set(...position);
  shape.scale.set(...scale);
  shape.rotation.z = rotation;
  parent.add(shape);
  return shape;
}

function person(hero: Hero,index: number): THREE.Group {
  const figure = new THREE.Group();
  piece(figure,cylinder,dull,[0,0.04,0],[0.95,0.1,0.88]);
  piece(figure,box,0x252631,[-0.16,0.29,0],[0.22,0.49,0.24]);
  piece(figure,box,0x252631,[0.16,0.29,0],[0.22,0.49,0.24]);
  piece(figure,ico,hero.color,[0,0.68,0],[0.84,0.91,0.49]);
  piece(figure,box,hero.color,[0,0.90,-0.18],[0.68,0.24,0.39]);
  piece(figure,ico,0xe9bd9d,[0,1.15,0.03],[0.41,0.47,0.39]);
  piece(figure,ico,dull,[0,1.28,-0.04],[0.47,0.33,0.48]);
  if (index === 2) {
    piece(figure,cylinder,hero.color,[0.46,0.68,0.12],[0.68,0.18,0.68]).rotation.x = Math.PI / 2;
    piece(figure,ico,0xe2e1cd,[0.46,0.68,0.22],[0.22,0.22,0.13]);
  } else if (index === 4) {
    piece(figure,box,0xb68e5d,[0.44,0.71,0.1],[0.07,1.32,0.07],0.10);
    piece(figure,ico,hero.color,[0.38,1.40,0.1],[0.31,0.44,0.30]);
    piece(figure,cone,hero.color,[0,1.47,-0.02],[0.50,0.46,0.42],-0.14);
  } else if (index === 3) {
    piece(figure,box,0x9d6551,[-0.42,0.65,0.05],[0.11,0.74,0.11],-0.48);
    piece(figure,box,hero.color,[-0.57,0.92,0.07],[0.49,0.28,0.3],0.13);
  } else {
    piece(figure,box,0xd5d8d7,[0.43,0.83,0.13],[0.10,index ? 0.57 : 0.84,0.11],-0.37);
    piece(figure,box,hero.color,[0.33,0.59,0.13],[0.28,0.08,0.16],-0.37);
    if (index === 1) piece(figure,cone,hero.color,[0,1.35,0],[0.48,0.23,0.45]);
  }
  return figure;
}
function creature(enemy: Enemy,act: number): THREE.Group {
  const figure = new THREE.Group();
  const color = themes[act].light;
  const boss = enemy.icon === '♛';
  const solid = enemy.icon === '▣' || enemy.icon === '♜';
  const winged = enemy.icon === '❖';
  piece(figure,cylinder,dull,[0,0.04,0],[1.04,0.1,0.89]);
  if (enemy.id===bones.id || enemy.summoned && !enemy.id) {
    const ivory = 0xdac9a1;
    piece(figure,ico,ivory,[0,.73,0],[.62,.65,.57]);
    piece(figure,box,ivory,[0,.40,.09],[.40,.22,.36]);
    for (const sign of [-1,1]) piece(figure,box,dull,[sign*.15,.76,.26],[.14,.12,.09]);
  } else if (boss || solid) {
    piece(figure,ico,color,[0,0.72,0],[0.83,1.19,0.65]);
    piece(figure,box,dull,[0,0.99,0.2],[0.61,0.33,0.58]);
    for (const sign of [-1,1]) {
      piece(figure,ico,themes[act].stone,[sign*0.52,0.65,0],[0.58,0.74,0.55],sign * -0.24);
      piece(figure,box,color,[sign*0.15,1.03,0.51],[0.09,0.058,0.04]);
      if (boss) piece(figure,cone,color,[sign*0.37,1.34,-0.04],[0.32,0.69,0.28],sign * -0.39);
    }
    if (boss) {
      piece(figure,ico,0xffdfaf,[0,0.73,0.35],[0.38,0.42,0.25]);
      piece(figure,cone,0xffdfaf,[0,1.35,0.11],[0.22,0.5,0.25]);
      if (act === 0) {
        piece(figure,box,0x522c2b,[0,0.71,0.38],[0.66,0.55,0.17]);
        piece(figure,ico,0xffad69,[0,0.72,0.49],[0.29,0.34,0.2]);
      } else if (act === 1) {
        for (const sign of [-1,1]) {
          piece(figure,ico,0x96e7f7,[sign*0.67,1.22,-0.15],[0.35,1.12,0.38],sign*-0.58);
          piece(figure,ico,0xdbfff8,[sign*0.95,1.45,-0.18],[0.24,0.72,0.27],sign*-0.73);
        }
      } else {
        piece(figure,cone,0x75435f,[0,0.6,-0.24],[1.22,1.19,0.75],Math.PI);
        for (const sign of [-1,1]) piece(figure,cone,0xffd2ed,[sign*0.27,1.61,0.06],[0.25,0.6,0.25],sign*-0.12);
      }
      figure.scale.setScalar(1.28);
    }
  } else if (winged) {
    piece(figure,ico,color,[0,0.89,0],[0.46,0.61,0.42]);
    for (const sign of [-1,1]) {
      piece(figure,ico,themes[act].moss,[sign*0.38,0.94,-0.01],[0.74,0.83,0.17],0.52*sign);
      piece(figure,cone,color,[sign*0.15,1.26,0.04],[0.14,0.36,0.12],-0.32*sign);
    }
    piece(figure,ico,0xffebcf,[0,0.98,0.17],[0.15,0.18,0.1]);
  } else {
    piece(figure,ico,themes[act].moss,[0,0.51,0],[1.13,0.74,0.55],0.10);
    piece(figure,ico,color,[-0.44,0.69,0.10],[0.59,0.54,0.45]);
    for (const sign of [-1,1]) {
      piece(figure,cone,themes[act].stone,[-0.43+sign*0.14,0.98,0.13],[0.21,0.48,0.25],-0.15);
      piece(figure,box,dull,[sign*0.33,0.24,0.04],[0.16,0.41,0.22],-0.24*sign);
    }
    piece(figure,box,0xffe6b5,[-0.44,0.73,0.31],[0.15,0.05,0.04]);
  }
  return figure;
}

const textureCache = new Map<string,THREE.MeshStandardMaterial>();
const artCache = new Map<string,Promise<HTMLImageElement | null>>();
function loadArt(id: string) {
  let loaded = artCache.get(id);
  if (!loaded) {
    const art = new Image();
    art.src = artworkUrl(id);
    loaded = art.decode().then(() => art,() => null);
    artCache.set(id,loaded);
  }
  return loaded;
}

function dieMaterial(face: Face, color: string, repaint: () => void) {
  const {image,badges} = faceArtwork(face);
  const value = facePips(face);
  const key = [image,...badges,value,color].join('/');
  let mat = textureCache.get(key);
  if (!mat) {
    const surface = document.createElement('canvas');
    surface.width = surface.height = 128;
    const ctx = surface.getContext('2d')!;
    ctx.fillStyle = color;
    ctx.fillRect(0,0,128,128);
    ctx.fillStyle = '#201a22';
    ctx.fillRect(5,5,118,118);
    ctx.fillStyle = '#f5e6ca';
    ctx.font = 'bold 66px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(icon[face.kind],64,64);
    const drawPips = () => {
      if (!value) return;
      ctx.fillStyle = '#141118';
      ctx.fillRect(9,91,31,28);
      ctx.fillStyle = '#fff8e9';
      ctx.font = 'bold 23px system-ui';
      ctx.fillText(value,24,105);
    };
    drawPips();
    const texture = new THREE.CanvasTexture(surface);
    texture.colorSpace = THREE.SRGBColorSpace;
    mat = new THREE.MeshStandardMaterial({ map:texture,roughness:0.83 });
    textureCache.set(key,mat);
    Promise.all([image,...badges].map(loadArt)).then(([base,...accents]) => {
      if (base) ctx.drawImage(base,5,5,118,118);
      for (const [index,accent] of accents.entries()) {
        if (!accent) continue;
        const x = 94 - Math.floor(index/3)*26;
        const y = 9 + index%3*26;
        ctx.fillStyle = '#141118';
        ctx.fillRect(x,y,25,25);
        ctx.drawImage(accent,x+1,y+1,23,23);
      }
      drawPips();
      texture.needsUpdate = true;
      repaint();
    });
  }
  return mat;
}

const normals = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]].map(values => new THREE.Vector3(...values));
const up = new THREE.Vector3(0,1,0);
const faceRotations = normals.map(normal => {
  // BoxGeometry uses opposite texture-up directions on its two horizontal faces.
  const faceUp = normal.y ? new THREE.Vector3(0,0,-normal.y) : up;
  const basis = new THREE.Matrix4().makeBasis(faceUp.clone().cross(normal),faceUp,normal);
  return new THREE.Quaternion().setFromRotationMatrix(basis).invert();
});
const diePlane = new THREE.Plane(up,-.37);
type DiceInput = { faces: Face[]; color: string; rolled: number; anchor?: HTMLElement };
type Board = { act: number; heroes: Hero[]; foes: Enemy[]; formation?: number[]; dice: DiceInput[]; rolled: boolean; selected: number; target: number; dead: boolean[] };
type Cube = { mesh: THREE.Mesh; anchor?: HTMLElement; rest: THREE.Vector3; pose: THREE.Quaternion };

export class Battlefield {
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera();
  private floor = new THREE.Group();
  private party = new THREE.Group();
  private monsters = new THREE.Group();
  private dice = new THREE.Group();
  private cubes: Cube[] = [];
  private key = '';
  private sparks = new THREE.Group();
  private sparkRaf = 0;
  private view: Board | null = null;
  private raf = 0;
  private artRaf = 0;
  private viewport = {width:0,height:0};
  private size: ResizeObserver | null = null;
  private readonly motion = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(private node: HTMLElement) {
    try {
      const renderer = new THREE.WebGLRenderer({ alpha:true, antialias:true, powerPreference:'low-power' });
      this.renderer = renderer;
      renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
      renderer.setClearColor(0x000000,0);
      renderer.domElement.setAttribute('aria-hidden','true');
      renderer.domElement.addEventListener('webglcontextlost', () => {
        this.node.classList.add('fallback');
        cancelAnimationFrame(this.raf);
        this.renderer = null;
      });
      renderer.domElement.dataset.scene = 'battlefield';
      node.append(renderer.domElement);
      this.camera.position.set(3.4,10.4,12.5);
      this.camera.lookAt(0,0.35,0);
      const light = new THREE.DirectionalLight(0xffe5c4,2.5);
      light.position.set(-4,8,5);
      const rim = new THREE.DirectionalLight(0x96a7e8,0.7);
      rim.position.set(5,1,-5);
      this.scene.add(new THREE.HemisphereLight(0xffe9da,0x44404e,1.6),light,rim,this.floor,this.party,this.monsters,this.dice,this.sparks);
      this.size = new ResizeObserver(() => {
        this.resize();
        this.layoutDice();
        this.paint();
      });
      this.size.observe(node);
      this.resize();
    } catch {
      node.classList.add('fallback');
    }
  }

  private resize() {
    if (!this.renderer) return;
    const { clientWidth:w,clientHeight:h } = this.node;
    if (!w || !h || (w===this.viewport.width && h===this.viewport.height)) return;
    this.viewport = {width:w,height:h};
    const ratio = w/h;
    const space = ratio < 1.08 ? 5.9 : 6.7;
    const vertical = Math.max(space,8.4/ratio);
    this.camera.left = -vertical*ratio/2;
    this.camera.right = vertical*ratio/2;
    this.camera.top = vertical/2;
    this.camera.bottom = -vertical/2;
    this.camera.near = 0.01;
    this.camera.far = 80;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    this.renderer.setSize(w,h,false);
  }

  private layoutDice() {
    if (!this.cubes.some(cube => cube.anchor)) return;
    const bounds = this.node.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const direction = this.camera.getWorldDirection(new THREE.Vector3());
    const ray = new THREE.Ray();
    const unitsPerPixel = (this.camera.top-this.camera.bottom)/bounds.height;
    for (const {mesh,anchor,rest} of this.cubes) {
      if (!anchor) continue;
      const rect = anchor.getBoundingClientRect();
      const x = (rect.left + rect.width/2 - bounds.left)/bounds.width;
      const y = (rect.top + rect.height/2 - bounds.top)/bounds.height;
      const origin = new THREE.Vector3(2*x-1,1-2*y,-1).unproject(this.camera);
      ray.set(origin,direction).intersectPlane(diePlane,rest);
      // In an orthographic view, moving along the ray keeps dice aligned and in front of the figures.
      rest.addScaledVector(direction,-4);
      mesh.position.copy(rest);
      mesh.scale.setScalar(rect.width*unitsPerPixel*.77);
    }
  }

  private fillFloor(act: number) {
    this.floor.clear();
    const theme = themes[act];
    piece(this.floor,cylinder,theme.floor,[0,-0.2,0],[9.9,0.4,7.5]);
    for (let i=0;i<12;i++) {
      const phi = i*Math.PI/6;
      const x=Math.cos(phi)*4.3;
      const z=Math.sin(phi)*3.22;
      const height=i%3===0 ? 0.68 : 0.31;
      piece(this.floor,ico,theme.stone,[x,height/4,z],[0.76,height,0.64],i*0.42);
      if (z < 0 && i%2===0) {
        piece(this.floor,cone,theme.light,[x,0.75,z],[0.25,0.36,0.27],0.14);
        piece(this.floor,cylinder,dull,[x,0.35,z],[0.18,0.6,0.18]);
      }
    }
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.8,1.84,6),material(theme.moss));
    ring.rotation.x=-Math.PI/2;
    ring.position.y=.015;
    this.floor.add(ring);
  }

  update(view: Board) {
    this.view = view;
    if (!this.renderer) return;
    const key = view.act + '/' + view.foes.map(foe => foe.name).join('/');
    if (key !== this.key) {
      this.key = key;
      this.fillFloor(view.act);
      this.party.clear();
      this.monsters.clear();
      view.heroes.forEach((hero,i) => {
        const figure = person(hero,i);
        const side = view.foes.length ? -3.55 : -2.2;
        figure.position.set(side-i%2*0.86,0,(i-2)*0.94);
        if (view.foes.length) figure.scale.setScalar(.86);
        this.party.add(figure);
      });
      view.foes.forEach((foe,i) => {
        const figure = creature(foe,view.act);
        figure.position.set(2.9+i%2*0.76,0,(i-(view.foes.length-1)/2)*1.24);
        this.monsters.add(figure);
      });
    }
    this.party.children.forEach((figure,i) => {
      figure.visible = !view.dead[i];
      figure.position.y = view.selected === i ? .13 : 0;
    });
    const active = (view.formation ?? view.foes.map((_,i) => i)).filter(i => view.foes[i].hp > 0);
    this.monsters.children.forEach((figure,i) => {
      const position = active.indexOf(i);
      figure.visible = position >= 0;
      figure.position.set(2.9+position%2*.76,view.target===i ? .12 : 0,(position-(active.length-1)/2)*1.24);
    });
    this.dice.clear();
    this.cubes = view.dice.map((die,i) => {
      const mesh = new THREE.Mesh(box,die.faces.map(face => dieMaterial(face,die.color,this.repaintArt)));
      const rest = new THREE.Vector3((i-2)*.9,.37,.72);
      const tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(-.46,(i%2 ? 1 : -1)*.32,(i-2)*.12,'YXZ'));
      const pose = die.anchor
        ? this.camera.quaternion.clone().multiply(tilt).multiply(faceRotations[die.rolled])
        : new THREE.Quaternion().setFromUnitVectors(normals[die.rolled],up);
      mesh.position.copy(rest);
      mesh.scale.setScalar(.70);
      mesh.quaternion.copy(pose);
      this.dice.add(mesh);
      return {mesh,anchor:die.anchor,rest,pose};
    });
    this.resize();
    this.layoutDice();
    cancelAnimationFrame(this.raf);
    if (view.rolled && !this.motion.matches && this.cubes.length) this.spin();
    else this.paint();
  }

  private spin() {
    const start = performance.now();
    const temp = new THREE.Quaternion();
    const rotation = new THREE.Euler();
    const frame = (now: number) => {
      const p = Math.min(1,(now-start)/360);
      this.cubes.forEach(({mesh,rest,pose},i) => {
        temp.setFromEuler(rotation.set((1-p)*(i+1)*2.4,(1-p)*5.8,(1-p)*3.5));
        mesh.quaternion.copy(pose).multiply(temp);
        mesh.position.copy(rest);
        mesh.position.y += mesh.scale.x*.6*Math.sin(p*Math.PI);
      });
      this.paint();
      if (p < 1) this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }

  impact(side: 'party' | 'enemy', index: number) {
    if (!this.renderer || this.motion.matches) return;
    const target = (side === 'enemy' ? this.monsters : this.party).children[index];
    if (!target?.visible) return;
    cancelAnimationFrame(this.sparkRaf);
    this.sparks.clear();
    const color = side === 'enemy' ? 0xffad78 : 0xc2f7d6;
    const burst = new THREE.Group();
    burst.position.copy(target.position);
    this.sparks.add(burst);
    const ring = piece(burst,halo,color,[0,.05,0],[1,1,1]);
    ring.rotation.x = -Math.PI/2;
    const flecks = Array.from({length:6},() => piece(burst,ico,color,[0,.62,0],[.16,.16,.16]));
    const start = performance.now();
    const draw = (time: number) => {
      const t = Math.min(1,(time-start)/290);
      ring.scale.setScalar(.5+t*2);
      flecks.forEach((spark,i) => {
        const angle = i*Math.PI/3;
        spark.position.set(Math.cos(angle)*t, .62+t*.85, Math.sin(angle)*t);
        spark.scale.setScalar(.18*(1-t));
      });
      if (t === 1) this.sparks.clear();
      this.paint();
      if (t < 1) this.sparkRaf = requestAnimationFrame(draw);
    };
    this.sparkRaf = requestAnimationFrame(draw);
  }
  private paint() {
    if (this.view) this.renderer?.render(this.scene,this.camera);
  }
  private repaintArt = () => {
    if (this.artRaf) return;
    this.artRaf = requestAnimationFrame(() => {
      this.artRaf = 0;
      this.paint();
    });
  };
}

export const titleDice = (heroes: Hero[]) => heroes.map((hero,i) => ({ faces:[...hero.faces.slice(0,5),f('blank')],color:hero.color,rolled:i%5 }));
